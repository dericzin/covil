// Varredura do computador inteiro. Só usa node:fs (sem Electron), para rodar
// num worker_thread (full-scan-worker.ts) e nos testes.

import fs from "node:fs/promises";
import type { Dirent } from "node:fs";
import path from "node:path";
import type { FullScanCandidate, FullScanEvent } from "../shared/types.ts";
import { exeIgnorado, pastaIgnorada, type ExeInfo } from "../shared/scan-rules.ts";
import {
  NOTA_MINIMA,
  avaliarPasta,
  pastaConteiner,
  pularPasta,
  raizDoJogo,
} from "../shared/full-scan-rules.ts";

const PROFUNDIDADE_MAXIMA = 16;
const PARALELO = 6;
const INTERVALO_PROGRESSO_MS = 120;

// Dentro da pasta de um jogo
const PROFUNDIDADE_JOGO = 4;
const MAX_ENTRADAS_JOGO = 4000;
const MAX_STATS_JOGO = 1500;
const MAX_EXES = 8;

export interface OpcoesVarredura {
  /** Pastas de partida, normalmente raízes de disco ("C:\", "D:\"). */
  raizes: string[];
  /** Pastas a não sugerir (recusadas antes): não entra nelas. */
  ignorar?: string[];
}

async function lerPasta(dir: string): Promise<Dirent[] | null> {
  try {
    return await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return null; // sem permissão, sumiu, link quebrado...
  }
}

const ehExe = (e: Dirent) => e.isFile() && /\.exe$/i.test(e.name) && !exeIgnorado(e.name);

/** Lê a pasta de um jogo: exes, nomes de arquivos e pastas, tamanho. */
export async function analisarPastaDeJogo(raiz: string): Promise<FullScanCandidate> {
  const exes: ExeInfo[] = [];
  const files: string[] = [];
  const dirs: string[] = [];
  const paraMedir: string[] = [];
  const exeIdx = new Map<string, number>();
  let vistos = 0;
  const fila: { dir: string; nivel: number }[] = [{ dir: raiz, nivel: 0 }];
  while (fila.length && vistos < MAX_ENTRADAS_JOGO) {
    const { dir, nivel } = fila.shift()!;
    for (const ent of (await lerPasta(dir)) ?? []) {
      vistos++;
      const completo = path.join(dir, ent.name);
      if (ent.isSymbolicLink()) continue;
      if (ent.isDirectory()) {
        dirs.push(ent.name);
        if (nivel < PROFUNDIDADE_JOGO && !pastaIgnorada(ent.name)) fila.push({ dir: completo, nivel: nivel + 1 });
      } else if (ent.isFile()) {
        files.push(ent.name);
        if (paraMedir.length < MAX_STATS_JOGO) paraMedir.push(completo);
        if (ehExe(ent)) {
          exeIdx.set(completo, exes.length);
          exes.push({ relPath: path.relative(raiz, completo), sizeBytes: 0 });
        }
      }
    }
  }

  // Tamanhos (em lotes, para não abrir milhares de handles de uma vez).
  let sizeBytes = 0;
  for (let i = 0; i < paraMedir.length; i += 64) {
    const lote = paraMedir.slice(i, i + 64);
    const stats = await Promise.all(lote.map((f) => fs.stat(f).catch(() => null)));
    stats.forEach((s, j) => {
      if (!s) return;
      sizeBytes += s.size;
      const k = exeIdx.get(lote[j]!);
      if (k !== undefined) exes[k]!.sizeBytes = s.size;
    });
  }

  const av = avaliarPasta({ folder: raiz, exes, files, dirs, sizeBytes });
  return {
    folder: raiz,
    suggestedName: av.suggestedName,
    exes: av.exes.slice(0, MAX_EXES).map((e) => path.join(raiz, e.relPath)),
    score: av.score,
    reasons: av.reasons,
    sizeBytes,
  };
}

/**
 * Percorre as raízes e emite candidatos conforme acha. Não segue links nem
 * junctions (evita loops), pula pastas de sistema e sem permissão.
 * Uma pasta de jogo é analisada uma vez e não é mais percorrida.
 */
