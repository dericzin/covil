import { app } from "electron";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Game, GamePatch, NewGame } from "../shared/types.ts";
import { acharDesinstalador } from "./uninstall-finder.ts";
import { detectarLauncher } from "./launcher-detect.ts";

// Biblioteca em JSON na pasta de dados do app
// (%APPDATA%\Covil\library.json). Capas em %APPDATA%\Covil\covers.
// Quem vinha do nome antigo (%APPDATA%\Biblioteca) é migrado em migracao.ts.

interface Arquivo {
  version: 1;
  games: Game[];
}

let games: Game[] = [];
let carregado = false;

export function dataDir(): string {
  return app.getPath("userData");
}

export function coversDir(): string {
  const dir = path.join(dataDir(), "covers");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function arquivoDaBiblioteca(): string {
  return path.join(dataDir(), "library.json");
}

function carregar(): void {
  if (carregado) return;
  carregado = true;
  try {
    const bruto = fs.readFileSync(arquivoDaBiblioteca(), "utf8");
    const dados = JSON.parse(bruto) as Arquivo;
    games = Array.isArray(dados.games) ? dados.games : [];
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    if (err.code !== "ENOENT") {
      // Arquivo corrompido: guarda uma cópia para não perder os dados.
      try {
        fs.copyFileSync(arquivoDaBiblioteca(), `${arquivoDaBiblioteca()}.corrompido-${Date.now()}`);
      } catch {
        /* nada a salvar */
      }
    }
    games = [];
  }
}

function salvar(): void {
  fs.mkdirSync(dataDir(), { recursive: true });
  const destino = arquivoDaBiblioteca();
  const tmp = `${destino}.tmp`;
  const dados: Arquivo = { version: 1, games };
  fs.writeFileSync(tmp, JSON.stringify(dados, null, 2), "utf8");
  fs.renameSync(tmp, destino);
}

export function listar(): Game[] {
  carregar();
  return games.map((g) => ({ ...g }));
}

export function obter(id: string): Game {
  carregar();
  const g = games.find((x) => x.id === id);
  if (!g) throw new Error("Jogo não encontrado.");
  return g;
}

export function adicionar(novos: NewGame[]): Game[] {
  carregar();
  const existentes = new Set(games.map((g) => g.exePath.toLowerCase()));
  const criados: Game[] = [];
  for (const n of novos) {
    if (existentes.has(n.exePath.toLowerCase())) continue;
    existentes.add(n.exePath.toLowerCase());
    const g: Game = {
      id: randomUUID(),
      name: n.name.trim() || path.basename(n.exePath, ".exe"),
      exePath: n.exePath,
      workingDir: n.workingDir?.trim() || path.dirname(n.exePath),
      args: n.args ?? "",
      runAsAdmin: n.runAsAdmin ?? false,
      favorite: false,
      cover: null,
      icon: null,
      addedAt: new Date().toISOString(),
      lastPlayedAt: null,
      playSeconds: 0,
      uninstallerPath: acharDesinstalador(n.exePath),
      launchVia: detectarLauncher(n.exePath, n.args ?? ""),
    };
    games.push(g);
    criados.push(g);
  }
  salvar();
  return criados;
}

export function atualizar(id: string, patch: GamePatch | Partial<Game>): Game {
  const g = obter(id);
  Object.assign(g, patch);
  if (!g.workingDir.trim()) g.workingDir = path.dirname(g.exePath);
  salvar();
  return { ...g };
}

export function remover(id: string): void {
  carregar();
  const g = games.find((x) => x.id === id);
  games = games.filter((x) => x.id !== id);
  salvar();
  if (g) {
    for (const f of [g.cover, g.icon]) {
      if (f) fs.rm(path.join(coversDir(), f), { force: true }, () => {});
    }
  }
}

/** Soma tempo de jogo e marca a última vez jogado. */
export function registrarSessao(id: string, inicio: Date, fim: Date): void {
  carregar();
  const g = games.find((x) => x.id === id);
  if (!g) return;
  const segundos = Math.max(0, Math.round((fim.getTime() - inicio.getTime()) / 1000));
  g.playSeconds += segundos;
  g.lastPlayedAt = fim.toISOString();
  salvar();
}

export function marcarInicio(id: string, inicio: Date): void {
  carregar();
  const g = games.find((x) => x.id === id);
  if (!g) return;
  g.lastPlayedAt = inicio.toISOString();
  salvar();
}

// ---------- Recusados na varredura do computador ----------
// Pastas que o usuário disse que não são jogos: não são sugeridas de novo.
// Ficam em %APPDATA%\Covil\recusados.json.

let recusados: string[] | null = null;

function arquivoDeRecusados(): string {
  return path.join(dataDir(), "recusados.json");
}

export function listarRecusados(): string[] {
  if (!recusados) {
    try {
      const dados = JSON.parse(fs.readFileSync(arquivoDeRecusados(), "utf8")) as { folders?: unknown };
      recusados = Array.isArray(dados.folders) ? dados.folders.filter((f) => typeof f === "string") : [];
    } catch {
      recusados = [];
    }
  }
  return [...recusados];
}

function salvarRecusados(lista: string[]): void {
  recusados = lista;
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.writeFileSync(arquivoDeRecusados(), JSON.stringify({ folders: lista }, null, 2), "utf8");
}

export function recusar(pastas: string[]): void {
  const atuais = listarRecusados();
  const vistos = new Set(atuais.map((p) => p.toLowerCase()));
  for (const p of pastas) {
    if (typeof p === "string" && p && !vistos.has(p.toLowerCase())) {
      vistos.add(p.toLowerCase());
      atuais.push(p);
    }
  }
  salvarRecusados(atuais);
}

export function esquecerRecusados(): void {
  salvarRecusados([]);
}
