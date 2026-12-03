// Desinstalar jogos de loja (Steam, Riot, Epic), que não trazem unins000.exe:
// quem desinstala é a própria loja.
//
// - Steam: steam://uninstall/<appid> abre a confirmação da Steam. O appid vem
//   do appmanifest_<appid>.acf cujo "installdir" é a pasta em steamapps\common.
//   Bibliotecas em outros discos estão no libraryfolders.vdf.
// - Riot: RiotClientServices.exe --uninstall-product=X --uninstall-patchline=Y
//   (o mesmo que o Windows guarda em "Programas instalados").
// - Epic: não há endereço confiável para desinstalar; abre o launcher e explica.
//
// Regras puras, testadas em tests/store-uninstall.test.mjs. A leitura do
// disco fica em src/main/store-uninstall.ts.

import type { StoreUninstall } from "./types.ts";
import {
  detectarEpic,
  detectarRiot,
  normalizarCaminho,
  pastaSteam,
  type InstalacaoRiot,
  type ManifestoEpic,
} from "./launcher-rules.ts";

export interface BibliotecaSteam {
  path: string;
  /** appids listados no libraryfolders.vdf. */
  appids: string[];
}

export type Vdf = { [chave: string]: string | Vdf };

/** Lê um arquivo VDF/ACF da Steam ("chave" "valor" e "chave" { ... }) para objeto. */
export function lerVdf(texto: string): Vdf {
  // Cada token: "{", "}" ou um texto (marcado com um prefixo "=" para não confundir com chave).
  const tokens: string[] = [];
  const re = /"((?:[^"\\]|\\.)*)"|([{}])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto))) tokens.push(m[2] ?? "=" + m[1]!.replace(/\\(.)/g, "$1"));
  let i = 0;
  const bloco = (): Vdf => {
    const o: Vdf = {};
    while (i < tokens.length) {
      const t = tokens[i++]!;
      if (t === "}") break;
      if (t === "{") continue; // chave faltando: ignora
      const chave = t.slice(1);
      const v = tokens[i];
      if (v === undefined) break;
      i++;
      if (v === "{") o[chave] = bloco();
      else if (v !== "}") o[chave] = v.slice(1);
      else break;
    }
    return o;
  };
  return bloco();
}

/** Valor de uma chave, sem ligar para maiúsculas. */
function campo(o: Vdf, chave: string): string | Vdf | undefined {
  const k = Object.keys(o).find((x) => x.toLowerCase() === chave.toLowerCase());
  return k === undefined ? undefined : o[k];
}

/**
 * Bibliotecas do libraryfolders.vdf, com os appids de cada uma. Aceita o
 * formato antigo ("1" "D:\\SteamLibrary", sem bloco).
 */
export function lerBibliotecasSteam(vdf: string): BibliotecaSteam[] {
  const lf = campo(lerVdf(vdf), "libraryfolders");
  if (!lf || typeof lf === "string") return [];
  const libs: BibliotecaSteam[] = [];
  for (const [chave, v] of Object.entries(lf)) {
    if (!/^\d+$/.test(chave)) continue;
    if (typeof v === "string") {
      if (v.trim()) libs.push({ path: v, appids: [] });
      continue;
    }
    const caminho = campo(v, "path");
    if (typeof caminho !== "string" || !caminho.trim()) continue;
    const apps = campo(v, "apps");
    libs.push({
      path: caminho,
      appids: apps && typeof apps !== "string" ? Object.keys(apps).filter((a) => /^\d+$/.test(a)) : [],
    });
  }
  return libs;
}


export interface ManifestoSteam {
  appid: string;
  name: string;
  installdir: string;
}

export interface DadosDasLojas {
  /** null: Steam não instalada (sem steam:// para chamar). */
  steam: {
    /** Manifestos por biblioteca (caminho da biblioteca → manifestos). */
    manifestosPorBiblioteca: Record<string, ManifestoSteam[]>;
  } | null;
  riot: InstalacaoRiot | null;
  /** Executável do Epic Games Launcher, ou null se não instalado. */
  epic: { launcher: string; manifestos: ManifestoEpic[] } | null;
}

