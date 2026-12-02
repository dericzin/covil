// Regras puras do desinstalador que vem com o jogo: como reconhecer, qual
// preferir, onde procurar e como saber se ele ainda está rodando.
// Testadas em tests/uninstall.test.mjs.

import path from "node:path";
import { limparNomeDoJogo } from "./scan-rules.ts";

const win = path.win32;

export type TipoDeDesinstalador = "inno" | "nsis" | "outro";

/** unins000.exe (Inno Setup), uninst.exe / uninstall*.exe (NSIS e outros). */
export function ehDesinstalador(nomeDoArquivo: string): boolean {
  const n = win.basename(nomeDoArquivo).toLowerCase();
  if (!n.endsWith(".exe")) return false;
  return /^unins\d+\.exe$/.test(n) || /^uninst[\w\s\-.]*\.exe$/.test(n);
}

export function tipoDeDesinstalador(nomeDoArquivo: string): TipoDeDesinstalador {
  const n = win.basename(nomeDoArquivo).toLowerCase();
  if (/^unins\d+\.exe$/.test(n)) return "inno";
  if (n === "uninst.exe" || n === "uninstall.exe") return "nsis";
  return "outro";
}

/** Parâmetros do modo silencioso. Sem tipo conhecido, não há modo silencioso. */
export function argumentosSilenciosos(tipo: TipoDeDesinstalador): string[] | null {
  if (tipo === "inno") return ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"];
  if (tipo === "nsis") return ["/S"];
  return null;
}

/** Número do desinstalador do Inno (unins003.exe → 3); os outros, -1. */
function numeroDoInno(arquivo: string): number {
  const m = /^unins(\d+)\.exe$/i.exec(win.basename(arquivo));
  return m ? Number(m[1]) : -1;
}

export interface CandidatoADesinstalador {
  path: string;
  /** 0: na pasta do jogo (ou acima dela); 1: numa subpasta. */
  nivel: number;
  mtimeMs: number;
}

/** O mais provável primeiro: mais perto da pasta do jogo, número mais alto, mais recente. */
export function ordenarDesinstaladores(lista: CandidatoADesinstalador[]): CandidatoADesinstalador[] {
  return [...lista].sort(
    (a, b) =>
      a.nivel - b.nivel ||
      numeroDoInno(b.path) - numeroDoInno(a.path) ||
      b.mtimeMs - a.mtimeMs ||
      a.path.localeCompare(b.path),
  );
}

const PASTAS_GENERICAS =
  /^(bin|bin32|bin64|binaries|win32|win64|x64|x86|game|games|release|retail|shipping|app|data)$/i;

function profundidade(pasta: string): number {
  return pasta.split(/[\\/]/).filter(Boolean).length;
}

function mesmoNome(a: string, b: string): boolean {
  return limparNomeDoJogo(a).toLowerCase() === limparNomeDoJogo(b).toLowerCase();
}

/**
 * Onde procurar o desinstalador a partir do .exe do jogo.
 *
 * - `acima`: a pasta do .exe e as genéricas acima dela ("Binaries\Win64") até
 *   a pasta do jogo; e mais uma, se tiver o mesmo nome ("Stray\Stray", comum
 *   no Unreal). Nunca a raiz do disco nem pastas como "D:\Jogos".
 * - `raiz`: a pasta do jogo, onde também se olham as subpastas (um nível).
 */
export function pastasParaProcurar(exePath: string): { acima: string[]; raiz: string } {
  let atual = win.dirname(win.resolve(exePath));
  const acima: string[] = [];
  const podeEntrar = (p: string) => profundidade(p) >= 2;
  if (!podeEntrar(atual)) return { acima: [], raiz: atual };
  acima.push(atual);
  while (PASTAS_GENERICAS.test(win.basename(atual))) {
    const pai = win.dirname(atual);
    if (pai === atual || !podeEntrar(pai)) break;
    atual = pai;
    acima.push(atual);
  }
  const raiz = atual;
  const pai = win.dirname(raiz);
  if (pai !== raiz && profundidade(pai) >= 3 && mesmoNome(win.basename(pai), win.basename(raiz))) {
    acima.push(pai);
  }
  return { acima, raiz };
}

/**
 * Pasta que o desinstalador cuida: a dele, se o jogo estiver dentro dela;
 * senão a pasta do jogo achada a partir do .exe.
 */
export function pastaDoJogo(exePath: string, desinstalador: string | null): string {
  const dirExe = win.dirname(win.resolve(exePath)).toLowerCase() + "\\";
  if (desinstalador) {
    const dirDes = win.dirname(win.resolve(desinstalador));
    if (dirExe.startsWith(dirDes.toLowerCase() + "\\") && profundidade(dirDes) >= 2) return dirDes;
  }
  return pastasParaProcurar(exePath).raiz;
}

/**
 * O desinstalador ainda está trabalhando? O Inno copia a si mesmo para a pasta
 * temporária como "_iu14D2N.tmp" e o .exe original sai na hora; o NSIS faz o
 * mesmo como "Au_.exe" ou "Un_A.exe". Olha os nomes dos processos (o nome
 * aparece mesmo para processos de administrador, o caminho não).
 */
export function desinstaladorRodando(nomesDosProcessos: string[], desinstalador: string): boolean {
  const proprio = win.basename(desinstalador).toLowerCase();
  return nomesDosProcessos.some((bruto) => {
    const n = bruto.trim().toLowerCase();
    return n === proprio || /^_iu[\w-]*\.tmp$/.test(n) || /^au_\.exe$/.test(n) || /^un_[a-z]\.exe$/.test(n);
  });
}
