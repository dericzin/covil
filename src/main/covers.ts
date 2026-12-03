import { nativeImage, net } from "electron";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { CoverOption, CoverSearchResult, CoverSource, Game } from "../shared/types.ts";
import {
  appidDoEndereco,
  arquivosDoCacheSteam,
  ehArquivoDeCapaSteam,
  ehImagemDeCapaLocal,
  ehRetrato,
  escolherMelhor,
  hostDeCapaPermitido,
  limparNomeParaBusca,
  nomeBomParaBuscaAutomatica,
  resultadoCerto,
  ordenarPorSemelhanca,
  urlDaCapaSteam,
} from "../shared/cover-rules.ts";
import { pastaSteam } from "../shared/launcher-rules.ts";
import { manifestosSteam } from "./launcher-detect.ts";
import { chaveSteamGridDb } from "./settings.ts";

// Busca de capas em retrato. Regras e ordem das fontes em src/shared/cover-rules.ts.
// A janela só recebe miniaturas e ids opacos; baixar é sempre aqui, e só de
// arquivos achados pela busca ou de hosts conhecidos (Steam, SteamGridDB).

type Origem = { tipo: "arquivo"; caminho: string } | { tipo: "url"; url: string };

interface Achado {
  source: CoverSource;
  title: string;
  origem: Origem;
  preview: string;
}

/** Opções da última busca de cada jogo: id opaco -> de onde vem. */
const opcoes = new Map<string, Origem>();

const TEMPO_LIMITE = 15000;
const SGDB = "https://www.steamgriddb.com/api/v2";

class ChaveRecusada extends Error {}