/** Desinstalação pela Steam, se o .exe está numa biblioteca e o appid foi achado. */
export function desinstalarPelaSteam(exePath: string, dados: DadosDasLojas): StoreUninstall | null {
  const p = pastaSteam(exePath);
  if (!p || !dados.steam) return null;
  const porBib = dados.steam.manifestosPorBiblioteca;
  const daMesma = Object.entries(porBib).find(([b]) => normalizarCaminho(b) === normalizarCaminho(p.biblioteca));
  const casa = (m: ManifestoSteam) => m.installdir.toLowerCase() === p.installdir.toLowerCase();
  // O manifesto fica na mesma biblioteca do jogo; as outras são só reserva.
  let achado: { biblioteca: string; m: ManifestoSteam } | null = null;
  const m0 = daMesma?.[1].find(casa);
  if (m0) achado = { biblioteca: p.biblioteca, m: m0 };
  if (!achado) {
    for (const [b, lista] of Object.entries(porBib)) {
      const m = lista.find(casa);
      if (m) {
        achado = { biblioteca: b, m };
        break;
      }
    }
  }
  if (!achado) return null;
  const bib = achado.biblioteca.replace(/\//g, "\\").replace(/\\+$/, "");
  return {
    kind: "steam",
    label: `Steam (appid ${achado.m.appid})`,
    target: `steam://uninstall/${achado.m.appid}`,
    args: [],
    folder: `${p.biblioteca.replace(/\//g, "\\").replace(/\\+$/, "")}\\steamapps\\common\\${p.installdir}`,
    marker: `${bib}\\steamapps\\appmanifest_${achado.m.appid}.acf`,
    name: achado.m.name,
  };
}

/** Desinstalação pelo Riot Client (o mesmo comando de "Programas instalados"). */
export function desinstalarPelaRiot(exePath: string, dados: DadosDasLojas): StoreUninstall | null {
  if (!dados.riot) return null;
  const via = detectarRiot(exePath, "", dados.riot);
  if (!via) return null;
  const prod = /--launch-product=([a-z0-9_]+)/i.exec(via.args);
  const linha = /--launch-patchline=([a-z0-9_]+)/i.exec(via.args);
  if (!prod || !linha) return null;
  return {
    kind: "riot",
    label: `Riot Client (${prod[1]}, ${linha[1]})`,
    target: via.target,
    args: [`--uninstall-product=${prod[1]}`, `--uninstall-patchline=${linha[1]}`],
    folder: via.watchDir,
    marker: null,
    name: via.name,
  };
}

/** Epic: só abre o launcher; o usuário desinstala pela biblioteca de lá. */
export function desinstalarPelaEpic(exePath: string, dados: DadosDasLojas): StoreUninstall | null {
  if (!dados.epic) return null;
  const via = detectarEpic(exePath, dados.epic.manifestos);
  if (!via) return null;
  return {
    kind: "epic",
    label: "Epic Games (pela biblioteca do launcher)",
    target: dados.epic.launcher,
    args: [],
    folder: via.watchDir,
    marker: null,
    name: via.name,
  };
}

/** A loja que desinstala este jogo, ou null para usar o desinstalador da pasta. */
export function desinstalarPelaLoja(exePath: string, dados: DadosDasLojas): StoreUninstall | null {
  return (
    desinstalarPelaSteam(exePath, dados) ?? desinstalarPelaRiot(exePath, dados) ?? desinstalarPelaEpic(exePath, dados)
  );
}

/** O jogo saiu do PC? O .exe sumiu, ou o marcador da loja (appmanifest) sumiu. */
export function jogoSumiu(exePath: string, marker: string | null, existe: (p: string) => boolean): boolean {
  return !existe(exePath) || (marker !== null && !existe(marker));
}
