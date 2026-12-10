import { shell } from "electron";
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Game } from "../shared/types.ts";
import { separarArgumentos } from "../shared/scan-rules.ts";
import { aspasPS } from "../shared/powershell.ts";
import { abrePorEndereco, NOME_DO_LAUNCHER } from "../shared/launcher-rules.ts";
import { pidsDaPasta, type Processo } from "../shared/acompanhar-rules.ts";
import { SESSAO_MINIMA_MS } from "../shared/detectar-rules.ts";
import { acompanharPasta, listarProcessos } from "./processos.ts";

// Abre o jogo e acompanha enquanto ele roda.
//
// Muitos jogos abrem por um .exe que só chama outro e fecha (launcher,
// bootstrap do Unreal). Por isso, quando o processo aberto termina, o
// acompanhamento continua enquanto houver algum processo rodando a partir da
// pasta do jogo. Processos como administrador não mostram o caminho para um
// app comum; nesse caso vale o processo aberto pelo PowerShell (-Wait).
// Como olhar sem pesar no jogo: src/shared/acompanhar-rules.ts.
//
// Jogos de loja (LoL pelo Riot Client, Epic, Steam) abrem pelo launcher deles
// (game.launchVia) e o tempo conta só quando algum processo da pasta do jogo
// aparece: o launcher em si fica aberto sempre e não é jogar.

const TOLERANCIA_INICIO_MS = 4000;
/** Quanto esperar o launcher abrir o jogo (login, atualização) antes de desistir. */
const ESPERA_PELO_LAUNCHER_MS = 15 * 60 * 1000;

interface Sessao {
  inicio: Date;
  /** Jogo aberto de fato (pelo launcher, só depois que o processo do jogo aparece). */
  contando: boolean;
}

const sessoes = new Map<string, Sessao>();

export type FimDeSessao = (id: string, inicio: Date, fim: Date, contar: boolean) => void;

export function rodando(): string[] {
  return [...sessoes.keys()];
}

/** Fecha todas as sessões abertas (o Covil vai sair) e devolve o início das que contam. */
export function encerrarAcompanhamento(): { id: string; inicio: Date }[] {
  const abertas = [...sessoes].filter(([, s]) => s.contando).map(([id, s]) => ({ id, inicio: s.inicio }));
  sessoes.clear();
  return abertas;
}