export async function varrer(
  opcoes: OpcoesVarredura,
  emitir: (ev: FullScanEvent) => void,
  cancelado: () => boolean = () => false,
): Promise<void> {
  const inicio = Date.now();
  const reivindicadas = new Set<string>((opcoes.ignorar ?? []).map((p) => p.toLowerCase()));
  let pastas = 0;
  let achados = 0;
  let ultimoProgresso = 0;

  const dentroDeReivindicada = (dir: string) => {
    for (let d = dir; ; ) {
      if (reivindicadas.has(d.toLowerCase())) return true;
      const pai = path.dirname(d);
      if (pai === d) return false;
      d = pai;
    }
  };

  const progresso = (dir: string, forcar = false) => {
    const agora = Date.now();
    if (!forcar && agora - ultimoProgresso < INTERVALO_PROGRESSO_MS) return;
    ultimoProgresso = agora;
    emitir({ type: "progress", dir, dirs: pastas, found: achados });
  };

  /** Unreal: "Jogo\Jogo\Binaries\Win64" com "Jogo\Engine" ao lado. */
  async function subirSeUnreal(raiz: string): Promise<string> {
    const pai = path.dirname(raiz);
    if (pai === raiz || pastaConteiner(path.basename(pai)) || path.dirname(pai) === pai) return raiz;
    const irmaos = await lerPasta(pai);
    return irmaos?.some((e) => e.isDirectory() && /^engine$/i.test(e.name)) ? pai : raiz;
  }

  const pilha: { dir: string; nivel: number; raiz: string }[] = opcoes.raizes.map((r) => ({ dir: r, nivel: 0, raiz: r }));

  async function visitar(dir: string, nivel: number, raizDaVarredura: string): Promise<void> {
    if (dentroDeReivindicada(dir)) return;
    const entradas = await lerPasta(dir);
    if (!entradas) return;
    pastas++;
    progresso(dir);

    const nome = path.basename(dir);
    if (nivel > 0 && !pastaConteiner(nome) && entradas.some(ehExe)) {
      let raiz = await subirSeUnreal(raizDoJogo(dir));
      // Nunca acima da raiz varrida nem nela.
      if (raiz.length <= raizDaVarredura.length) raiz = dir;
      if (dentroDeReivindicada(raiz)) return;
      reivindicadas.add(raiz.toLowerCase());
      const c = await analisarPastaDeJogo(raiz);
      if (c.exes.length && c.score >= NOTA_MINIMA) {
        achados++;
        emitir({ type: "candidate", candidate: c });
        progresso(dir, true);
      }
      return;
    }

    if (nivel >= PROFUNDIDADE_MAXIMA) return;
    for (const ent of entradas) {
      if (!ent.isDirectory() || ent.isSymbolicLink()) continue;
      const filho = path.join(dir, ent.name);
      // Regras de sistema valem a partir da raiz varrida (normalmente o disco).
      if (pastaIgnorada(ent.name) || pularPasta("\\" + path.relative(raizDaVarredura, filho))) continue;
      pilha.push({ dir: filho, nivel: nivel + 1, raiz: raizDaVarredura });
    }
  }

  // Alguns "trabalhadores" tirando da mesma pilha (busca em profundidade).
  let ativos = 0;
  let erro: string | undefined;
  await new Promise<void>((resolve) => {
    const proximo = () => {
      if (cancelado()) pilha.length = 0;
      while (ativos < PARALELO && pilha.length) {
        const { dir, nivel, raiz } = pilha.pop()!;
        ativos++;
        visitar(dir, nivel, raiz)
          .catch((e: unknown) => {
            erro ??= String(e);
          })
          .finally(() => {
            ativos--;
            proximo();
          });
      }
      if (!ativos && !pilha.length) resolve();
    };
    proximo();
  });

  emitir({
    type: "done",
    canceled: cancelado(),
    dirs: pastas,
    found: achados,
    ms: Date.now() - inicio,
    ...(erro ? { error: erro } : {}),
  });
}
