// Jogos que só abrem pelo launcher da loja (Riot, Epic, Steam).
//
// O League of Legends é o exemplo: LeagueClient.exe e "League of Legends.exe"
// não abrem sozinhos; o certo é pedir ao Riot Client
// (RiotClientServices.exe --launch-product=league_of_legends --launch-patchline=live),
// que é o que o atalho do menu Iniciar faz. Na Epic e na Steam o jeito certo é
// o endereço da loja (com.epicgames.launcher://..., steam://rungameid/...).
//
// Regras puras: recebem o que foi lido do disco (src/main/launcher-detect.ts)
// e decidem. Testadas em tests/launcher-rules.test.mjs.

import type { Game, LaunchVia } from "./types.ts";

/** Caminho comparável: barras invertidas, minúsculas, sem barra no fim. */
export function normalizarCaminho(p: string): string {
  return p.replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();
}

/** O arquivo está dentro da pasta (ou é ela)? */
export function dentroDe(arquivo: string, pasta: string): boolean {
  const a = normalizarCaminho(arquivo);
  const p = normalizarCaminho(pasta);
  return !!p && (a === p || a.startsWith(p + "\\"));
}

function nomeDoArquivo(p: string): string {
  return (p.split(/[\\/]/).pop() ?? "").toLowerCase();
}

// ---------- Riot ----------

/** Um jogo da Riot instalado (C:\ProgramData\Riot Games\Metadata\<produto>.<patchline>). */
export interface ProdutoRiot {
  /** "league_of_legends", "valorant", "teamfighttactics"... */
  product: string;
  /** "live", "pbe"... */
  patchline: string;
  /** product_install_full_path do .product_settings.yaml. */
  installDir: string;
}

export interface InstalacaoRiot {
  produtos: ProdutoRiot[];
  /** RiotClientServices.exe padrão (rc_default do RiotClientInstalls.json). */
  clientePadrao: string | null;
  /** Pasta do jogo → Riot Client dela (associated_client). */
  clientePorPasta: Record<string, string>;
}

/** "league_of_legends.live" → produto e patchline. */
export function separarProdutoRiot(pasta: string): { product: string; patchline: string } | null {
  const m = /^([a-z0-9_]+)\.([a-z0-9_]+)$/i.exec(pasta.trim());
  return m ? { product: m[1]!.toLowerCase(), patchline: m[2]!.toLowerCase() } : null;
}

/** Lê product_install_full_path de um .product_settings.yaml. */
export function pastaDoProdutoRiot(yaml: string): string | null {
  const m = /^product_install_full_path:\s*"?([^"\r\n]+?)"?\s*$/m.exec(yaml);
  return m ? m[1]!.trim() : null;
}

/** Lê o RiotClientInstalls.json (já em objeto). */
export function clientesRiot(json: unknown): Pick<InstalacaoRiot, "clientePadrao" | "clientePorPasta"> {
  const o = (json && typeof json === "object" ? json : {}) as Record<string, unknown>;
  const texto = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const porPasta: Record<string, string> = {};
  const assoc = o.associated_client;
  if (assoc && typeof assoc === "object") {
    for (const [pasta, exe] of Object.entries(assoc as Record<string, unknown>)) {
      const e = texto(exe);
      if (e) porPasta[normalizarCaminho(pasta)] = e;
    }
  }
  return { clientePadrao: texto(o.rc_default) ?? texto(o.rc_live), clientePorPasta: porPasta };
}

const NOMES_RIOT: Record<string, string> = {
  league_of_legends: "League of Legends",
  valorant: "VALORANT",
  teamfighttactics: "Teamfight Tactics",
  bacon: "Legends of Runeterra",
  lion: "2XKO",
};

/** Nome bonito do jogo da Riot ("League of Legends (PBE)"). */
export function nomeDoProdutoRiot(product: string, patchline: string): string {
  const base = NOMES_RIOT[product] ?? product.replace(/_/g, " ");
  return patchline === "live" ? base : `${base} (${patchline.toUpperCase()})`;
}

/** --launch-product=X --launch-patchline=Y nos argumentos de quem já usava o Riot Client. */
export function argumentosRiot(args: string): { product: string; patchline: string } | null {
  const prod = /--launch-product[=\s]+"?([a-z0-9_]+)/i.exec(args);
  if (!prod) return null;
  const linha = /--launch-patchline[=\s]+"?([a-z0-9_]+)/i.exec(args);
  return { product: prod[1]!.toLowerCase(), patchline: (linha?.[1] ?? "live").toLowerCase() };
}

