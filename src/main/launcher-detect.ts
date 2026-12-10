import fs from "node:fs";
import path from "node:path";
import type { Game, LaunchVia } from "../shared/types.ts";
import {
  clientesRiot,
  detectarEpic,
  detectarRiot,
  detectarSteam,
  lerManifestoSteam,
  pastaDoProdutoRiot,
  pastaSteam,
  relocarRiot,
  separarProdutoRiot,
  type InstalacaoRiot,
  type ManifestoEpic,
  type ProdutoRiot,
  type Relocacao,
} from "../shared/launcher-rules.ts";

// Lê do disco o que as lojas deixam instalado e pergunta às regras puras
// (src/shared/launcher-rules.ts) se o .exe precisa do launcher dele.

export interface Raizes {
  /** C:\ProgramData\Riot Games */
  riot: string;
  /** C:\ProgramData\Epic\EpicGamesLauncher\Data\Manifests */
  epic: string;
}

function raizesPadrao(): Raizes {
  const pd = process.env.ProgramData || "C:\\ProgramData";
  return {
    riot: path.join(pd, "Riot Games"),
    epic: path.join(pd, "Epic", "EpicGamesLauncher", "Data", "Manifests"),
  };
}

function lerTexto(arquivo: string): string | null {
  try {
    return fs.readFileSync(arquivo, "utf8");
  } catch {
    return null;
  }
}

function listar(pasta: string): fs.Dirent[] {
  try {
    return fs.readdirSync(pasta, { withFileTypes: true });
  } catch {
    return [];
  }
}

export function lerInstalacaoRiot(raiz: string): InstalacaoRiot {
  const produtos: ProdutoRiot[] = [];
  const meta = path.join(raiz, "Metadata");
  for (const d of listar(meta)) {
    if (!d.isDirectory()) continue;
    const id = separarProdutoRiot(d.name);
    if (!id) continue;
    const yaml = lerTexto(path.join(meta, d.name, `${d.name}.product_settings.yaml`));
    const installDir = yaml && pastaDoProdutoRiot(yaml);
    if (installDir) produtos.push({ ...id, installDir });
  }
  let json: unknown = null;
  try {
    json = JSON.parse(lerTexto(path.join(raiz, "RiotClientInstalls.json")) ?? "null");
  } catch {
    /* sem o arquivo: usa o padrão abaixo */
  }
  const clientes = clientesRiot(json);
  return { produtos, ...clientes };
}

export function lerManifestosEpic(pasta: string): ManifestoEpic[] {
  const lista: ManifestoEpic[] = [];
  for (const d of listar(pasta)) {
    if (!d.isFile() || !/\.item$/i.test(d.name)) continue;
    try {
      lista.push(JSON.parse(lerTexto(path.join(pasta, d.name)) ?? "") as ManifestoEpic);
    } catch {
      /* manifesto quebrado: ignora */
    }
  }
  return lista;
}

export function manifestosSteam(biblioteca: string) {
  const pasta = path.join(biblioteca, "steamapps");
  return listar(pasta)
    .filter((d) => d.isFile() && /^appmanifest_\d+\.acf$/i.test(d.name))
    .map((d) => lerManifestoSteam(lerTexto(path.join(pasta, d.name)) ?? ""))
    .filter((m): m is NonNullable<typeof m> => !!m);
}

/** Launcher que o .exe precisa, ou null para abrir o .exe direto. */
export function detectarLauncher(exePath: string, args = "", raizes: Raizes = raizesPadrao()): LaunchVia | null {
  if (!exePath) return null;
  try {
    const riot = detectarRiot(exePath, args, lerInstalacaoRiot(raizes.riot));
    if (riot && fs.existsSync(riot.target)) return riot;
    // Argumentos próprios só valem abrindo o .exe: a loja abriria sem eles.
    if (args.trim()) return null;
    const epic = detectarEpic(exePath, lerManifestosEpic(raizes.epic));
    if (epic) return epic;
    const steam = pastaSteam(exePath);
    if (steam) return detectarSteam(exePath, manifestosSteam(steam.biblioteca));
  } catch {
    /* qualquer erro de leitura: abre o .exe como sempre */
  }
  return null;
}

/** Jogo da Riot que mudou de pasta: o que atualizar (null: nada). */
export function relocarJogoRiot(
  game: Pick<Game, "exePath" | "workingDir" | "uninstallerPath" | "launchVia">,
  raizes: Raizes = raizesPadrao(),
): Relocacao | null {
  const via = game.launchVia;
  if (!via || via.kind !== "riot" || fs.existsSync(via.watchDir)) return null; // sem ler a metadata à toa
  try {
    return relocarRiot(game, lerInstalacaoRiot(raizes.riot), (p) => fs.existsSync(p));
  } catch {
    return null;
  }
}
