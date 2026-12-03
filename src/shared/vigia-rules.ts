// Regras puras da "vigia de jogos novos": o Covil fica de olho nas pastas de
// jogos do usuário e nas lojas (Steam, Epic, Riot) e põe sozinho na biblioteca
// o que acabou de ser instalado.
//
// - Quando está "pronto": loja diz que terminou (StateFlags da Steam,
//   bIsIncompleteInstall da Epic) ou a pasta parou de mudar por um tempo e tem
//   .exe de jogo. Repack sendo extraído, download pela metade e pasta com só o
//   instalador não entram.
// - O que fazer: loja reconhecida ou nota alta entra sozinho; o resto com .exe
//   vira "achado novo" para o usuário decidir.
//
// Testadas em tests/vigia.test.mjs. O lado do disco fica em src/main/vigia.ts.

import type { ManifestoEpic } from "./launcher-rules.ts";
import { dentroDe, normalizarCaminho } from "./launcher-rules.ts";
import { NOTA_PROVAVEL, pastaConteiner, raizDoJogo } from "./full-scan-rules.ts";

/** Nota a partir da qual um jogo de pasta entra sozinho (igual ao "Provável" da varredura). */
export const NOTA_ENTRA_SOZINHO = NOTA_PROVAVEL;

// ---------- Chaves (o que já foi visto) ----------

export const chavePasta = (pasta: string) => `pasta:${normalizarCaminho(pasta)}`;
export const chaveSteam = (appid: string) => `steam:${appid}`;
export const chaveEpic = (appName: string) => `epic:${appName.toLowerCase()}`;
export const chaveRiot = (product: string, patchline: string) => `riot:${product}.${patchline}`.toLowerCase();

// ---------- Steam ----------

/** Bits do StateFlags do appmanifest (EAppState da Steam). */
const STEAM_INSTALADO = 4;
/** Desinstalado, desinstalando, arquivos faltando: não é jogo pronto. */
const STEAM_RUIM = 1 | 32 | 2048;

export interface EstadoSteam {
  appid: string;
  name: string;
  installdir: string;
  flags: number;
  /** Terminou de instalar (bit 4 ligado, sem desinstalar nem arquivo faltando). */
  instalado: boolean;
}

/** Lê appid, nome, pasta e StateFlags de um appmanifest_<appid>.acf. */
export function lerEstadoSteam(acf: string): EstadoSteam | null {
  const campo = (k: string) => {
    const m = new RegExp(`^\\s*"${k}"\\s+"((?:[^"\\\\]|\\\\.)*)"`, "mi").exec(acf);
    return m ? m[1]!.replace(/\\(.)/g, "$1") : null;
  };
  const appid = campo("appid");
  const installdir = campo("installdir");
  if (!appid || !/^\d+$/.test(appid) || !installdir) return null;
  const flags = Number(campo("StateFlags") ?? "0") || 0;
  // Primeira instalação: o bit 4 só liga no fim. Atualização de jogo já
  // instalado mantém o bit, mas aí o jogo já estava (e já foi visto).
  const instalado = (flags & STEAM_INSTALADO) !== 0 && (flags & STEAM_RUIM) === 0;
  return { appid, name: campo("name") ?? installdir, installdir, flags, instalado };
}

/** Coisas da Steam que não são jogos (redistribuíveis, Proton, servidores, SDKs). */
export function steamNaoEJogo(m: Pick<EstadoSteam, "appid" | "name">): boolean {
  if (["228980", "1070560", "1391110", "1628350", "1493710", "250820"].includes(m.appid)) return true;
  return /\b(redistributables?|proton|steam linux runtime|steamvr|dedicated server|sdk|soundtrack|ost|benchmark|tool(s|kit)?)\b/i.test(
    m.name,
  );
}

// ---------- Epic ----------

export interface ItemEpic extends ManifestoEpic {
  /** .exe relativo ao InstallLocation. */
  LaunchExecutable?: string;
  AppCategories?: string[];
}

export interface JogoDeLoja {
  chave: string;
  nome: string;
  pasta: string;
  /** .exe do jogo, se a loja diz (Epic). Senão o Covil procura na pasta. */
  exe: string | null;
  /** A loja diz que terminou de instalar. */
  pronto: boolean;
}

