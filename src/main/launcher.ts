import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Game } from "../shared/types.ts";
import { separarArgumentos } from "../shared/scan-rules.ts";

// Abre o jogo e acompanha enquanto ele roda.
//
// Muitos jogos abrem por um .exe que só chama outro e fecha (launcher,
// bootstrap do Unreal). Por isso, quando o processo aberto termina, o
// acompanhamento continua enquanto houver algum processo rodando a partir da
// pasta do jogo. Processos como administrador não mostram o caminho para um
// app comum; nesse caso vale o processo aberto pelo PowerShell (-Wait).

const INTERVALO_MS = 5000;
const TOLERANCIA_INICIO_MS = 4000;

interface Sessao {
  inicio: Date;
}

const sessoes = new Map<string, Sessao>();

export type FimDeSessao = (id: string, inicio: Date, fim: Date, contar: boolean) => void;

export function rodando(): string[] {
  return [...sessoes.keys()];
}

/** Fecha todas as sessões abertas (o launcher vai sair) e devolve o início de cada uma. */
export function encerrarAcompanhamento(): { id: string; inicio: Date }[] {
  const abertas = [...sessoes].map(([id, s]) => ({ id, inicio: s.inicio }));
  sessoes.clear();
  return abertas;
}

function esperar(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/** Caminhos de todos os processos visíveis para o usuário atual. */
function caminhosDosProcessos(): Promise<string[]> {
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Get-CimInstance Win32_Process | ForEach-Object { $_.ExecutablePath } | Where-Object { $_ }",
      ],
      { windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve([]);
        resolve(stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
      },
    );
  });
}

/** Pasta vigiada: a do .exe, se não for rasa demais (ex.: "D:\"). */
function pastaVigiada(game: Game): string | null {
  const dir = path.resolve(path.dirname(game.exePath));
  const partes = dir.split(path.sep).filter(Boolean);
  if (partes.length < 2) return null;
  return dir.toLowerCase() + path.sep;
}

async function algoDaPastaRodando(pasta: string): Promise<boolean> {
  const caminhos = await caminhosDosProcessos();
  return caminhos.some((c) => c.toLowerCase().startsWith(pasta));
}

/** Tem algum processo aberto de dentro desta pasta (ou o jogo está sendo acompanhado)? */
export async function jogoAberto(game: Game, pastaDoJogo: string): Promise<boolean> {
  if (sessoes.has(game.id)) return true;
  const pastas = [pastaVigiada(game), pastaDoJogo.toLowerCase().replace(/[\\/]+$/, "") + path.sep].filter(
    (p): p is string => !!p,
  );
  const caminhos = await caminhosDosProcessos();
  return caminhos.some((c) => pastas.some((p) => c.toLowerCase().startsWith(p)));
}

/** Nomes de todos os processos (aparecem até os de administrador, que escondem o caminho). */
export function nomesDosProcessos(): Promise<string[]> {
  return new Promise((resolve) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { $_.Name }"],
      { windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve([]);
        resolve(stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean));
      },
    );
  });
}

function aspasPS(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

/** Inicia o processo e devolve uma promessa com o código de saída. */
function iniciarProcesso(game: Game): Promise<{ saida: Promise<number | null> }> {
  return new Promise((resolve, reject) => {
    const cwd = game.workingDir || path.dirname(game.exePath);
    let child;
    if (game.runAsAdmin) {
      const partes = [
        "Start-Process",
        `-FilePath ${aspasPS(game.exePath)}`,
        `-WorkingDirectory ${aspasPS(cwd)}`,
        "-Verb RunAs",
        "-Wait",
      ];
      if (game.args.trim()) partes.push(`-ArgumentList ${aspasPS(game.args.trim())}`);
      child = spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", partes.join(" ")],
        { cwd, windowsHide: true, stdio: "ignore" },
      );
    } else {
      child = spawn(game.exePath, separarArgumentos(game.args), {
        cwd,
        detached: true,
        stdio: "ignore",
        windowsHide: false,
      });
    }
    const saida = new Promise<number | null>((res) => child.once("exit", (code) => res(code)));
    child.once("error", (err: NodeJS.ErrnoException) => reject(err));
    child.once("spawn", () => {
      child.unref();
      resolve({ saida });
    });
  });
}

function mensagemDeErro(err: NodeJS.ErrnoException, game: Game): string {
  if (err.code === "ENOENT") return "Não achei o executável. Confere o caminho em Editar.";
  if (err.code === "EACCES" || err.errno === -4048 || /740|elevation/i.test(err.message)) {
    return game.runAsAdmin
      ? "O Windows não deixou abrir o jogo."
      : "Esse jogo pede administrador. Liga a opção em Editar.";
  }
  return `Não deu pra abrir o jogo (${err.code ?? err.message}).`;
}

export async function jogar(
  game: Game,
  aoMudar: () => void,
  aoTerminar: FimDeSessao,
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (sessoes.has(game.id)) return { ok: false, error: "Esse jogo já tá aberto." };
  if (!fs.existsSync(game.exePath)) {
    return { ok: false, error: "Não achei o executável. Confere o caminho em Editar." };
  }
  const cwd = game.workingDir || path.dirname(game.exePath);
  if (!fs.existsSync(cwd)) {
    return { ok: false, error: "A pasta de trabalho sumiu. Confere em Editar." };
  }

  let saida: Promise<number | null>;
  try {
    ({ saida } = await iniciarProcesso(game));
  } catch (e) {
    return { ok: false, error: mensagemDeErro(e as NodeJS.ErrnoException, game) };
  }

  const inicio = new Date();
  sessoes.set(game.id, { inicio });
  aoMudar();

  void (async () => {
    const codigo = await saida;
    let fim = new Date();
    // UAC cancelado: PowerShell sai com erro logo de cara. Não conta sessão.
    const cancelado = game.runAsAdmin && codigo !== 0 && fim.getTime() - inicio.getTime() < 60000;

    const pasta = cancelado ? null : pastaVigiada(game);
    if (pasta) {
      await esperar(TOLERANCIA_INICIO_MS);
      while (await algoDaPastaRodando(pasta)) {
        fim = new Date();
        await esperar(INTERVALO_MS);
      }
    }
    if (!sessoes.has(game.id)) return; // já contado ao fechar o launcher
    sessoes.delete(game.id);
    aoTerminar(game.id, inicio, fim, !cancelado);
    aoMudar();
  })();

  return { ok: true };
}
