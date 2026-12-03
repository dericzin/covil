// Vigia de jogos novos: fica de olho nas pastas de jogos do usuário e nas
// lojas (Steam, Epic, Riot) e põe no Covil o que acabou de ser instalado.
//
// - Percebe por fs.watch (raso: só o primeiro nível de cada pasta, a pasta
//   steamapps de cada biblioteca, os manifestos da Epic e a metadata da Riot),
//   com debounce, e também confere ao abrir o Covil e de tempos em tempos
//   (instalador e repack escrevem por minutos, sem avisar quando acabam).
// - "Pronto": na Steam, StateFlags com o bit de instalado; na Epic, sem
//   bIsIncompleteInstall; numa pasta (e na Riot), parou de mudar e tem .exe.
// - O que já existia quando a vigia começou a olhar uma fonte (a "base") não
//   conta como novo: isso é trabalho do "Escanear o PC".
//
// Só usa node:fs (sem Electron), para rodar nos testes com pastas falsas.
// As decisões ficam em src/shared/vigia-rules.ts.

import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { Achado, FonteDaVigia } from "../shared/types.ts";
import { exeIgnorado, pastaIgnorada } from "../shared/scan-rules.ts";
import { pastaConteiner } from "../shared/full-scan-rules.ts";
import { dentroDe, nomeDoProdutoRiot } from "../shared/launcher-rules.ts";
import { lerBibliotecasSteam } from "../shared/store-uninstall-rules.ts";
import {
  EXE_RIOT,
  chavePasta,
  chaveRiot,
  chaveSteam,
  decidirDestino,
  decidirPronto,
  downloadIncompleto,
  jaNaBiblioteca,
  jogoEpic,
  lerEstadoSteam,
  pareceInstalador,
  steamNaoEJogo,
  type Acompanhamento,
  type ItemEpic,
  type Olhada,
} from "../shared/vigia-rules.ts";
import { analisarPastaDeJogo } from "./full-scan.ts";
import { lerInstalacaoRiot } from "./launcher-detect.ts";

export interface Tempos {
  /** Quanto tempo a pasta precisa ficar sem mudar para contar como pronta. */
  estavelMs: number;
  /** Pasta ainda mudando: olha de novo depois disso. */
  reolharMs: number;
  /** Pasta sem .exe (vazia, só arquivos): olha de novo depois disso. */
  semJogoMs: number;
  /** Conferida de rotina. */
  intervaloMs: number;
  /** Espera depois de um aviso do fs.watch (vêm em rajada). */
  debounceMs: number;
}

export const TEMPOS_PADRAO: Tempos = {
  estavelMs: 90_000,
  reolharMs: 45_000,
  semJogoMs: 10 * 60_000,
  intervaloMs: 3 * 60_000,
  debounceMs: 4000,
};

/** COVIL_VIGIA_RAPIDA=1: para testar sem esperar minutos. */
export const TEMPOS_RAPIDOS: Tempos = {
  estavelMs: 6000,
  reolharMs: 3000,
  semJogoMs: 15_000,
  intervaloMs: 10_000,
  debounceMs: 1000,
};

/** Na base, pasta modificada há menos que isso ainda pode estar sendo instalada. */
const BASE_RECENTE_MS = 10 * 60_000;
const MAX_ENTRADAS = 30_000;
const PROFUNDIDADE = 8;

export interface NovoJogo {
  key: string;
  name: string;
  exePath: string;
  source: FonteDaVigia;
}

export interface OpcoesVigia {
  /** Onde guardar o que já foi visto e os achados (vigia.json). */
  arquivo: string;
  /** Pastas de jogos vigiadas. */
  pastas: () => string[];
  /** Pasta da Steam, ou null. */
  steam: () => Promise<string | null>;
  /** C:\ProgramData (Epic e Riot ficam aí). */
  programData: string;
  exesDaBiblioteca: () => string[];
  /** Pastas recusadas ("não é jogo"). */
  recusados: () => string[];
  /** O .exe abre por uma loja (Riot, Epic, Steam)? Loja entra sozinho. */
  ehDeLoja?: (exe: string) => boolean;
  /** Põe no Covil (já conferido que não está). */
  adicionar: (jogos: NovoJogo[]) => void;
  achadosMudaram?: (lista: Achado[]) => void;
  /** Começou/terminou de conferir. */
  estadoMudou?: () => void;
  tempos?: Tempos;
  agora?: () => number;
}