/** Um .item da Epic vira jogo de loja, ou null (Unreal Engine, plugin, sem pasta). */
export function jogoEpic(m: ItemEpic): JogoDeLoja | null {
  if (!m.AppName || !m.InstallLocation) return null;
  if (/^UE_\d/i.test(m.AppName) || /unreal engine/i.test(m.DisplayName ?? "")) return null;
  const cats = (m.AppCategories ?? []).map((c) => c.toLowerCase());
  if (cats.length && !cats.includes("games")) return null; // plugin, asset, programa
  const pasta = m.InstallLocation.replace(/\//g, "\\").replace(/\\+$/, "");
  const exe = m.LaunchExecutable?.trim()
    ? `${pasta}\\${m.LaunchExecutable.trim().replace(/\//g, "\\").replace(/^\\+/, "")}`
    : null;
  return {
    chave: chaveEpic(m.AppName),
    nome: m.DisplayName?.trim() || m.AppName,
    pasta,
    exe,
    pronto: !m.bIsIncompleteInstall,
  };
}

// ---------- Riot ----------

/** .exe que o Covil cadastra para cada jogo da Riot (o launcher-detect troca pelo Riot Client). */
export const EXE_RIOT: Record<string, string[]> = {
  league_of_legends: ["LeagueClient.exe"],
  valorant: ["VALORANT.exe", "live\\VALORANT.exe"],
  bacon: ["LoR.exe"],
};

// ---------- Pasta sendo escrita? ----------

/** Downloads pela metade (navegador, torrent, aria2...). */
const DOWNLOAD_INCOMPLETO = /\.(part|partial|crdownload|download|!qb|!ut|!bt|bc!|aria2|opdownload|tmp)$/i;

/** Arquivos de instalador de repack / pacote compactado. */
const PECA_DE_INSTALADOR = /^(fg-\d+|fg-optional-.*|fg-selective-.*|setup-.*|data\d*-\d+)\.bin$|\.(rar|7z|zip|iso|r\d\d)$/i;
const EXE_DE_INSTALADOR = /^(setup|install|instalar|installer)[^\\/]*\.exe$/i;

/** Tem arquivo de download que ainda não terminou? */
export function downloadIncompleto(arquivos: string[]): boolean {
  return arquivos.some((f) => DOWNLOAD_INCOMPLETO.test(f));
}

/** A pasta é um instalador (setup.exe + .bin/.rar do repack), não o jogo instalado. */
export function pareceInstalador(arquivosDoTopo: string[]): boolean {
  const temSetup = arquivosDoTopo.some((f) => EXE_DE_INSTALADOR.test(f));
  const temPecas = arquivosDoTopo.some((f) => PECA_DE_INSTALADOR.test(f));
  return temSetup && temPecas;
}

/** O que a vigia viu de uma pasta numa olhada. */
export interface Olhada {
  /** Quantidade de arquivos e pastas + bytes: muda enquanto alguém escreve. */
  impressao: string;
  /** Modificação mais recente lá dentro (ms). */
  maisRecenteMs: number;
  /** Tem .exe que não é instalador/ferramenta. */
  temExe: boolean;
  /** Arquivos .part/.crdownload etc. */
  incompleto: boolean;
  /** setup.exe + .bin do repack, ou só pacote compactado. */
  instalador: boolean;
}

export interface Acompanhamento {
  impressao: string;
  /** Desde quando a impressão é essa. */
  desdeMs: number;
}

export type Prontidao =
  /** Ainda mudando, ou mudou há pouco: olhar de novo depois. */
  | { estado: "esperando"; acompanhamento: Acompanhamento }
  /** Parou de mudar e tem .exe de jogo. */
  | { estado: "pronto" }
  /** Parada, mas sem jogo (instalador, pasta vazia): não entra. */
  | { estado: "sem-jogo"; instalador: boolean; acompanhamento: Acompanhamento };

/**
 * Decide se a pasta terminou de ser escrita. Pronta = mesma impressão há pelo
 * menos `estavelMs` e nada modificado nesse tempo. Repack extraindo, download
 * em andamento ou pasta recém-copiada continuam "esperando".
 */
export function decidirPronto(
  olhada: Olhada,
  anterior: Acompanhamento | null,
  agoraMs: number,
  estavelMs: number,
): Prontidao {
  const acompanhamento: Acompanhamento =
    anterior && anterior.impressao === olhada.impressao ? anterior : { impressao: olhada.impressao, desdeMs: agoraMs };
  const quietaPeloRelogio = agoraMs - olhada.maisRecenteMs >= estavelMs;
  // Primeira olhada numa pasta sem nada modificado há o dobro do tempo (instalada
  // com o Covil fechado): não precisa esperar a segunda olhada.
  const parada =
    quietaPeloRelogio &&
    (agoraMs - acompanhamento.desdeMs >= estavelMs || (!anterior && agoraMs - olhada.maisRecenteMs >= 2 * estavelMs));
  if (olhada.incompleto || !parada) return { estado: "esperando", acompanhamento };
  if (olhada.instalador || !olhada.temExe) return { estado: "sem-jogo", instalador: olhada.instalador, acompanhamento };
  return { estado: "pronto" };
}

// ---------- Entra sozinho ou vira achado? ----------

export type Destino = "entra" | "duvidoso" | "fora";

/**
 * Loja reconhecida ou nota alta: entra sozinho. Qualquer outro .exe numa pasta
 * de jogos do usuário: achado novo, para ele decidir. Sem .exe: fora.
 */
export function decidirDestino(j: { loja: boolean; score: number; temExe: boolean }): Destino {
  if (!j.temExe) return "fora";
  if (j.loja || j.score >= NOTA_ENTRA_SOZINHO) return "entra";
  return "duvidoso";
}

// ---------- Pastas sugeridas ----------

/**
 * Pastas de jogos sugeridas a partir da biblioteca: a pasta que guarda a pasta
 * de cada jogo (D:\Jogos para D:\Jogos\Celeste\Celeste.exe). Vale quando o nome
 * é de pasta de jogos (Jogos, Games, Repacks) ou quando já tem 2+ jogos lá.
 * Fica de fora o que as lojas já cobrem (steamapps, Riot, Epic), raiz de disco,
 * Program Files, Windows e a pasta do usuário.
 */
export function pastasSugeridas(exes: string[]): string[] {
  const contagem = new Map<string, { pasta: string; n: number }>();
  for (const exe of exes) {
    const pastaDoExe = exe.replace(/[\\/][^\\/]*$/, "");
    const raiz = raizDoJogo(pastaDoExe);
    const pai = raiz.replace(/[\\/][^\\/]*$/, "");
    if (!pai || pai === raiz || /^[a-z]:\\?$/i.test(pai)) continue;
    if (/[\\/]steamapps([\\/]|$)/i.test(pai)) continue;
    if (/[\\/](riot games|epic games)([\\/]|$)/i.test(pai)) continue;
    if (/^[a-z]:[\\/](windows|program files( \(x86\))?|programdata)$/i.test(pai)) continue;
    if (/^[a-z]:[\\/]users([\\/][^\\/]+)?$/i.test(pai)) continue;
    if (/^[a-z]:[\\/]users[\\/][^\\/]+[\\/]appdata([\\/]|$)/i.test(pai)) continue;
    const k = normalizarCaminho(pai);
    const atual = contagem.get(k) ?? { pasta: pai, n: 0 };
    atual.n++;
    contagem.set(k, atual);
  }
  const nome = (p: string) => p.split(/[\\/]/).pop() ?? "";
  const lista = [...contagem.values()]
    .filter((c) => c.n >= 2 || pastaConteiner(nome(c.pasta)))
    .map((c) => c.pasta);
  // Pasta dentro de outra sugerida: fica só a de cima se a de baixo não for contêiner próprio.
  return lista
    .filter((p) => !lista.some((q) => q !== p && dentroDe(p, q) && !pastaConteiner(nome(p))))
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** A pasta (ou o .exe) já está na biblioteca? */
export function jaNaBiblioteca(pasta: string, exesDaBiblioteca: string[]): boolean {
  return exesDaBiblioteca.some((e) => dentroDe(e, pasta));
}

/** Texto do aviso: "Chegou jogo novo: Celeste" / "Chegaram 3 jogos novos: A, B e C". */
export function textoDeChegada(nomes: string[]): string {
  if (nomes.length === 1) return `Chegou jogo novo: ${nomes[0]}`;
  const lista =
    nomes.length <= 3
      ? `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`
      : `${nomes.slice(0, 2).join(", ")} e mais ${nomes.length - 2}`;
  return `Chegaram ${nomes.length} jogos novos: ${lista}`;
}
