// Regras de "Abrir o Covil quando o Windows iniciar" (ver src/main/startup.ts).
// Puras, para dar para testar sem Electron.

import type { StartupState } from "./types.ts";

/** Nome do valor em HKCU\Software\Microsoft\Windows\CurrentVersion\Run (o desinstalador apaga o mesmo). */
export const NOME_NA_INICIALIZACAO = "Covil";

/** Argumento do atalho de inicialização: abre minimizado, sem roubar o foco. */
export const ARG_ESCONDIDO = "--escondido";

/** Entrada da inicialização como o Electron devolve (launchItems). */
export interface ItemDeInicializacao {
  name: string;
  path: string;
  args: string[];
  scope: "user" | "machine";
  enabled: boolean;
}

function mesmoCaminho(a: string, b: string): boolean {
  const n = (s: string) => s.replace(/^"|"$/g, "").replace(/\//g, "\\").toLowerCase();
  return n(a) === n(b);
}

/**
 * O que está de fato registrado no Windows para este .exe. Só conta a entrada
 * do usuário com o nome do Covil; outra apontando para outro lugar (Covil
 * instalado em outra pasta) aparece como `outroCaminho`. `escondido`: o
 * Windows abre este .exe com --escondido (o Electron não devolve argumentos
 * com "--" em launchItems, então quem chama confere à parte).
 */
export function estadoDaInicializacao(
  itens: ItemDeInicializacao[],
  exe: string,
  escondido = false,
): Omit<StartupState, "disponivel"> {
  const nossos = itens.filter((i) => i.scope === "user" && i.name === NOME_NA_INICIALIZACAO);
  const item = nossos.find((i) => mesmoCaminho(i.path, exe));
  if (!item) {
    return { ligado: false, minimizado: true, desativadoNoWindows: false, outroCaminho: nossos.length > 0 };
  }
  return {
    ligado: item.enabled,
    minimizado: escondido || item.args.includes(ARG_ESCONDIDO),
    desativadoNoWindows: !item.enabled,
    outroCaminho: false,
  };
}

/** Valor (REG_SZ) de `nome` na saída do `reg.exe query ... /v nome`. */
export function valorDoRegQuery(saida: string, nome: string): string | null {
  for (const linha of saida.split(/\r?\n/)) {
    const m = /^\s+(.+?)\s{4}REG_(?:EXPAND_)?SZ\s{4}(.*)$/.exec(linha);
    if (m && m[1] === nome) return m[2].trim();
  }
  return null;
}

/** A linha de comando gravada abre o Covil com --escondido. */
export function linhaEscondida(linha: string | null): boolean {
  if (!linha) return false;
  // Tira o .exe (com ou sem aspas) e olha só os argumentos.
  const args = linha.startsWith('"') ? linha.slice(linha.indexOf('"', 1) + 1) : linha.replace(/^\S+/, "");
  return args.split(/\s+/).includes(ARG_ESCONDIDO);
}

/** Argumentos do atalho conforme "Começar minimizado". */
export function argumentosDaInicializacao(minimizado: boolean): string[] {
  return minimizado ? [ARG_ESCONDIDO] : [];
}

/** O Covil foi aberto pelo atalho minimizado. */
export function abertoEscondido(argv: readonly string[]): boolean {
  return argv.includes(ARG_ESCONDIDO);
}