function esperar(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Pasta vigiada: a do jogo na loja (LoL: C:\Riot Games\League of Legends, e não
 * a do Riot Client, que fica aberto sempre) ou a do .exe; nunca uma rasa demais (ex.: "D:\").
 */
export function pastaVigiada(game: Game): string | null {
  const dir = path.resolve(game.launchVia?.watchDir || path.dirname(game.exePath));
  const partes = dir.split(path.sep).filter(Boolean);
  if (partes.length < 2) return null;
  return dir.toLowerCase() + path.sep;
}

/** Tem algum processo aberto de dentro desta pasta (ou o jogo está sendo acompanhado)? */
export async function jogoAberto(game: Game, pastaDoJogo: string): Promise<boolean> {
  if (sessoes.has(game.id)) return true;
  const pastas = [pastaVigiada(game), pastaDoJogo.toLowerCase().replace(/[\\/]+$/, "") + path.sep].filter(
    (p): p is string => !!p,
  );
  const processos = await listarProcessos();
  return pastas.some((p) => pidsDaPasta(processos, p).length > 0);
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

interface Comando {
  exe: string;
  args: string;
  cwd: string;
  admin: boolean;
}

/** O que rodar: o .exe do jogo ou o launcher dele (Riot Client). */
function comandoDoJogo(game: Game): Comando {
  const via = game.launchVia;
  if (via && !abrePorEndereco(via)) {
    // O Riot Client não precisa de administrador; o jogo pede sozinho se quiser.
    return { exe: via.target, args: via.args, cwd: path.dirname(via.target), admin: false };
  }
  return {
    exe: game.exePath,
    args: game.args,
    cwd: game.workingDir || path.dirname(game.exePath),
    admin: game.runAsAdmin,
  };
}

/** Inicia o processo e devolve uma promessa com o código de saída. */
function iniciarProcesso(cmd: Comando): Promise<{ saida: Promise<number | null> }> {
  return new Promise((resolve, reject) => {
    const { cwd } = cmd;
    let child;
    if (cmd.admin) {
      const partes = [
        "Start-Process",
        `-FilePath ${aspasPS(cmd.exe)}`,
        `-WorkingDirectory ${aspasPS(cwd)}`,
        "-Verb RunAs",
        "-Wait",
      ];
      if (cmd.args.trim()) partes.push(`-ArgumentList ${aspasPS(cmd.args.trim())}`);
      child = spawn(
        "powershell.exe",
        ["-NoProfile", "-NonInteractive", "-Command", partes.join(" ")],
        { cwd, windowsHide: true, stdio: "ignore" },
      );
    } else {
      child = spawn(cmd.exe, separarArgumentos(cmd.args), {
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
  const via = game.launchVia ?? null;
  // Pasta do jogo sumiu: o launcher abriria, mas o tempo nunca contaria
  // (ficava "Rodando" à toa por 15 min esperando um processo que não vem).
  if (via?.watchDir && !fs.existsSync(via.watchDir)) {
    return {
      ok: false,
      error: `Não achei o ${via.name} em ${via.watchDir}. Ele foi desinstalado ou mudou de lugar?`,
    };
  }

  let saida: Promise<number | null> | null = null;
  if (via && abrePorEndereco(via)) {
    try {
      await shell.openExternal(via.target);
    } catch {
      return { ok: false, error: `Não deu pra chamar a ${NOME_DO_LAUNCHER[via.kind]}. Ela tá instalada?` };
    }
  } else {
    const cmd = comandoDoJogo(game);
    if (!fs.existsSync(cmd.exe)) {
      return {
        ok: false,
        error: via
          ? `Não achei o ${NOME_DO_LAUNCHER[via.kind]}. Reinstala ele ou desliga "Abrir pelo launcher" em Editar.`
          : "Não achei o executável. Confere o caminho em Editar.",
      };
    }
    if (!fs.existsSync(cmd.cwd)) {
      return { ok: false, error: "A pasta de trabalho sumiu. Confere em Editar." };
    }
    try {
      ({ saida } = await iniciarProcesso(cmd));
    } catch (e) {
      return { ok: false, error: mensagemDeErro(e as NodeJS.ErrnoException, game) };
    }
  }

  const sessao: Sessao = { inicio: new Date(), contando: !via };
  sessoes.set(game.id, sessao);
  aoMudar();

  const terminar = (inicio: Date, fim: Date, contar: boolean) => {
    if (sessoes.get(game.id) !== sessao) return; // já contado ao fechar o launcher
    sessoes.delete(game.id);
    aoTerminar(game.id, inicio, fim, contar);
    aoMudar();
  };

  if (via) {
    void acompanharPeloLauncher(game, sessao, terminar);
    return { ok: true };
  }

  void (async () => {
    const codigo = await saida!;
    const inicio = sessao.inicio;
    let fim = new Date();
    // UAC cancelado: PowerShell sai com erro logo de cara. Não conta sessão.
    const cancelado = game.runAsAdmin && codigo !== 0 && fim.getTime() - inicio.getTime() < 60000;

    const pasta = cancelado ? null : pastaVigiada(game);
    if (pasta) {
      await esperar(TOLERANCIA_INICIO_MS);
      await acompanharPasta({
        pasta,
        faltasParaFechar: 1,
        continuar: () => sessoes.get(game.id) === sessao,
        desistir: () => true, // o .exe já fechou: sem nada na pasta, acabou
        aoVer: () => (fim = new Date()),
      });
    }
    terminar(inicio, fim, !cancelado);
  })();

  return { ok: true };
}

/**
 * Jogo aberto por fora do Covil (pela Steam, por atalho...), percebido pelo
 * detector: passa a acompanhar como se tivesse sido aberto pelo "Jogar". O
 * tempo conta desde o início do processo. Devolve false se já estava acompanhando.
 */
export function adotar(
  game: Game,
  inicio: Date,
  pids: number[],
  aoMudar: () => void,
  aoTerminar: FimDeSessao,
  listar?: () => Promise<Processo[]>,
): boolean {
  const pasta = pastaVigiada(game);
  if (sessoes.has(game.id) || !pasta || !pids.length) return false;
  const sessao: Sessao = { inicio, contando: true };
  sessoes.set(game.id, sessao);
  aoMudar();
  let fim = new Date();
  void acompanharPasta({
    pasta,
    pids,
    // Duas listas sem nada: fechou (uma só pode ser a troca de processo).
    faltasParaFechar: 2,
    continuar: () => sessoes.get(game.id) === sessao,
    desistir: () => true,
    aoVer: () => (fim = new Date()),
    listar,
  }).then(() => {
    if (sessoes.get(game.id) !== sessao) return; // já contado ao fechar o Covil
    sessoes.delete(game.id);
    aoTerminar(game.id, sessao.inicio, fim, fim.getTime() - sessao.inicio.getTime() >= SESSAO_MINIMA_MS);
    aoMudar();
  });
  return true;
}

/**
 * Jogo aberto pelo launcher (Riot Client, Epic, Steam): o launcher fica aberto
 * por conta própria, então o que vale é a pasta do jogo. Espera o jogo aparecer
 * (login, atualização...) e conta só a partir daí, até ele fechar.
 */
async function acompanharPeloLauncher(
  game: Game,
  sessao: Sessao,
  terminar: (inicio: Date, fim: Date, contar: boolean) => void,
): Promise<void> {
  const pasta = pastaVigiada(game);
  const limite = Date.now() + ESPERA_PELO_LAUNCHER_MS;
  let visto: Date | null = null;
  let fim = new Date();
  if (pasta) {
    await acompanharPasta({
      pasta,
      // Duas listas sem nada: fechou (uma só pode ser a troca do cliente pela partida).
      faltasParaFechar: 2,
      continuar: () => sessoes.get(game.id) === sessao,
      desistir: () => Date.now() > limite, // nunca abriu: não conta
      aoVer: () => {
        fim = new Date();
        if (!visto) {
          visto = fim;
          sessao.inicio = visto;
          sessao.contando = true;
        }
      },
    });
  }
  terminar(visto ?? sessao.inicio, fim, !!visto);
}