interface Dados {
  versao: 1;
  /** Chaves já tratadas (entraram, viraram achado, foram recusadas ou eram da base). */
  vistos: string[];
  achados: Achado[];
  /** Fontes que já têm base ("pasta:d:\jogos", "steam", "epic", "riot"). */
  base: string[];
  ultima: string | null;
}

function existe(p: string): boolean {
  try {
    fs.accessSync(p);
    return true;
  } catch {
    return false;
  }
}

function lerTexto(arquivo: string): string | null {
  try {
    return fs.readFileSync(arquivo, "utf8");
  } catch {
    return null;
  }
}

async function lerPasta(dir: string): Promise<fs.Dirent[] | null> {
  try {
    return await fsp.readdir(dir, { withFileTypes: true });
  } catch {
    return null;
  }
}

/**
 * Uma olhada na pasta: quantas entradas, quantos bytes, modificação mais
 * recente, se tem .exe de jogo, download pela metade ou cara de instalador.
 */
export async function olharPasta(raiz: string): Promise<Olhada> {
  let entradas = 0;
  let bytes = 0;
  let recente = 0;
  let temExe = false;
  const nomes: string[] = [];
  const doTopo: string[] = [];
  const paraMedir: string[] = [raiz];
  const fila: { dir: string; nivel: number; ignorada: boolean }[] = [{ dir: raiz, nivel: 0, ignorada: false }];
  while (fila.length && entradas < MAX_ENTRADAS) {
    const { dir, nivel, ignorada } = fila.shift()!;
    for (const e of (await lerPasta(dir)) ?? []) {
      entradas++;
      if (e.isSymbolicLink()) continue;
      const completo = path.join(dir, e.name);
      if (e.isDirectory()) {
        paraMedir.push(completo);
        if (nivel < PROFUNDIDADE) fila.push({ dir: completo, nivel: nivel + 1, ignorada: ignorada || pastaIgnorada(e.name) });
      } else if (e.isFile()) {
        paraMedir.push(completo);
        nomes.push(e.name);
        if (nivel === 0) doTopo.push(e.name);
        if (!ignorada && /\.exe$/i.test(e.name) && !exeIgnorado(e.name)) temExe = true;
      }
    }
  }
  for (let i = 0; i < paraMedir.length; i += 64) {
    const stats = await Promise.all(paraMedir.slice(i, i + 64).map((f) => fsp.stat(f).catch(() => null)));
    for (const s of stats) {
      if (!s) continue;
      if (s.isFile()) bytes += s.size;
      if (s.mtimeMs > recente) recente = s.mtimeMs;
    }
  }
  return {
    impressao: `${entradas}:${bytes}`,
    maisRecenteMs: recente,
    temExe,
    incompleto: downloadIncompleto(nomes),
    instalador: pareceInstalador(doTopo),
  };
}

export type Vigia = ReturnType<typeof criarVigia>;