async function pegarJson<T>(url: string, headers: Record<string, string> = {}): Promise<T> {
  const r = await net.fetch(url, { headers, signal: AbortSignal.timeout(TEMPO_LIMITE) });
  if (r.status === 401 || r.status === 403) throw new ChaveRecusada();
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

// ---------- Arquivos do PC ----------

let pastaDaSteam: string | null | undefined;

/** Pasta do cliente da Steam (onde fica appcache), pelo registro ou nos lugares de sempre. */
function steamInstalada(): string | null {
  if (pastaDaSteam !== undefined) return pastaDaSteam;
  const candidatos: string[] = [];
  try {
    const saida = execFileSync("reg", ["query", "HKCU\\Software\\Valve\\Steam", "/v", "SteamPath"], {
      encoding: "utf8",
      windowsHide: true,
      timeout: 5000,
    });
    const m = /SteamPath\s+REG_\w+\s+(.+)/i.exec(saida);
    if (m) candidatos.push(m[1]!.trim().replace(/\//g, "\\"));
  } catch {
    /* Steam não instalada */
  }
  candidatos.push("C:\\Program Files (x86)\\Steam", "C:\\Program Files\\Steam");
  pastaDaSteam = candidatos.find((p) => fs.existsSync(path.join(p, "appcache", "librarycache"))) ?? null;
  return pastaDaSteam;
}

/** appid da Steam do jogo: pelo launcher salvo ou pelo appmanifest da biblioteca. */
export function appidDoJogo(game: Game): string | null {
  if (game.launchVia?.kind === "steam") {
    const id = appidDoEndereco(game.launchVia.target);
    if (id) return id;
  }
  const p = pastaSteam(game.exePath);
  if (!p) return null;
  try {
    const m = manifestosSteam(p.biblioteca).find((x) => x.installdir.toLowerCase() === p.installdir.toLowerCase());
    return m?.appid ?? null;
  } catch {
    return null;
  }
}

function capaDoCacheSteam(appid: string): string | null {
  const steam = steamInstalada();
  if (!steam) return null;
  const cache = path.join(steam, "appcache", "librarycache");
  for (const rel of arquivosDoCacheSteam(appid)) {
    const f = path.join(cache, rel);
    if (fs.existsSync(f)) return f;
  }
  // Layout de 2024: librarycache\<appid>\<hash>\library_600x900.jpg
  try {
    for (const d of fs.readdirSync(path.join(cache, appid), { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const sub = path.join(cache, appid, d.name);
      const f = fs.readdirSync(sub).find(ehArquivoDeCapaSteam);
      if (f) return path.join(sub, f);
    }
  } catch {
    /* sem pasta desse appid */
  }
  return null;
}

/** Miniatura de um arquivo do PC, se for imagem em retrato. */
function miniaturaLocal(arquivo: string, exigirRetrato: boolean): string | null {
  try {
    const img = nativeImage.createFromPath(arquivo);
    if (img.isEmpty()) return null;
    const { width, height } = img.getSize();
    if (exigirRetrato && !ehRetrato(width, height)) return null;
    return img.resize({ width: Math.min(width, 300), quality: "good" }).toDataURL();
  } catch {
    return null;
  }
}

/** Pastas onde imagens que vieram com o jogo costumam ficar. */
function pastasDoJogo(game: Game): string[] {
  const exeDir = path.dirname(game.exePath);
  const pastas = [exeDir, game.workingDir, game.launchVia?.watchDir ?? ""];
  // Binaries\Win64, bin\x64...: sobe até duas pastas, nunca até a raiz do disco.
  let p = exeDir;
  for (let i = 0; i < 2; i++) {
    const cima = path.dirname(p);
    if (cima === p || path.parse(cima).root === cima) break;
    pastas.push(cima);
    p = cima;
  }
  const vistos = new Set<string>();
  const r: string[] = [];
  for (const x of pastas) {
    if (!x || vistos.has(x.toLowerCase())) continue;
    vistos.add(x.toLowerCase());
    r.push(x);
  }
  return r;
}

function capasNaPasta(game: Game): Achado[] {
  const r: Achado[] = [];
  for (const pasta of pastasDoJogo(game)) {
    let nomes: string[];
    try {
      nomes = fs.readdirSync(pasta);
    } catch {
      continue;
    }
    for (const n of nomes) {
      if (!ehImagemDeCapaLocal(n)) continue;
      const caminho = path.join(pasta, n);
      const preview = miniaturaLocal(caminho, true);
      if (preview) r.push({ source: "pasta", title: n, origem: { tipo: "arquivo", caminho }, preview });
      if (r.length >= 4) return r;
    }
  }
  return r;
}

function achadosLocais(game: Game, appid: string | null): Achado[] {
  const r: Achado[] = [];
  if (appid) {
    const f = capaDoCacheSteam(appid);
    const preview = f && miniaturaLocal(f, false);
    if (f && preview) r.push({ source: "steam-local", title: "Biblioteca da Steam", origem: { tipo: "arquivo", caminho: f }, preview });
  }
  return [...r, ...capasNaPasta(game)];
}

// ---------- Steam (sem chave) ----------

interface ItemDaLoja {
  id: number;
  name: string;
  type: string;
}

interface AssetsSteam {
  asset_url_format?: string;
  library_capsule?: string;
  library_capsule_2x?: string;
  /** Tipo do item na loja: 0 é jogo; trilha sonora e DLC vêm com outro número. */
  tipo?: number;
}

/** Caminhos das capas (com hash) de vários appids de uma vez. */
async function assetsSteam(appids: string[]): Promise<Map<string, AssetsSteam>> {
  const r = new Map<string, AssetsSteam>();
  if (!appids.length) return r;
  const entrada = {
    ids: appids.map((a) => ({ appid: Number(a) })),
    context: { language: "english", country_code: "US" },
    data_request: { include_assets: true },
  };
  try {
    const url = `https://api.steampowered.com/IStoreBrowseService/GetItems/v1?input_json=${encodeURIComponent(JSON.stringify(entrada))}`;
    const dados = await pegarJson<{
      response?: { store_items?: { appid?: number; id?: number; type?: number; assets?: AssetsSteam }[] };
    }>(url);
    for (const it of dados.response?.store_items ?? []) {
      const id = String(it.appid ?? it.id ?? "");
      if (id && it.assets) r.set(id, { ...it.assets, tipo: it.type });
    }
  } catch {
    /* sem os caminhos novos: usa o endereço antigo */
  }
  return r;
}

async function buscarNaSteam(termo: string, appidConhecido: string | null): Promise<{ appid: string; title: string; url: string }[]> {
  const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(termo)}&l=english&cc=US`;
  const dados = await pegarJson<{ items?: ItemDaLoja[] }>(url);
  let itens = (dados.items ?? []).filter((i) => i.type === "app").map((i) => ({ appid: String(i.id), nome: i.name }));
  itens = ordenarPorSemelhanca(termo, itens);
  if (appidConhecido) {
    itens = [{ appid: appidConhecido, nome: termo }, ...itens.filter((i) => i.appid !== appidConhecido)];
  }
  itens = itens.slice(0, 8);
  const assets = await assetsSteam(itens.map((i) => i.appid));
  // Só jogos com capa em retrato (trilha sonora e DLC ficam de fora); sem os assets, todos.
  return itens
    .filter((i) => {
      if (assets.size === 0) return true;
      const a = assets.get(i.appid);
      return !!a?.library_capsule && (a.tipo === undefined || a.tipo === 0 || i.appid === appidConhecido);
    })
    .map((i) => ({ appid: i.appid, title: i.nome, url: urlDaCapaSteam(i.appid, assets.get(i.appid)) }));
}

function miniaturaSteam(url: string): string {
  // A versão 2x pesa o dobro: a grade usa a normal.
  return url.replace("library_capsule_2x", "library_capsule").replace("library_600x900_2x", "library_600x900");
}

// ---------- SteamGridDB (com chave) ----------

interface JogoSgdb {
  id: number;
  name: string;
}

interface GradeSgdb {
  url: string;
  thumb: string;
  width: number;
  height: number;
}

const DIMENSOES = "600x900,342x482,660x930";

async function gradesSgdb(chave: string, caminho: string): Promise<GradeSgdb[]> {
  const dados = await pegarJson<{ success: boolean; data?: GradeSgdb[] }>(
    `${SGDB}/grids/${caminho}?dimensions=${DIMENSOES}&types=static&nsfw=false&humor=false`,
    { Authorization: `Bearer ${chave}` },
  );
  return (dados.data ?? []).filter((g) => hostDeCapaPermitido(g.url));
}

async function buscarNaSteamGridDb(
  chave: string,
  termo: string,
  appid: string | null,
  jogos: number,
): Promise<{ title: string; grades: GradeSgdb[] }[]> {
  const r: { title: string; grades: GradeSgdb[] }[] = [];
  if (appid) {
    try {
      const grades = await gradesSgdb(chave, `steam/${appid}`);
      if (grades.length) r.push({ title: termo, grades });
    } catch (e) {
      if (e instanceof ChaveRecusada) throw e;
    }
    if (r.length && jogos === 1) return r;
  }
  const dados = await pegarJson<{ data?: JogoSgdb[] }>(`${SGDB}/search/autocomplete/${encodeURIComponent(termo)}`, {
    Authorization: `Bearer ${chave}`,
  });
  const achados = ordenarPorSemelhanca(
    termo,
    (dados.data ?? []).map((j) => ({ ...j, nome: j.name })),
  ).slice(0, jogos);
  for (const j of achados) {
    const grades = await gradesSgdb(chave, `game/${j.id}`);
    if (grades.length) r.push({ title: j.name, grades });
  }
  return r;
}

/** Confere a chave com uma busca qualquer. */
export async function testarChaveSteamGridDb(chave: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    await pegarJson(`${SGDB}/search/autocomplete/portal`, { Authorization: `Bearer ${chave}` });
    return { ok: true };
  } catch (e) {
    if (e instanceof ChaveRecusada) return { ok: false, error: "A SteamGridDB não aceitou essa chave. Confere se copiou inteira." };
    return { ok: false, error: "Não deu pra falar com a SteamGridDB agora. Confere a internet e tenta de novo." };
  }
}

// ---------- Busca ----------

/** Nome para buscar: o da loja, se o jogo veio de uma; senão o do Covil, limpo. */
export function termoDoJogo(game: Game): string {
  return limparNomeParaBusca(game.launchVia?.name || game.name);
}

function registrar(achado: Achado): CoverOption {
  const id = randomUUID();
  opcoes.set(id, achado.origem);
  return { id, source: achado.source, title: achado.title, preview: achado.preview };
}

/** Busca para a grade de "Buscar capa": tudo que achar, local primeiro. */
export async function buscarCapas(game: Game, consulta?: string): Promise<CoverSearchResult> {
  const termo = limparNomeParaBusca(consulta?.trim() || termoDoJogo(game)) || game.name;
  // Com termo digitado pelo usuário, o appid salvo pode ser de outro jogo: só vale sem consulta.
  const appid = consulta?.trim() ? null : appidDoJogo(game);
  const avisos: string[] = [];
  opcoes.clear();
  const achados: Achado[] = consulta?.trim() ? [] : achadosLocais(game, appid);

  const chave = chaveSteamGridDb();
  const [sgdb, steam] = await Promise.allSettled([
    chave ? buscarNaSteamGridDb(chave, termo, appid, 2) : Promise.resolve([]),
    buscarNaSteam(termo, appid),
  ]);

  if (sgdb.status === "fulfilled") {
    for (const j of sgdb.value) {
      for (const g of j.grades.slice(0, 10)) {
        achados.push({ source: "steamgriddb", title: j.title, origem: { tipo: "url", url: g.url }, preview: g.thumb || g.url });
      }
    }
  } else {
    avisos.push(
      sgdb.reason instanceof ChaveRecusada
        ? "A SteamGridDB recusou a chave. Confere em Configurações."
        : "A SteamGridDB não respondeu.",
    );
  }

  if (steam.status === "fulfilled") {
    for (const s of steam.value) {
      achados.push({ source: "steam", title: s.title, origem: { tipo: "url", url: s.url }, preview: miniaturaSteam(s.url) });
    }
  } else {
    avisos.push("A loja da Steam não respondeu. Tá sem internet?");
  }

  return { query: termo, options: achados.map(registrar), warnings: avisos };
}

/**
 * Melhor capa sem perguntar, para "Buscar capas para todos". Só arrisca
 * quando o nome bate (ou o appid é conhecido); senão devolve null.
 */
async function melhorAutomatica(game: Game, chave: string | null): Promise<Origem[]> {
  const termo = termoDoJogo(game);
  const appid = appidDoJogo(game);
  const r: Origem[] = [];
  for (const a of achadosLocais(game, appid)) r.push(a.origem);
  if (appid) r.push({ tipo: "url", url: urlDaCapaSteam(appid, (await assetsSteam([appid])).get(appid)) });
  if (chave) {
    try {
      const jogos = await buscarNaSteamGridDb(chave, termo, appid, 1);
      const j = jogos[0];
      if (j && (appid || escolherMelhor(termo, [{ nome: j.title }]))) r.push({ tipo: "url", url: j.grades[0]!.url });
    } catch {
      /* segue para a Steam */
    }
  }
  try {
    const achados = await buscarNaSteam(termo, null);
    const melhor = escolherMelhor(termo, achados.map((a) => ({ ...a, nome: a.title })));
    if (melhor) r.push({ tipo: "url", url: melhor.url });
  } catch {
    /* sem internet */
  }
  return r;
}

/**
 * Só o que é certo, para aplicar ao adicionar sem perguntar: appid da Steam
 * conhecido (o próprio jogo) ou nome igual e único (resultadoCerto). Imagens
 * soltas na pasta do jogo não entram: podem ser qualquer coisa.
 */
async function capaCerta(game: Game, chave: string | null): Promise<Origem[]> {
  const termo = termoDoJogo(game);
  const appid = appidDoJogo(game);
  const r: Origem[] = [];
  if (appid) {
    const f = capaDoCacheSteam(appid);
    if (f) r.push({ tipo: "arquivo", caminho: f });
    r.push({ tipo: "url", url: urlDaCapaSteam(appid, (await assetsSteam([appid])).get(appid)) });
    if (chave) {
      try {
        const g = (await gradesSgdb(chave, `steam/${appid}`))[0];
        if (g) r.push({ tipo: "url", url: g.url });
      } catch {
        /* fica com a da Steam */
      }
    }
    return r;
  }
  if (!nomeBomParaBuscaAutomatica(termo)) return r;
  if (chave) {
    try {
      const dados = await pegarJson<{ data?: JogoSgdb[] }>(
        `${SGDB}/search/autocomplete/${encodeURIComponent(termo)}`,
        { Authorization: `Bearer ${chave}` },
      );
      const certo = resultadoCerto(termo, (dados.data ?? []).map((j) => ({ ...j, nome: j.name })));
      const g = certo && (await gradesSgdb(chave, `game/${certo.id}`))[0];
      if (g) r.push({ tipo: "url", url: g.url });
    } catch {
      /* segue para a Steam */
    }
  }
  try {
    const achados = await buscarNaSteam(termo, null);
    const certo = resultadoCerto(termo, achados.map((a) => ({ ...a, nome: a.title })));
    if (certo) r.push({ tipo: "url", url: certo.url });
  } catch {
    /* sem internet: fica sem capa, em silêncio */
  }
  return r;
}

// ---------- Ao adicionar ----------

interface Ganchos {
  obter: (id: string) => Game | null;
  pastaDeCapas: () => string;
  /** Liga a capa ao jogo (se ele ainda estiver sem). Devolve se ligou. */
  aplicar: (id: string, arquivo: string) => boolean;
  /** Fila vazia: nomes dos jogos que ganharam capa nesta leva. */
  terminou: (nomes: string[]) => void;
}

let ganchos: Ganchos | null = null;
const fila: string[] = [];
let ativos = 0;
let ganharamCapa: string[] = [];
/** Poucos ao mesmo tempo: as lojas não gostam de rajada. */
const AO_MESMO_TEMPO = 2;

export function configurarCapaAoAdicionar(g: Ganchos): void {
  ganchos = g;
}

/** Busca, em segundo plano, a capa certa dos jogos recém-adicionados. */
export function buscarCapaAoAdicionar(ids: string[]): void {
  for (const id of ids) if (!fila.includes(id)) fila.push(id);
  for (let i = ativos; i < AO_MESMO_TEMPO; i++) void proximoDaFila();
}

async function proximoDaFila(): Promise<void> {
  const id = fila.shift();
  if (!id || !ganchos) return;
  ativos++;
  try {
    const g = ganchos.obter(id);
    if (g && !g.cover) {
      for (const origem of await capaCerta(g, chaveSteamGridDb())) {
        try {
          const arquivo = await gravarImagem(id, origem, ganchos.pastaDeCapas());
          if (ganchos.aplicar(id, arquivo)) ganharamCapa.push(ganchos.obter(id)?.name ?? g.name);
          break;
        } catch {
          /* tenta a próxima fonte */
        }
      }
    }
  } catch {
    /* falha em silêncio */
  } finally {
    ativos--;
  }
  if (fila.length) return proximoDaFila();
  if (ativos === 0) {
    const nomes = ganharamCapa;
    ganharamCapa = [];
    if (nomes.length) ganchos.terminou(nomes);
  }
}

export function cancelarCapaAoAdicionar(): void {
  fila.length = 0;
}

// ---------- Gravar ----------

const EXTENSOES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
};

/** Baixa ou copia a imagem para covers\. Devolve o nome do arquivo. */
async function gravarImagem(id: string, origem: Origem, pastaDeCapas: string): Promise<string> {
  let dados: Buffer;
  let ext: string;
  if (origem.tipo === "arquivo") {
    dados = fs.readFileSync(origem.caminho);
    ext = path.extname(origem.caminho).toLowerCase() || ".jpg";
  } else {
    if (!hostDeCapaPermitido(origem.url)) throw new Error("endereço não permitido");
    const r = await net.fetch(origem.url, { signal: AbortSignal.timeout(TEMPO_LIMITE * 2) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const tipo = (r.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!tipo.startsWith("image/")) throw new Error("não é imagem");
    dados = Buffer.from(await r.arrayBuffer());
    ext = EXTENSOES[tipo] ?? (path.extname(new URL(origem.url).pathname).toLowerCase() || ".jpg");
  }
  if (dados.length < 1024) throw new Error("imagem vazia");
  // webp o nativeImage não lê; o resto tem de abrir como imagem.
  if (ext !== ".webp" && nativeImage.createFromBuffer(dados).isEmpty()) throw new Error("imagem quebrada");
  const nome = `${id}-capa-${Date.now()}${ext}`;
  fs.writeFileSync(path.join(pastaDeCapas, nome), dados);
  return nome;
}

export async function aplicarOpcao(
  gameId: string,
  opcaoId: string,
  pastaDeCapas: string,
): Promise<{ ok: true; arquivo: string } | { ok: false; error: string }> {
  const origem = opcoes.get(opcaoId);
  if (!origem) return { ok: false, error: "Essa opção expirou. Busca de novo." };
  try {
    return { ok: true, arquivo: await gravarImagem(gameId, origem, pastaDeCapas) };
  } catch {
    return { ok: false, error: "Não deu pra baixar essa capa. Tenta outra." };
  }
}

// ---------- Todos de uma vez ----------

let cancelado = false;
let rodandoLote = false;

export function cancelarLote(): void {
  cancelado = true;
}

/**
 * Para cada jogo sem capa, a melhor opção automática. Um por vez (as lojas
 * não gostam de rajada). `aplicar` liga o arquivo ao jogo.
 */
export async function capasParaTodos(
  jogos: Game[],
  pastaDeCapas: string,
  aplicar: (id: string, arquivo: string) => void,
  progresso: (done: number, nome: string, achadas: number) => void,
): Promise<{ canceled: boolean; found: number; missing: string[] }> {
  if (rodandoLote) return { canceled: true, found: 0, missing: [] };
  rodandoLote = true;
  cancelado = false;
  const chave = chaveSteamGridDb();
  let achadas = 0;
  const faltando: string[] = [];
  try {
    for (let i = 0; i < jogos.length; i++) {
      if (cancelado) return { canceled: true, found: achadas, missing: faltando };
      const g = jogos[i]!;
      progresso(i, g.name, achadas);
      let ok = false;
      for (const origem of await melhorAutomatica(g, chave)) {
        if (cancelado) break;
        try {
          aplicar(g.id, await gravarImagem(g.id, origem, pastaDeCapas));
          ok = true;
          break;
        } catch {
          /* tenta a próxima fonte */
        }
      }
      if (ok) achadas++;
      else if (!cancelado) faltando.push(g.name);
    }
    progresso(jogos.length, "", achadas);
    return { canceled: cancelado, found: achadas, missing: faltando };
  } finally {
    rodandoLote = false;
  }
}

export function loteRodando(): boolean {
  return rodandoLote;
}
