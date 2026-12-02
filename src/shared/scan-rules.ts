// Regras puras do escaneamento: o que ignorar, como nomear e qual .exe preferir.
// Testadas em tests/scan-rules.test.mjs.

/** Executáveis que nunca são o jogo (instaladores, redistribuíveis, ferramentas). */
const EXE_IGNORADOS: RegExp[] = [
  /^unins/i,
  /uninstall/i,
  /setup/i,
  /anticheat/i,
  /^dpinst/i,
  /^instdrv/i,
  /^javaw?$/i,
  /^install/i,
  /installer/i,
  /^vc_?redist/i,
  /^dx(web)?setup/i,
  /^dotnet/i,
  /^ndp\d/i,
  /^oalinst/i,
  /^physx/i,
  /^xnafx/i,
  /^ue\d?prereqsetup/i,
  /^unitycrashhandler/i,
  /crashreport/i,
  /crashpad/i,
  /crashhandler/i,
  /^crs-?handler/i,
  /^errorreporter/i,
  /^bugsplat/i,
  /^easyanticheat/i,
  /^beservice/i,
  /^battleye/i,
  /^notification_helper/i,
  /^quicksfv/i,
  /^7z/i,
  /^unrar/i,
  /^winrar/i,
  /^python(w)?$/i,
  /^cefprocess/i,
  /^cefsharp/i,
  /^qtwebengineprocess/i,
  /^zfgamebrowser/i,
  /^dxdiag/i,
  /^redist/i,
  /^directx/i,
  /^touchup/i,
  /^cleanup/i,
  /^config(uration)?(tool)?$/i,
  /^vrmonitor/i,
  /^steamerrorreporter/i,
  /^steamservice/i,
  /^gameoverlayui/i,
];

/** Pastas que não vale a pena varrer. */
const PASTAS_IGNORADAS = new Set(
  [
    "_commonredist",
    "commonredist",
    "redist",
    "redists",
    "_redist",
    "directx",
    "dotnet",
    "vcredist",
    "prereqs",
    "prerequisites",
    "installers",
    "_installer",
    "support",
    "$recycle.bin",
    "system volume information",
    "node_modules",
    ".git",
    "windows",
    "engine", // Unreal: só ferramentas e prerequisitos
    "easyanticheat",
    "battleye",
    "crashreportclient",
    "__installer",
    "monobleedingedge",
    "jre",
    "java",
    "python",
  ].map((s) => s.toLowerCase()),
);

export function nomeSemExtensao(fileName: string): string {
  return fileName.replace(/\.exe$/i, "");
}

export function exeIgnorado(fileName: string): boolean {
  const base = nomeSemExtensao(fileName);
  return EXE_IGNORADOS.some((re) => re.test(base));
}

export function pastaIgnorada(dirName: string): boolean {
  return PASTAS_IGNORADAS.has(dirName.toLowerCase());
}

/** Etiquetas comuns em nomes de pasta de jogos que não fazem parte do nome. */
const ETIQUETAS =
  /\b(repack|fitgirl|dodi|elamigos|kaos|codex|plaza|skidrow|reloaded|cpy|empress|tenoke|rune|flt|razor1911|gog|goldberg|portable|multi\d*|x64|x86|win64|win32|dlcs?|update|build|deluxe edition|complete edition|goty)\b/gi;

/** Transforma o nome da pasta em um nome de jogo legível. */
export function limparNomeDoJogo(folderName: string): string {
  let nome = folderName
    .replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, " ") // [FitGirl Repack], (2023)
    .replace(/(^|[\s._-])v?\d+(\.\d+)+[a-z]?(?=$|[\s._-])/gi, " ") // v1.2.3 (antes de trocar os pontos)
    .replace(/[._]+/g, " ")
    .replace(/\s-\s?[A-Za-z0-9]+$/g, " ") // "Jogo -CODEX"
    .replace(/-[A-Z0-9]{3,}$/g, " "); // "Jogo-PLAZA"
  nome = nome.replace(/\bv\d+\b/gi, " ");
  nome = nome.replace(ETIQUETAS, " ");
  nome = nome.replace(/[-+&]\s*$/g, "").replace(/\s+/g, " ").trim();
  return nome || folderName.trim();
}

