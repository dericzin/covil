import { safeStorage } from "electron";
import fs from "node:fs";
import path from "node:path";
import { dataDir } from "./store.ts";

// Configurações em %APPDATA%\Covil\config.json. A chave da SteamGridDB é do
// usuário e fica só no PC dele: cifrada pelo Windows (safeStorage/DPAPI) quando
// dá, e nunca volta para a janela.

interface Config {
  steamGridDbKey?: { cifrada: boolean; valor: string };
  /** Buscar a capa sozinho ao adicionar um jogo. Ausente: ligado. */
  capaAoAdicionar?: boolean;
  /** Pôr jogos novos no Covil sozinho (vigia). Ausente: ligado. */
  vigia?: boolean;
  /** Perceber jogo da biblioteca aberto por fora do Covil. Ausente: ligado. */
  detectar?: boolean;
  /** LoL: contar só a partida, não o tempo no cliente. Ausente: ligado. */
  soPartida?: boolean;
  /** Minimizar para a bandeja (setinha) em vez da barra de tarefas. Ausente: desligado. */
  bandeja?: boolean;
  /** Pastas de jogos vigiadas. Ausente: ainda não escolhidas (usa as sugeridas). */
  pastasVigiadas?: string[];
}

let config: Config | null = null;

function arquivo(): string {
  return path.join(dataDir(), "config.json");
}

function ler(): Config {
  if (!config) {
    try {
      config = JSON.parse(fs.readFileSync(arquivo(), "utf8")) as Config;
    } catch {
      config = {};
    }
  }
  return config;
}

function salvar(c: Config): void {
  config = c;
  fs.mkdirSync(dataDir(), { recursive: true });
  fs.writeFileSync(arquivo(), JSON.stringify(c, null, 2), "utf8");
}

export function chaveSteamGridDb(): string | null {
  const k = ler().steamGridDbKey;
  if (!k?.valor) return null;
  if (!k.cifrada) return k.valor;
  try {
    return safeStorage.decryptString(Buffer.from(k.valor, "base64"));
  } catch {
    return null;
  }
}

export function gravarChaveSteamGridDb(chave: string | null): void {
  const c = { ...ler() };
  if (!chave) delete c.steamGridDbKey;
  else if (safeStorage.isEncryptionAvailable()) {
    c.steamGridDbKey = { cifrada: true, valor: safeStorage.encryptString(chave).toString("base64") };
  } else {
    c.steamGridDbKey = { cifrada: false, valor: chave };
  }
  salvar(c);
}

export function capaAoAdicionar(): boolean {
  return ler().capaAoAdicionar !== false;
}

export function gravarCapaAoAdicionar(ligado: boolean): void {
  salvar({ ...ler(), capaAoAdicionar: ligado });
}

export function vigiaLigada(): boolean {
  return ler().vigia !== false;
}

export function gravarVigiaLigada(ligado: boolean): void {
  salvar({ ...ler(), vigia: ligado });
}

/** null: o usuário nunca escolheu (primeira vez usa as pastas sugeridas). */
export function pastasVigiadas(): string[] | null {
  const p = ler().pastasVigiadas;
  return Array.isArray(p) ? p.filter((x) => typeof x === "string" && !!x) : null;
}

export function gravarPastasVigiadas(pastas: string[]): void {
  salvar({ ...ler(), pastasVigiadas: pastas });
}

export function detectarLigado(): boolean {
  return ler().detectar !== false;
}

export function gravarDetectarLigado(ligado: boolean): void {
  salvar({ ...ler(), detectar: ligado });
}

/** Minimizar para a bandeja do Windows (a setinha ao lado do relógio). */
export function bandejaLigada(): boolean {
  return ler().bandeja === true;
}

export function gravarBandejaLigada(ligado: boolean): void {
  salvar({ ...ler(), bandeja: ligado });
}

/** LoL: contar só a partida (não o cliente, a fila e a seleção de campeão). */
export function soPartidaLigado(): boolean {
  return ler().soPartida !== false;
}

export function gravarSoPartidaLigado(ligado: boolean): void {
  salvar({ ...ler(), soPartida: ligado });
}
