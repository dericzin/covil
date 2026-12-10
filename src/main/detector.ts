// Detector de jogo aberto por fora do Covil (Steam, atalho, launcher da loja).
// De tempos em tempos lista os processos (pela lista contínua, sem abrir um
// PowerShell a cada vez) e avisa quando um jogo da biblioteca aparece em duas
// listas seguidas. Quem acompanha a sessão dali em diante é o launcher.ts.
//
// Só usa node (sem Electron), para dar para testar. Regras em
// src/shared/detectar-rules.ts.

import type { Processo } from "../shared/acompanhar-rules.ts";
import {
  DETECTAR_MS,
  DETECTAR_OCUPADO_MS,
  confirmar,
  jogosAbertos,
  type Achado,
  type Alvo,
} from "../shared/detectar-rules.ts";

/** Espera antes da primeira lista (deixa o Covil abrir em paz). */
const PRIMEIRA_MS = 8000;

export interface OpcoesDoDetector {
  /** Jogos da biblioteca e suas pastas. */
  alvos: () => Alvo[];
  /** Jogos que já estão sendo acompanhados (abertos pelo Covil ou já percebidos). */
  ocupados: () => string[];
  listar: () => Promise<Processo[]>;
  /** Um jogo apareceu aberto por fora. */
  aoAchar: (id: string, achado: Achado) => void;
  // Trocáveis nos testes.
  esperar?: (ms: number) => Promise<unknown>;
}

export interface Detector {
  parar(): void;
}

export function iniciarDetector(o: OpcoesDoDetector): Detector {
  let ativo = true;
  let acordar: (() => void) | null = null;
  const esperar =
    o.esperar ??
    ((ms: number) =>
      new Promise<void>((r) => {
        const t = setTimeout(r, ms);
        acordar = () => {
          clearTimeout(t);
          r();
        };
      }));

  void (async () => {
    let vistos = new Set<string>();
    await esperar(PRIMEIRA_MS);
    while (ativo) {
      const alvos = o.alvos();
      if (alvos.length) {
        const processos = await o.listar();
        if (!ativo) break;
        // Ocupados lidos depois da lista: o usuário pode ter clicado em "Jogar" no meio.
        const r = confirmar(vistos, jogosAbertos(processos, alvos, o.ocupados()));
        vistos = r.vistos;
        for (const [id, achado] of r.confirmados) o.aoAchar(id, achado);
      }
      if (!ativo) break;
      // Algo acabou de aparecer: confere logo para confirmar.
      const espera = vistos.size ? DETECTAR_MS / 2 : o.ocupados().length ? DETECTAR_OCUPADO_MS : DETECTAR_MS;
      await esperar(espera);
    }
  })();

  return {
    parar() {
      ativo = false;
      acordar?.();
    },
  };
}