/**
 * Jogos em que o cliente (lobby, fila, seleção de campeão) roda num processo e a
 * partida em outro: só a partida conta como jogar. Caminhos relativos à pasta
 * do jogo, em minúsculas. O VALORANT e o TFT ficam de fora: o menu e a fila
 * rodam dentro do próprio jogo.
 */
const EXES_DA_PARTIDA: Record<string, string[]> = {
  league_of_legends: ["game\\league of legends.exe"],
};

/** .exe da partida do jogo (LoL: "Game\League of Legends.exe"); null: conta a pasta toda. */
export function exesDaPartida(via: LaunchVia | null | undefined): string[] | null {
  if (via?.kind !== "riot") return null;
  const pedido = argumentosRiot(via.args);
  return (pedido && EXES_DA_PARTIDA[pedido.product]) || null;
}

function viaRiot(p: ProdutoRiot, inst: InstalacaoRiot, clienteUsado?: string): LaunchVia | null {
  const cliente = clienteUsado ?? inst.clientePorPasta[normalizarCaminho(p.installDir)] ?? inst.clientePadrao;
  if (!cliente) return null;
  return {
    kind: "riot",
    target: cliente.replace(/\//g, "\\"),
    args: `--launch-product=${p.product} --launch-patchline=${p.patchline}`,
    watchDir: p.installDir.replace(/\//g, "\\").replace(/\\+$/, ""),
    name: nomeDoProdutoRiot(p.product, p.patchline),
  };
}

/**
 * Jogo da Riot: o .exe fica dentro da pasta de um produto (LeagueClient.exe,
 * "Game\League of Legends.exe", VALORANT.exe...) ou é o próprio Riot Client
 * com --launch-product nos argumentos.
 */
export function detectarRiot(exePath: string, args: string, inst: InstalacaoRiot): LaunchVia | null {
  if (nomeDoArquivo(exePath) === "riotclientservices.exe") {
    const pedido = argumentosRiot(args);
    if (!pedido) return null; // só o Riot Client: abre como está
    const p =
      inst.produtos.find((x) => x.product === pedido.product && x.patchline === pedido.patchline) ?? null;
    return p ? viaRiot(p, inst, exePath) : null;
  }
  // Pasta mais funda primeiro (Teamfight Tactics\Live dentro de outra, por exemplo).
  const candidatos = inst.produtos
    .filter((p) => p.installDir && dentroDe(exePath, p.installDir))
    .sort((a, b) => normalizarCaminho(b.installDir).length - normalizarCaminho(a.installDir).length);
  return candidatos[0] ? viaRiot(candidatos[0], inst) : null;
}

/** O que muda num jogo da Riot que mudou de pasta. */
export type Relocacao = Partial<Pick<Game, "exePath" | "workingDir" | "uninstallerPath">> & { launchVia: LaunchVia };

/**
 * Jogo da Riot que mudou de lugar (ex.: League of Legends movido de C: para D:
 * com o Riot Client ainda em C:). A pasta gravada não existe mais; a nova vem da
 * metadata da Riot, achada pelo produto dos argumentos (não pelo caminho, que
 * está velho). Os caminhos que estavam dentro da pasta velha passam para a
 * nova, se o arquivo existir lá. null: nada a mudar (ou não dá para saber).
 */
export function relocarRiot(
  game: Pick<Game, "exePath" | "workingDir" | "uninstallerPath" | "launchVia">,
  inst: InstalacaoRiot,
  existe: (caminho: string) => boolean,
): Relocacao | null {
  const via = game.launchVia;
  if (!via || via.kind !== "riot" || !via.watchDir || existe(via.watchDir)) return null;
  const pedido = argumentosRiot(via.args);
  if (!pedido) return null;
  const p = inst.produtos.find((x) => x.product === pedido.product && x.patchline === pedido.patchline);
  if (!p || normalizarCaminho(p.installDir) === normalizarCaminho(via.watchDir) || !existe(p.installDir)) return null;

  const nova = viaRiot(p, inst) ?? { ...via, watchDir: p.installDir.replace(/\//g, "\\").replace(/\\+$/, "") };
  const velha = via.watchDir.replace(/\//g, "\\").replace(/\\+$/, "");
  const trocar = (caminho: string | null | undefined): string | undefined => {
    if (!caminho || !dentroDe(caminho, velha)) return undefined;
    const novo = nova.watchDir + caminho.replace(/\//g, "\\").slice(velha.length);
    return existe(novo) ? novo : undefined;
  };

  const r: Relocacao = { launchVia: nova };
  const exe = trocar(game.exePath);
  if (exe) r.exePath = exe;
  const dir = trocar(game.workingDir);
  if (dir) r.workingDir = dir;
  else if (exe && dentroDe(game.workingDir, velha)) r.workingDir = ""; // vira a pasta do .exe novo
  const unins = trocar(game.uninstallerPath);
  if (unins) r.uninstallerPath = unins;
  return r;
}

// ---------- Epic Games ----------

/** Um .item de C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests. */
export interface ManifestoEpic {
  DisplayName?: string;
  AppName?: string;
  CatalogNamespace?: string;
  CatalogItemId?: string;
  InstallLocation?: string;
  bIsIncompleteInstall?: boolean;
}

export function enderecoEpic(m: ManifestoEpic): string | null {
  if (!m.AppName || !m.CatalogNamespace || !m.CatalogItemId) return null;
  const id = [m.CatalogNamespace, m.CatalogItemId, m.AppName].map(encodeURIComponent).join("%3A");
  return `com.epicgames.launcher://apps/${id}?action=launch&silent=true`;
}

export function detectarEpic(exePath: string, manifestos: ManifestoEpic[]): LaunchVia | null {
  const m = manifestos
    .filter((x) => x.InstallLocation && !x.bIsIncompleteInstall && dentroDe(exePath, x.InstallLocation))
    .sort((a, b) => b.InstallLocation!.length - a.InstallLocation!.length)[0];
  const url = m && enderecoEpic(m);
  if (!m || !url) return null;
  return {
    kind: "epic",
    target: url,
    args: "",
    watchDir: m.InstallLocation!.replace(/\//g, "\\").replace(/\\+$/, ""),
    name: m.DisplayName?.trim() || m.AppName!,
  };
}

// ---------- Steam ----------

/** "D:\SteamLibrary\steamapps\common\Celeste\Celeste.exe" → biblioteca e pasta do jogo. */
export function pastaSteam(exePath: string): { biblioteca: string; installdir: string } | null {
  const m = /^(.*?)[\\/]steamapps[\\/]common[\\/]([^\\/]+)[\\/]/i.exec(exePath);
  return m ? { biblioteca: m[1]!, installdir: m[2]! } : null;
}

/** Lê appid, name e installdir de um appmanifest_*.acf. */
export function lerManifestoSteam(acf: string): { appid: string; name: string; installdir: string } | null {
  const campo = (k: string) => {
    const m = new RegExp(`^\\s*"${k}"\\s+"((?:[^"\\\\]|\\\\.)*)"`, "mi").exec(acf);
    return m ? m[1]!.replace(/\\(.)/g, "$1") : null;
  };
  const appid = campo("appid");
  const installdir = campo("installdir");
  if (!appid || !/^\d+$/.test(appid) || !installdir) return null;
  return { appid, name: campo("name") ?? installdir, installdir };
}

export function detectarSteam(
  exePath: string,
  manifestos: { appid: string; name: string; installdir: string }[],
): LaunchVia | null {
  const p = pastaSteam(exePath);
  if (!p) return null;
  const m = manifestos.find((x) => x.installdir.toLowerCase() === p.installdir.toLowerCase());
  if (!m) return null;
  return {
    kind: "steam",
    target: `steam://rungameid/${m.appid}`,
    args: "",
    watchDir: `${p.biblioteca}\\steamapps\\common\\${p.installdir}`.replace(/\//g, "\\"),
    name: m.name,
  };
}

// ---------- Para a tela ----------

export const NOME_DO_LAUNCHER: Record<LaunchVia["kind"], string> = {
  riot: "Riot Client",
  epic: "Epic Games",
  steam: "Steam",
};

/** Abre por endereço (shell) em vez de executável? */
export function abrePorEndereco(v: LaunchVia): boolean {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(v.target) && !/^[a-z]:[\\/]/i.test(v.target);
}

/** Linha que mostra como o jogo abre ("RiotClientServices.exe --launch-product=..."). */
export function descreverLaunchVia(v: LaunchVia): string {
  if (abrePorEndereco(v)) return v.target;
  return `${v.target}${v.args ? " " + v.args : ""}`;
}