export function criarVigia(o: OpcoesVigia) {
  const t = o.tempos ?? TEMPOS_PADRAO;
  const agora = o.agora ?? Date.now;
  const dados = carregar();
  const vistos = new Set(dados.vistos);
  const acompanhando = new Map<string, Acompanhamento & { proximaMs: number }>();
  const lojas = { steam: false, epic: false, riot: false };
  const observadores = new Map<string, fs.FSWatcher>();
  let rodando: Promise<void> | null = null;
  let deNovo = false;
  let ativa = false;
  let aviso: NodeJS.Timeout | null = null;
  let rotina: NodeJS.Timeout | null = null;
  let reolhar: NodeJS.Timeout | null = null;

  function carregar(): Dados {
    try {
      const d = JSON.parse(fs.readFileSync(o.arquivo, "utf8")) as Partial<Dados>;
      return {
        versao: 1,
        vistos: Array.isArray(d.vistos) ? d.vistos.filter((x) => typeof x === "string") : [],
        achados: Array.isArray(d.achados) ? d.achados : [],
        base: Array.isArray(d.base) ? d.base.filter((x) => typeof x === "string") : [],
        ultima: typeof d.ultima === "string" ? d.ultima : null,
      };
    } catch {
      return { versao: 1, vistos: [], achados: [], base: [], ultima: null };
    }
  }

  function salvar(): void {
    dados.vistos = [...vistos];
    fs.mkdirSync(path.dirname(o.arquivo), { recursive: true });
    const tmp = `${o.arquivo}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(dados, null, 2), "utf8");
    fs.renameSync(tmp, o.arquivo);
  }

  const marcar = (key: string) => {
    vistos.add(key);
    acompanhando.delete(key);
  };

  /** Achados que ainda valem: a pasta existe e o jogo não entrou por outro caminho. */
  function achados(): Achado[] {
    const lib = o.exesDaBiblioteca();
    const antes = dados.achados.length;
    dados.achados = dados.achados.filter((a) => existe(a.folder) && !jaNaBiblioteca(a.folder, lib));
    if (dados.achados.length !== antes) salvar();
    return dados.achados.map((a) => ({ ...a, exes: [...a.exes], reasons: [...a.reasons] }));
  }

  async function umaConferida(): Promise<boolean> {
    const ag = agora();
    const lib = o.exesDaBiblioteca();
    const recusados = o.recusados();
    const recusada = (p: string) => recusados.some((r) => dentroDe(p, r) || dentroDe(r, p));
    const novos: NovoJogo[] = [];
    let achadosMudou = false;
    let pendentes = false;
    const vigiar: string[] = [];

    /** Pasta pronta: decide se entra sozinho, vira achado ou fica de fora. */
    async function pronto(key: string, pasta: string, nomeDaLoja: string | null, exePreferido: string | null, source: FonteDaVigia) {
      const c = await analisarPastaDeJogo(pasta);
      let exes = c.exes;
      if (exePreferido && existe(exePreferido)) {
        exes = [exePreferido, ...exes.filter((e) => e.toLowerCase() !== exePreferido.toLowerCase())];
      }
      const loja = nomeDaLoja !== null || (!!exes[0] && !!o.ehDeLoja?.(exes[0]));
      const destino = decidirDestino({ loja, score: c.score, temExe: exes.length > 0 });
      marcar(key);
      if (destino === "entra") {
        novos.push({ key, name: nomeDaLoja ?? c.suggestedName, exePath: exes[0]!, source });
      } else if (destino === "duvidoso") {
        dados.achados.push({
          key,
          folder: pasta,
          name: nomeDaLoja ?? c.suggestedName,
          exes,
          score: c.score,
          reasons: c.reasons,
          sizeBytes: c.sizeBytes,
          source,
          foundAt: new Date(ag).toISOString(),
        });
        achadosMudou = true;
      }
    }

    /** Olha a pasta e devolve true se ela parou de mudar e tem jogo. */
    async function quieta(key: string, pasta: string, semJogoVira: "visto" | "espera"): Promise<boolean> {
      const a = acompanhando.get(key);
      if (a && a.proximaMs > ag) {
        pendentes = true;
        return false;
      }
      const p = decidirPronto(await olharPasta(pasta), a ?? null, ag, t.estavelMs);
      if (p.estado === "pronto") {
        acompanhando.delete(key);
        return true;
      }
      if (p.estado === "esperando") {
        acompanhando.set(key, { ...p.acompanhamento, proximaMs: ag + t.reolharMs });
        pendentes = true;
      } else if (p.instalador && semJogoVira === "visto") {
        marcar(key); // instalador de repack: nunca é o jogo
      } else {
        acompanhando.set(key, { ...p.acompanhamento, proximaMs: ag + t.semJogoMs });
      }
      return false;
    }

    // ---------- Pastas de jogos ----------
    for (const base of o.pastas()) {
      const fonte = chavePasta(base);
      const ehBase = !dados.base.includes(fonte);
      const entradas = await lerPasta(base);
      if (!entradas) continue; // disco desligado: tenta de novo depois
      vigiar.push(base);
      for (const e of entradas) {
        if (!e.isDirectory() || e.isSymbolicLink()) continue;
        if (pastaIgnorada(e.name) || pastaConteiner(e.name) || /^[.$]/.test(e.name)) continue;
        const pasta = path.join(base, e.name);
        const key = chavePasta(pasta);
        if (vistos.has(key)) continue;
        if (jaNaBiblioteca(pasta, lib) || recusada(pasta)) {
          marcar(key);
          continue;
        }
        if (ehBase) {
          const st = await fsp.stat(pasta).catch(() => null);
          if (st && ag - st.mtimeMs > BASE_RECENTE_MS) {
            marcar(key);
            continue;
          }
        }
        if (await quieta(key, pasta, "visto")) await pronto(key, pasta, null, null, "pasta");
      }
      if (ehBase) dados.base.push(fonte);
    }

    // ---------- Steam ----------
    const steam = await o.steam().catch(() => null);
    lojas.steam = !!steam;
    if (steam) {
      const ehBase = !dados.base.includes("steam");
      const vdf = lerTexto(path.join(steam, "steamapps", "libraryfolders.vdf"));
      const bibliotecas = new Map<string, string>();
      for (const b of [steam, ...(vdf ? lerBibliotecasSteam(vdf).map((x) => x.path) : [])]) {
        const limpo = path.normalize(b.replace(/\//g, "\\"));
        bibliotecas.set(limpo.toLowerCase(), limpo);
      }
      for (const bib of bibliotecas.values()) {
        const apps = path.join(bib, "steamapps");
        const entradas = await lerPasta(apps);
        if (!entradas) continue;
        vigiar.push(apps);
        for (const e of entradas) {
          if (!e.isFile() || !/^appmanifest_\d+\.acf$/i.test(e.name)) continue;
          const m = lerEstadoSteam(lerTexto(path.join(apps, e.name)) ?? "");
          if (!m) continue;
          const key = chaveSteam(m.appid);
          if (vistos.has(key)) continue;
          if (steamNaoEJogo(m)) {
            marcar(key);
            continue;
          }
          if (!m.instalado) continue; // baixando: o manifesto muda quando terminar
          const pasta = path.join(apps, "common", m.installdir);
          if (ehBase || jaNaBiblioteca(pasta, lib)) {
            marcar(key);
            continue;
          }
          if (!existe(pasta)) continue;
          await pronto(key, pasta, m.name, null, "steam");
        }
      }
      if (ehBase) dados.base.push("steam");
    }

    // ---------- Epic ----------
    const manifestos = path.join(o.programData, "Epic", "EpicGamesLauncher", "Data", "Manifests");
    const itens = await lerPasta(manifestos);
    lojas.epic = !!itens;
    if (itens) {
      vigiar.push(manifestos);
      const ehBase = !dados.base.includes("epic");
      for (const e of itens) {
        if (!e.isFile() || !/\.item$/i.test(e.name)) continue;
        let item: ItemEpic;
        try {
          item = JSON.parse(lerTexto(path.join(manifestos, e.name)) ?? "") as ItemEpic;
        } catch {
          continue;
        }
        const j = jogoEpic(item);
        if (!j || vistos.has(j.chave) || !j.pronto) continue;
        if (ehBase || jaNaBiblioteca(j.pasta, lib)) {
          marcar(j.chave);
          continue;
        }
        if (!existe(j.pasta)) continue;
        await pronto(j.chave, j.pasta, j.nome, j.exe, "epic");
      }
      if (ehBase) dados.base.push("epic");
    }

    // ---------- Riot ----------
    const riot = path.join(o.programData, "Riot Games");
    const meta = path.join(riot, "Metadata");
    lojas.riot = existe(meta);
    if (lojas.riot) {
      vigiar.push(meta);
      const ehBase = !dados.base.includes("riot");
      for (const p of lerInstalacaoRiot(riot).produtos) {
        if (/^riot_(client|vanguard)$/.test(p.product)) continue;
        const key = chaveRiot(p.product, p.patchline);
        if (vistos.has(key)) continue;
        const pasta = p.installDir.replace(/\//g, "\\").replace(/\\+$/, "");
        if (ehBase || jaNaBiblioteca(pasta, lib)) {
          marcar(key);
          continue;
        }
        if (!existe(pasta)) continue;
        // A metadata nasce no começo do download: espera a pasta parar de mudar.
        if (!(await quieta(key, pasta, "espera"))) continue;
        const preferido = (EXE_RIOT[p.product] ?? []).map((x) => path.join(pasta, x)).find(existe) ?? null;
        await pronto(key, pasta, nomeDoProdutoRiot(p.product, p.patchline), preferido, "riot");
      }
      if (ehBase) dados.base.push("riot");
    }

    // Duas fontes podem achar o mesmo jogo (pasta vigiada dentro de steamapps).
    const vistosAgora = new Set<string>();
    const unicos = novos.filter((n) => {
      const k = n.exePath.toLowerCase();
      if (vistosAgora.has(k) || lib.some((e) => e.toLowerCase() === k)) return false;
      vistosAgora.add(k);
      return true;
    });
    dados.ultima = new Date(ag).toISOString();
    salvar();
    if (ativa) garantirObservadores(vigiar);
    if (unicos.length) o.adicionar(unicos);
    if (achadosMudou) o.achadosMudaram?.(achados());
    return pendentes;
  }

  /** Confere agora. Chamadas no meio de uma conferida viram mais uma rodada no fim. */
  function conferir(): Promise<void> {
    if (rodando) {
      deNovo = true;
      return rodando;
    }
    rodando = (async () => {
      o.estadoMudou?.();
      let pendentes = false;
      do {
        deNovo = false;
        try {
          pendentes = await umaConferida();
        } catch (e) {
          console.error("Vigia de jogos novos:", e);
        }
      } while (deNovo);
      if (pendentes && ativa && !reolhar) {
        reolhar = setTimeout(() => {
          reolhar = null;
          void conferir();
        }, t.reolharMs + 500);
        reolhar.unref?.();
      }
    })().finally(() => {
      rodando = null;
      o.estadoMudou?.();
    });
    return rodando;
  }

  function agendar(): void {
    if (!ativa) return;
    if (aviso) clearTimeout(aviso);
    aviso = setTimeout(() => {
      aviso = null;
      void conferir();
    }, t.debounceMs);
    aviso.unref?.();
  }

  function garantirObservadores(dirs: string[]): void {
    const querer = new Map(dirs.map((d) => [d.toLowerCase(), d]));
    for (const [k, w] of observadores) {
      if (!querer.has(k)) {
        w.close();
        observadores.delete(k);
      }
    }
    for (const [k, d] of querer) {
      if (observadores.has(k)) continue;
      try {
        const w = fs.watch(d, { persistent: false }, () => agendar());
        w.on("error", () => {
          w.close();
          observadores.delete(k); // pasta sumiu: a conferida de rotina tenta de novo
        });
        observadores.set(k, w);
      } catch {
        /* sem permissão ou não existe mais */
      }
    }
  }

  return {
    /** Liga: confere logo depois e de tempos em tempos. */
    iniciar(atrasoMs = 0): void {
      if (ativa) return;
      ativa = true;
      rotina = setInterval(() => void conferir(), t.intervaloMs);
      rotina.unref?.();
      const primeiro = setTimeout(() => void conferir(), atrasoMs);
      primeiro.unref?.();
    },
    parar(): void {
      ativa = false;
      for (const x of [aviso, reolhar]) if (x) clearTimeout(x);
      if (rotina) clearInterval(rotina);
      aviso = reolhar = rotina = null;
      for (const w of observadores.values()) w.close();
      observadores.clear();
      acompanhando.clear();
    },
    conferir,
    agendar,
    ativa: () => ativa,
    conferindo: () => rodando !== null,
    ultima: () => dados.ultima,
    lojas: () => ({ ...lojas }),
    achados,
    /** Tira achados da lista (importados ou recusados). Devolve os tirados. */
    tirarAchados(keys: string[]): Achado[] {
      const set = new Set(keys);
      const tirados = dados.achados.filter((a) => set.has(a.key));
      dados.achados = dados.achados.filter((a) => !set.has(a.key));
      for (const k of keys) marcar(k);
      salvar();
      return tirados;
    },
    /**
     * Esquece a base de uma fonte (pasta tirada da lista) ou de todas (vigia
     * religada): o que existir na próxima conferida não conta como novo.
     */
    esquecerBase(fonte?: string): void {
      dados.base = fonte ? dados.base.filter((b) => b !== fonte) : [];
      salvar();
    },
  };
}
