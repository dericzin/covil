// Regras puras do "detector": percebe jogo da biblioteca aberto por fora do
// Covil (pela Steam, por atalho, pelo launcher da loja) e passa a contar o
// tempo dele como se tivesse sido aberto pelo "Jogar".
//
// - Cada processo vale para o jogo cuja pasta mais específica o contém (pastas
//   uma dentro da outra não se confundem).
// - .exe que não é jogar (desinstalador, crash reporter, anticheat) e processos
//   de subpastas ignoradas (EasyAntiCheat, _CommonRedist) não contam.
// - Só conta como aberto depois de aparecer em duas listas seguidas: um
//   atualizador que roda poucos segundos não vira sessão.
// - O tempo conta desde que o processo começou (mesmo antes de o Covil abrir).
//
// Testadas em tests/detectar.test.mjs. O laço fica em src/main/detector.ts.

import type { Processo } from "./acompanhar-rules.ts";
import { exeIgnorado, pastaIgnorada } from "./scan-rules.ts";

/** Intervalo entre as listas quando nenhum jogo está aberto. */
export const DETECTAR_MS = 30_000;
/** Com algum jogo aberto (dois ao mesmo tempo é raro): olha bem menos. */
export const DETECTAR_OCUPADO_MS = 120_000;
/** Sessão percebida por fora mais curta que isso não conta. */
export const SESSAO_MINIMA_MS = 60_000;

export interface Alvo {
  id: string;
  /** Pasta do jogo: minúsculas, terminada em barra. */
  pasta: string;
}

export interface Achado {
  pids: number[];
  /** Início do processo mais antigo do jogo (ms desde 1970); null: o Windows não disse. */
  inicio: number | null;
}

/** O processo conta como jogo? (não é desinstalador, anticheat, subpasta ignorada...) */
function processoDeJogo(caminho: string, pasta: string): boolean {
  const resto = caminho.slice(pasta.length).split(/[\\/]+/).filter(Boolean);
  const exe = resto.pop();
  if (!exe || exeIgnorado(exe)) return false;
  return !resto.some((dir) => pastaIgnorada(dir));
}

/** Jogos com processo aberto, fora os que já estão sendo acompanhados. */
export function jogosAbertos(processos: Processo[], alvos: Alvo[], ocupados: Iterable<string>): Map<string, Achado> {
  const fora = new Set(ocupados);
  // Pasta mais longa primeiro: a mais específica ganha.
  const ordem = alvos.filter((a) => !!a.pasta).sort((a, b) => b.pasta.length - a.pasta.length);
  const achados = new Map<string, Achado>();
  for (const p of processos) {
    const caminho = p.caminho.toLowerCase();
    const alvo = ordem.find((a) => caminho.startsWith(a.pasta));
    if (!alvo || fora.has(alvo.id) || !processoDeJogo(caminho, alvo.pasta)) continue;
    const a = achados.get(alvo.id) ?? { pids: [], inicio: null };
    a.pids.push(p.pid);
    if (p.inicio != null && (a.inicio == null || p.inicio < a.inicio)) a.inicio = p.inicio;
    achados.set(alvo.id, a);
  }
  return achados;
}

/**
 * Confirma os achados que já estavam na lista anterior.
 * Devolve os confirmados e o que guardar para a próxima lista.
 */
export function confirmar(
  anteriores: ReadonlySet<string>,
  achados: Map<string, Achado>,
): { confirmados: [string, Achado][]; vistos: Set<string> } {
  const confirmados = [...achados].filter(([id]) => anteriores.has(id));
  const vistos = new Set([...achados.keys()].filter((id) => !anteriores.has(id)));
  return { confirmados, vistos };
}

/** Quando a sessão começou: o início do processo, se fizer sentido; senão, agora. */
export function inicioDaSessao(inicio: number | null, agora: number): number {
  return inicio != null && Number.isFinite(inicio) && inicio > 0 && inicio <= agora ? inicio : agora;
}
