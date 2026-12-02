// Acha o desinstalador que veio com o jogo, olhando o disco. Sem Electron,
// para os testes rodarem com pastas falsas (tests/uninstall.test.mjs).

import fs from "node:fs";
import path from "node:path";
import {
  ehDesinstalador,
  ordenarDesinstaladores,
  pastasParaProcurar,
  type CandidatoADesinstalador,
} from "../shared/uninstall-rules.ts";

/** Pasta com mais itens que isso não é olhada por dentro (não é a pasta de um jogo). */
const MAX_SUBPASTAS = 200;

function entradas(pasta: string): fs.Dirent[] {
  try {
    return fs.readdirSync(pasta, { withFileTypes: true });
  } catch {
    return [];
  }
}

function desinstaladoresEm(pasta: string, nivel: number): CandidatoADesinstalador[] {
  const achados: CandidatoADesinstalador[] = [];
  for (const e of entradas(pasta)) {
    if (!e.isFile() || !ehDesinstalador(e.name)) continue;
    const p = path.join(pasta, e.name);
    let mtimeMs = 0;
    try {
      mtimeMs = fs.statSync(p).mtimeMs;
    } catch {
      continue;
    }
    achados.push({ path: p, nivel, mtimeMs });
  }
  return achados;
}

/** Todos os desinstaladores achados, o mais provável primeiro. */
export function listarDesinstaladores(exePath: string): string[] {
  const { acima, raiz } = pastasParaProcurar(exePath);
  const achados = acima.flatMap((p) => desinstaladoresEm(p, 0));
  if (acima.length) {
    const subpastas = entradas(raiz).filter((e) => e.isDirectory() && !e.isSymbolicLink());
    if (subpastas.length <= MAX_SUBPASTAS) {
      const jaVistas = new Set(acima.map((p) => p.toLowerCase()));
      for (const s of subpastas) {
        const p = path.join(raiz, s.name);
        if (!jaVistas.has(p.toLowerCase())) achados.push(...desinstaladoresEm(p, 1));
      }
    }
  }
  return ordenarDesinstaladores(achados).map((c) => c.path);
}

export function acharDesinstalador(exePath: string): string | null {
  return listarDesinstaladores(exePath)[0] ?? null;
}
