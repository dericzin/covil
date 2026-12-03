// Roda o desinstalador que veio com o jogo e acompanha até o fim.
//
// O Inno Setup copia o unins000.exe para a pasta temporária ("_iu*.tmp"),
// abre a cópia e o processo original sai na hora; o NSIS faz parecido
// ("Au_.exe"). Por isso o fim do processo aberto não diz nada: depois dele, o
// Covil olha se a cópia ainda está rodando e se o .exe do jogo ainda existe.

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { desinstaladorRodando } from "../shared/uninstall-rules.ts";
import { aspasPS } from "../shared/powershell.ts";
import { jogoSumiu } from "../shared/store-uninstall-rules.ts";

const INTERVALO_MS = 1500;
/** Quantas olhadas seguidas sem desinstalador rodando até concluir que ele fechou. */
const OLHADAS_SEM_PROCESSO = 4;
/** Depois que o .exe sumiu, espera a pasta ser apagada por no máximo isso. */
const ESPERA_DA_PASTA_MS = 20000;
/** Ninguém deixa o desinstalador aberto por tanto tempo: desiste de acompanhar. */
const LIMITE_MS = 3 * 60 * 60 * 1000;

export type FimDaDesinstalacao =
  | { status: "removido"; sobrouPasta: boolean }
  | { status: "continua"; cancelouAdmin: boolean };

export interface Acompanhamento {
  exePath: string;
  pasta: string;
  desinstalador: string;
  /** Resolve quando o processo aberto sai. `cancelouAdmin`: o usuário disse não no UAC. */
  saida: Promise<{ cancelouAdmin: boolean }>;
  nomesDosProcessos: () => Promise<string[]>;
  existe?: (p: string) => boolean;
  esperar?: (ms: number) => Promise<void>;
  agora?: () => number;
}

const esperarDeVerdade = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** A loja não demora tanto: se o jogo não saiu nesse tempo, o usuário cancelou. */
const LIMITE_DA_LOJA_MS = 30 * 60 * 1000;

export interface AcompanhamentoDaLoja {
  exePath: string;
  pasta: string;
  /** Some quando a loja desinstala (appmanifest da Steam), ou null. */
  marcador: string | null;
  /** O usuário disse que cancelou na loja. */
  parar: () => boolean;
  existe?: (p: string) => boolean;
  esperar?: (ms: number) => Promise<void>;
  agora?: () => number;
}

/**
 * Jogo de loja: não há processo para seguir (a Steam já está aberta e mostra a
 * confirmação dela). O jogo saiu quando o .exe ou o appmanifest some; até lá,
 * espera, até o usuário dizer que cancelou ou passar o limite.
 */
export async function acompanharLoja(a: AcompanhamentoDaLoja): Promise<FimDaDesinstalacao> {
  const existe = a.existe ?? fs.existsSync;
  const esperar = a.esperar ?? esperarDeVerdade;
  const agora = a.agora ?? Date.now;
  const inicio = agora();
  while (agora() - inicio < LIMITE_DA_LOJA_MS) {
    if (jogoSumiu(a.exePath, a.marcador, existe)) {
      // A loja apaga a pasta logo depois do manifesto: dá um tempo.
      const fim = agora() + ESPERA_DA_PASTA_MS;
      while (existe(a.pasta) && agora() < fim) await esperar(INTERVALO_MS);
      return { status: "removido", sobrouPasta: existe(a.pasta) };
    }
    if (a.parar()) break;
    await esperar(INTERVALO_MS);
  }
  return { status: "continua", cancelouAdmin: false };
}

/** Espera o desinstalador terminar e diz se o jogo sumiu. Testada com processos falsos. */
export async function acompanharDesinstalacao(a: Acompanhamento): Promise<FimDaDesinstalacao> {
  const existe = a.existe ?? fs.existsSync;
  const esperar = a.esperar ?? esperarDeVerdade;
  const agora = a.agora ?? Date.now;
  const { cancelouAdmin } = await a.saida;
  const inicio = agora();

  let semProcesso = 0;
  while (agora() - inicio < LIMITE_MS) {
    const rodando = desinstaladorRodando(await a.nomesDosProcessos(), a.desinstalador);
    if (!existe(a.exePath)) {
      // O jogo sumiu. Dá um tempo para o desinstalador terminar de apagar a pasta.
      const fimDaEspera = agora() + ESPERA_DA_PASTA_MS;
      let aindaRodando = rodando;
      while (existe(a.pasta) && aindaRodando && agora() < fimDaEspera) {
        await esperar(INTERVALO_MS);
        aindaRodando = desinstaladorRodando(await a.nomesDosProcessos(), a.desinstalador);
      }
      return { status: "removido", sobrouPasta: existe(a.pasta) };
    }
    if (rodando) semProcesso = 0;
    else if (++semProcesso >= OLHADAS_SEM_PROCESSO) break;
    await esperar(INTERVALO_MS);
  }
  return { status: "continua", cancelouAdmin };
}


/**
 * Abre o desinstalador pelo Start-Process (ShellExecute): se o .exe pede
 * administrador, o Windows mostra o UAC sozinho. Pasta de trabalho = a do
 * desinstalador. Rejeita se nem deu para abrir.
 */
export function abrirDesinstalador(
  desinstalador: string,
  args: string[],
  aguardar = true,
): Promise<{ cancelouAdmin: boolean }> {
  const cwd = path.dirname(desinstalador);
  const partes = [
    "$ErrorActionPreference = 'Stop';",
    "Start-Process",
    `-FilePath ${aspasPS(desinstalador)}`,
    `-WorkingDirectory ${aspasPS(cwd)}`,
  ];
  if (aguardar) partes.push("-Wait");
  if (args.length) partes.push(`-ArgumentList ${args.map(aspasPS).join(",")}`);
  return new Promise((resolve, reject) => {
    let erro = "";
    // O PowerShell fica esperando fora da pasta do jogo: processo com a pasta
    // de trabalho lá dentro impede o desinstalador de apagá-la.
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", partes.join(" ")], {
      cwd: os.tmpdir(),
      windowsHide: true,
      stdio: ["ignore", "ignore", "pipe"],
    });
    child.stderr?.on("data", (d: Buffer) => (erro += d.toString()));
    child.once("error", reject);
    child.once("exit", (codigo) => {
      if (codigo === 0) return resolve({ cancelouAdmin: false });
      // UAC recusado: "The operation was canceled by the user" / "A operação foi cancelada pelo usuário".
      if (/cancel/i.test(erro) || /1223/.test(erro)) return resolve({ cancelouAdmin: true });
      reject(new Error(erro.trim().split(/\r?\n/)[0] || `código ${codigo}`));
    });
  });
}

const emAndamento = new Set<string>();
const paradas = new Set<string>();

/** O usuário disse que cancelou na loja (ou não quer mais esperar). */
export function pedirParada(id: string): void {
  if (emAndamento.has(id)) paradas.add(id);
}

export function deveParar(id: string): boolean {
  return paradas.has(id);
}

export function desinstalando(id: string): boolean {
  return emAndamento.has(id);
}

/** Marca o jogo como "desinstalando" enquanto a promessa corre. */
export async function comTrava<T>(id: string, fn: () => Promise<T>): Promise<T> {
  emAndamento.add(id);
  paradas.delete(id);
  try {
    return await fn();
  } finally {
    emAndamento.delete(id);
    paradas.delete(id);
  }
}
