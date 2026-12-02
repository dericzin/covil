import fs from "node:fs/promises";
import path from "node:path";
import type { ScanCandidate, ScanResult } from "../shared/types.ts";
import {
  exeIgnorado,
  limparNomeDoJogo,
  ordenarExes,
  pastaIgnorada,
  type ExeInfo,
} from "../shared/scan-rules.ts";

const PROFUNDIDADE_MAXIMA = 4;
const MAX_ENTRADAS_POR_JOGO = 5000;
const MAX_EXES_POR_JOGO = 8;

async function lerPasta(dir: string) {
  try {
    return await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return []; // sem permissão, link quebrado etc.
  }
}

/** Procura executáveis dentro da pasta de um jogo. */
async function exesDoJogo(pastaDoJogo: string): Promise<ExeInfo[]> {
  const achados: ExeInfo[] = [];
  let visitados = 0;
  const fila: { dir: string; nivel: number }[] = [{ dir: pastaDoJogo, nivel: 0 }];
  while (fila.length && visitados < MAX_ENTRADAS_POR_JOGO) {
    const { dir, nivel } = fila.shift()!;
    for (const ent of await lerPasta(dir)) {
      visitados++;
      const completo = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (nivel < PROFUNDIDADE_MAXIMA && !pastaIgnorada(ent.name)) {
          fila.push({ dir: completo, nivel: nivel + 1 });
        }
      } else if (ent.isFile() && /\.exe$/i.test(ent.name) && !exeIgnorado(ent.name)) {
        let sizeBytes = 0;
        try {
          sizeBytes = (await fs.stat(completo)).size;
        } catch {
          continue;
        }
        achados.push({ relPath: path.relative(pastaDoJogo, completo), sizeBytes });
      }
    }
  }
  return achados;
}

async function candidato(pastaDoJogo: string): Promise<ScanCandidate | null> {
  const nomePasta = path.basename(pastaDoJogo);
  const exes = await exesDoJogo(pastaDoJogo);
  if (!exes.length) return null;
  return {
    folder: pastaDoJogo,
    suggestedName: limparNomeDoJogo(nomePasta),
    exes: ordenarExes(exes, nomePasta)
      .slice(0, MAX_EXES_POR_JOGO)
      .map((e) => path.join(pastaDoJogo, e.relPath)),
  };
}

/**
 * Cada subpasta de primeiro nível da pasta escolhida é tratada como um jogo.
 * Se a própria pasta tiver .exe soltos, ela também vira um candidato
 * (o usuário escolheu a pasta de um jogo só).
 */
export async function escanear(raiz: string): Promise<ScanResult> {
  const entradas = await lerPasta(raiz);
  const candidatos: ScanCandidate[] = [];

  const exesSoltos = entradas.some(
    (e) => e.isFile() && /\.exe$/i.test(e.name) && !exeIgnorado(e.name),
  );
  if (exesSoltos) {
    const c = await candidato(raiz);
    if (c) return { root: raiz, candidates: [c] };
  }

  const subpastas = entradas.filter((e) => e.isDirectory() && !pastaIgnorada(e.name));
  // Em paralelo, com limite simples para não travar o disco.
  const LOTE = 6;
  for (let i = 0; i < subpastas.length; i += LOTE) {
    const lote = await Promise.all(
      subpastas.slice(i, i + LOTE).map((e) => candidato(path.join(raiz, e.name))),
    );
    for (const c of lote) if (c) candidatos.push(c);
  }
  candidatos.sort((a, b) => a.suggestedName.localeCompare(b.suggestedName, "pt-BR"));
  return { root: raiz, candidates: candidatos };
}
