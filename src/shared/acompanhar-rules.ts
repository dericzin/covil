// Como acompanhar um jogo aberto sem pesar no PC.
//
// Listar os processos do Windows custa caro (abre um PowerShell: quase 1 s de
// CPU), e repetir isso a cada poucos segundos trava o jogo em PC fraco. Então a
// lista completa só serve para achar o jogo; achado, o Covil guarda os PIDs e
// só pergunta se eles continuam vivos, o que não abre processo nenhum. Quando
// todos morrem, lista de novo para pegar a troca de processo (o cliente do LoL
// vira a partida, o bootstrap vira o jogo).
//
// Regras puras, testadas em tests/acompanhar.test.mjs.

/** De quanto em quanto tempo perguntar se os PIDs guardados continuam vivos. */
export const OLHADA_MS = 5000;
/** Intervalo entre as listas completas enquanto o jogo ainda não apareceu. */
export const PROCURA_MS = 12000;

export interface Processo {
  pid: number;
  caminho: string;
  /** Quando o processo começou (ms desde 1970), se o Windows disse. */
  inicio?: number;
}

/** Linhas "pid|caminho do .exe" ou "pid|caminho|início em ms" (caminho no Windows não tem "|"). */
export function lerProcessos(saida: string): Processo[] {
  const processos: Processo[] = [];
  for (const linha of saida.split(/\r?\n/)) {
    const m = /^\s*(\d+)\|([^|]+?)(?:\|(\d+))?\s*$/.exec(linha);
    if (!m || Number(m[1]) <= 0) continue;
    const p: Processo = { pid: Number(m[1]), caminho: m[2]! };
    if (m[3] && Number(m[3]) > 0) p.inicio = Number(m[3]);
    processos.push(p);
  }
  return processos;
}

/**
 * O processo é um destes .exe da pasta? exes: caminhos relativos à pasta, em
 * minúsculas ("game\league of legends.exe").
 */
export function ehExeDaPasta(caminho: string, pasta: string, exes: readonly string[]): boolean {
  const c = caminho.toLowerCase().replace(/\//g, "\\");
  return c.startsWith(pasta) && exes.includes(c.slice(pasta.length).replace(/^\\+/, ""));
}

/**
 * PIDs dos processos abertos de dentro da pasta (minúsculas, terminada em barra).
 * Com exes, só os desses .exe (a partida do LoL, e não o cliente).
 */
export function pidsDaPasta(processos: Processo[], pasta: string, exes?: readonly string[] | null): number[] {
  return processos
    .filter((p) => (exes ? ehExeDaPasta(p.caminho, pasta, exes) : p.caminho.toLowerCase().startsWith(pasta)))
    .map((p) => p.pid);
}

/** Processos da pasta separados em partida (os .exe dela) e cliente (o resto). */
export function separarPartida(
  processos: Processo[],
  pasta: string,
  exes: readonly string[],
): { cliente: number[]; partida: Processo[] } {
  const cliente: number[] = [];
  const partida: Processo[] = [];
  for (const p of processos) {
    if (!p.caminho.toLowerCase().replace(/\//g, "\\").startsWith(pasta)) continue;
    if (ehExeDaPasta(p.caminho, pasta, exes)) partida.push(p);
    else cliente.push(p.pid);
  }
  return { cliente, partida };
}

export interface Acompanhamento {
  /** Processos do jogo que estavam vivos na última olhada. */
  pids: number[];
  /** O jogo já apareceu alguma vez. */
  visto: boolean;
  /** Listas completas seguidas sem nada, depois de o jogo ter aparecido. */
  faltas: number;
}

export const ACOMPANHAMENTO_INICIAL: Acompanhamento = { pids: [], visto: false, faltas: 0 };

export type Olhada =
  /** Quais dos PIDs guardados continuam vivos (olhada barata). */
  | { tipo: "vivos"; vivos: number[] }
  /** PIDs da pasta numa lista completa; desistir = não esperar mais o jogo aparecer. */
  | { tipo: "lista"; pids: number[]; desistir: boolean };

export interface Passo {
  estado: Acompanhamento;
  fazer: "vivos" | "lista" | "encerrar";
  /** Quanto esperar antes de fazer. */
  esperaMs: number;
}

/** faltasParaFechar: quantas listas vazias seguidas até dar o jogo como fechado. */
export function proximoPasso(estado: Acompanhamento, olhada: Olhada, faltasParaFechar: number): Passo {
  if (olhada.tipo === "vivos") {
    const pids = estado.pids.filter((p) => olhada.vivos.includes(p));
    // Morreu tudo: lista na hora, pode ter sido a troca de processo.
    return pids.length
      ? { estado: { ...estado, pids, faltas: 0 }, fazer: "vivos", esperaMs: OLHADA_MS }
      : { estado: { ...estado, pids }, fazer: "lista", esperaMs: 0 };
  }
  if (olhada.pids.length) {
    return { estado: { pids: olhada.pids, visto: true, faltas: 0 }, fazer: "vivos", esperaMs: OLHADA_MS };
  }
  if (estado.visto) {
    const faltas = estado.faltas + 1;
    return {
      estado: { pids: [], visto: true, faltas },
      fazer: faltas >= faltasParaFechar ? "encerrar" : "lista",
      esperaMs: faltas >= faltasParaFechar ? 0 : OLHADA_MS,
    };
  }
  return {
    estado: { ...estado, pids: [] },
    fazer: olhada.desistir ? "encerrar" : "lista",
    esperaMs: olhada.desistir ? 0 : PROCURA_MS,
  };
}
