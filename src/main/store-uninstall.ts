// Lê do disco e do registro o que as lojas deixam instalado e pergunta às
// regras puras (src/shared/store-uninstall-rules.ts) se é a loja que
// desinstala o jogo.

import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { StoreUninstall } from "../shared/types.ts";
import { pastaSteam } from "../shared/launcher-rules.ts";
import {
  desinstalarPelaLoja,
  lerBibliotecasSteam,
  type DadosDasLojas,
  type ManifestoSteam,
} from "../shared/store-uninstall-rules.ts";
import { lerInstalacaoRiot, lerManifestosEpic, manifestosSteam } from "./launcher-detect.ts";

/** Um valor do registro (reg query), ou null. `valor` null lê o padrão. */
function lerRegistro(chave: string, valor: string | null): Promise<string | null> {
  return new Promise((resolve) => {
    const args = ["query", chave, ...(valor ? ["/v", valor] : ["/ve"])];
    execFile("reg.exe", args, { windowsHide: true, timeout: 5000 }, (err, stdout) => {
      if (err) return resolve(null);
      const linha = stdout.split(/\r?\n/).find((l) => /\bREG_(EXPAND_)?SZ\b/.test(l));
      const m = linha && /REG_(?:EXPAND_)?SZ\s+(.*)$/.exec(linha);
      resolve(m ? m[1]!.trim() : null);
    });
  });
}

function lerTexto(arquivo: string): string | null {
  try {
    return fs.readFileSync(arquivo, "utf8");
  } catch {
    return null;
  }
}

/**
 * Pasta da Steam, se instalada (HKCU\Software\Valve\Steam\SteamPath).
 * COVIL_STEAM troca por uma pasta (testes).
 */
export async function pastaDaSteam(): Promise<string | null> {
  const p = process.env.COVIL_STEAM || (await lerRegistro("HKCU\\Software\\Valve\\Steam", "SteamPath"));
  if (!p) return null;
  const pasta = path.normalize(p);
  return fs.existsSync(path.join(pasta, "steam.exe")) ? pasta : null;
}

/** Executável do Epic Games Launcher, pelo endereço com.epicgames.launcher:// registrado. */
async function launcherDaEpic(): Promise<string | null> {
  const cmd = await lerRegistro("HKCR\\com.epicgames.launcher\\shell\\open\\command", null);
  const m = cmd && (/^"([^"]+\.exe)"/i.exec(cmd) ?? /^(\S+\.exe)/i.exec(cmd));
  return m && fs.existsSync(m[1]!) ? m[1]! : null;
}

async function dadosDasLojas(exePath: string): Promise<DadosDasLojas> {
  const pd = process.env.ProgramData || "C:\\ProgramData";
  const dados: DadosDasLojas = { steam: null, riot: null, epic: null };

  if (pastaSteam(exePath)) {
    const steam = await pastaDaSteam();
    if (steam) {
      const vdf = lerTexto(path.join(steam, "steamapps", "libraryfolders.vdf"));
      const bibliotecas = new Set([steam, ...(vdf ? lerBibliotecasSteam(vdf).map((b) => b.path) : [])]);
      bibliotecas.add(pastaSteam(exePath)!.biblioteca);
      const porBib: Record<string, ManifestoSteam[]> = {};
      for (const b of bibliotecas) porBib[b] = manifestosSteam(b);
      dados.steam = { manifestosPorBiblioteca: porBib };
    }
  }
  dados.riot = lerInstalacaoRiot(path.join(pd, "Riot Games"));
  const epic = await launcherDaEpic();
  if (epic) {
    dados.epic = { launcher: epic, manifestos: lerManifestosEpic(path.join(pd, "Epic", "EpicGamesLauncher", "Data", "Manifests")) };
  }
  return dados;
}

/** Loja que desinstala este jogo, ou null (usa o desinstalador da pasta). */
export async function desinstalacaoPelaLoja(exePath: string): Promise<StoreUninstall | null> {
  try {
    const r = desinstalarPelaLoja(exePath, await dadosDasLojas(exePath));
    // Riot e Epic: o executável precisa existir.
    if (r && r.kind !== "steam" && !fs.existsSync(r.target)) return null;
    return r;
  } catch {
    return null;
  }
}