function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

export interface ExeInfo {
  /** Caminho relativo à pasta do jogo, separado por "/" ou "\". */
  relPath: string;
  sizeBytes: number;
}

/**
 * Pontua um executável: quanto maior, mais provável de ser o jogo.
 * Prefere nome parecido com o da pasta, pouca profundidade e arquivo grande.
 */
export function pontuarExe(exe: ExeInfo, folderName: string): number {
  const partes = exe.relPath.split(/[\\/]/);
  const arquivo = nomeSemExtensao(partes[partes.length - 1] ?? "");
  const profundidade = partes.length - 1;
  const nArq = normalizar(arquivo);
  const nPasta = normalizar(limparNomeDoJogo(folderName));

  let pontos = 0;
  if (nArq && nPasta) {
    if (nArq === nPasta) pontos += 60;
    else if (nPasta.includes(nArq) || nArq.includes(nPasta)) pontos += 35;
    else {
      // iniciais em comum ("TheWitcher3" x "witcher3")
      const comum = [...new Set(nArq.match(/[a-z]{3,}/g) ?? [])].filter((w) =>
        nPasta.includes(w),
      ).length;
      pontos += Math.min(comum * 10, 25);
    }
  }
  if (/shipping$/i.test(arquivo)) pontos += 10;
  if (/launcher/i.test(arquivo)) pontos -= 8;
  if (/(server|editor|benchmark|tool|helper|report|updater|patch)/i.test(arquivo)) pontos -= 25;
  if (/^(game|start|play|run)$/i.test(arquivo)) pontos += 8;
  pontos -= profundidade * 6;
  // arquivos pequenos (< 1 MB) costumam ser utilitários
  const mb = exe.sizeBytes / (1024 * 1024);
  pontos += Math.min(Math.log2(Math.max(mb, 0.01)) * 3, 25);
  return pontos;
}

export function ordenarExes(exes: ExeInfo[], folderName: string): ExeInfo[] {
  return [...exes]
    .map((e) => ({ e, p: pontuarExe(e, folderName) }))
    .sort((a, b) => b.p - a.p || a.e.relPath.localeCompare(b.e.relPath))
    .map((x) => x.e);
}

const PASTAS_GENERICAS =
  /^(bin|bin32|bin64|binaries|win32|win64|x64|x86|game|games|release|retail|shipping|app|data|live|pbe)$/i;

/**
 * Nome sugerido ao adicionar um .exe à mão: o da pasta do jogo, subindo pelas
 * pastas genéricas ("Binaries\Win64"); sem pasta útil, o nome do arquivo.
 */
export function nomeSugeridoParaExe(exePath: string): string {
  const partes = exePath.split(/[\\/]/).filter(Boolean);
  const arquivo = nomeSemExtensao(partes.pop() ?? "");
  while (partes.length > 1) {
    const pasta = partes.pop()!;
    if (/:$/.test(pasta)) break;
    if (!PASTAS_GENERICAS.test(pasta)) return limparNomeDoJogo(pasta);
  }
  return limparNomeDoJogo(arquivo);
}

/** Divide os argumentos como uma linha de comando do Windows (aspas agrupam). */
export function separarArgumentos(linha: string): string[] {
  const args: string[] = [];
  let atual = "";
  let aspas = false;
  let temToken = false;
  for (const c of linha) {
    if (c === '"') {
      aspas = !aspas;
      temToken = true;
    } else if (/\s/.test(c) && !aspas) {
      if (temToken) args.push(atual);
      atual = "";
      temToken = false;
    } else {
      atual += c;
      temToken = true;
    }
  }
  if (temToken) args.push(atual);
  return args;
}
