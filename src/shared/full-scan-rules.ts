// Regras puras da varredura do computador inteiro: onde não entrar, qual pasta
// é a "raiz" de um jogo e quanto uma pasta parece ser jogo (nota de 0 a 100).
// Testadas em tests/full-scan-rules.test.mjs.

import { limparNomeDoJogo, nomeSemExtensao, ordenarExes, pastaIgnorada, type ExeInfo } from "./scan-rules.ts";

/** Nota a partir da qual o candidato já vem marcado na revisão. */
export const NOTA_PROVAVEL = 60;
/** Abaixo disso, a pasta nem aparece (apps comuns, utilitários). */
export const NOTA_MINIMA = 25;

/**
 * Pastas que nunca têm jogo, pelo nome (em qualquer nível). Inclui as do
 * escaneamento de pasta (scan-rules.ts) e as de sistema.
 */
const NOMES_DE_SISTEMA = new Set(
  [
    "programdata",
    "$recycle.bin",
    "$windows.~bt",
    "$windows.~ws",
    "$winreagent",
    "$sysreset",
    "system volume information",
    "recovery",
    "perflogs",
    "config.msi",
    "msocache",
    "intel",
    "amd",
    "nvidia",
    "drivers",
    "driverstore",
    "windowsapps",
    "windows defender",
    "windows nt",
    "windows mail",
    "windows media player",
    "windows photo viewer",
    "windows portable devices",
    "windows security",
    "windowspowershell",
    "internet explorer",
    "microsoft",
    "microsoft office",
    "microsoft visual studio",
    "microsoft sdks",
    "microsoft sql server",
    "microsoft.net",
    "reference assemblies",
    "msbuild",
    "windows kits",
    "common files",
    "dotnet",
    "node_modules",
    ".git",
    ".svn",
    ".hg",
    ".vs",
    ".vscode",
    ".cache",
    ".npm",
    ".gradle",
    ".m2",
    ".nuget",
    ".cargo",
    ".rustup",
    "__pycache__",
    "site-packages",
    "temp",
    "tmp",
    "$getcurrent",
    "onedrivetemp",
    "shadercache",
    "nvidia corporation",
    "amd",
    "realtek",
    "package cache",
    "installer",
  ].map((s) => s.toLowerCase()),
);

/** Caminhos (sem a letra do disco) onde não entrar. */
const CAMINHOS_DE_SISTEMA = [
  /^\\windows(\\|$)/i,
  /^\\programdata(\\|$)/i,
  /^\\users\\[^\\]+\\appdata\\local\\(temp|microsoft|packages|google|mozilla|crashdumps|npm-cache|pip|nuget|d3dscache|comms|connecteddevicesplatform|elevateddiagnostics|virtualstore|programs\\python|programs\\microsoft vs code)(\\|$)/i,
  /^\\users\\[^\\]+\\appdata\\(locallow\\microsoft|roaming\\microsoft|roaming\\npm|roaming\\code|roaming\\mozilla)(\\|$)/i,
  /^\\users\\(default|default user|all users|public\\appdata)(\\|$)/i,
  /^\\users\\[^\\]+\\(application data|cookies|local settings|nethood|printhood|recent|sendto|start menu|templates|my documents)(\\|$)/i,
  /^\\program files( \(x86\))?\\(common files|windows [^\\]+|microsoft[^\\]*|internet explorer|dotnet|reference assemblies|msbuild|windowsapps|modifiablewindowsapps|nvidia corporation|amd|intel|realtek|git|nodejs|python\d*|java|docker|oracle)(\\|$)/i,
  /^\\program files( \(x86\))?\\steam\\steamapps\\(downloading|shadercache|temp|workshop)(\\|$)/i,
];

/** Separa "C:\a\b" em ["C:", "\a\b"]. */
function semDisco(caminho: string): string {
  const m = /^[a-z]:/i.exec(caminho);
  const resto = m ? caminho.slice(2) : caminho;
  return resto.replace(/\//g, "\\");
}

/**
 * true se a varredura não deve entrar nesta pasta.
 * `caminho` é o caminho completo (ex.: "C:\Windows\System32").
 */
export function pularPasta(caminho: string): boolean {
  const partes = semDisco(caminho).split("\\").filter(Boolean);
  const nome = (partes[partes.length - 1] ?? "").toLowerCase();
  if (!nome) return false; // raiz do disco
  if (NOMES_DE_SISTEMA.has(nome)) return true;
  // Pastas ocultas de ferramentas (.git, .vs, .idea...) e de sistema ($...)
  if (/^[.$]/.test(nome)) return true;
  const rel = "\\" + partes.join("\\");
  return CAMINHOS_DE_SISTEMA.some((re) => re.test(rel));
}

/** Pastas que guardam jogos, não são jogos (D:\Jogos, D:\Games\Repacks...). */
const CONTEINERES =
  /^(games?|jogos?|repacks?|pc ?games|meus jogos|my games|gog games|epic games|steamlibrary|common|steamapps|installed ?games|games ?installed|emuladores|emulators|roms|program files( \(x86\))?|programas|apps|aplicativos|downloads|desktop|área de trabalho|documents|documentos|users|usuários|public|xboxgames)$/i;

export function pastaConteiner(nome: string): boolean {
  return CONTEINERES.test(nome.trim());
}

/** Pastas "de jogo" pelo nome: dão bônus a quem está dentro delas. */
const PASTAS_DE_JOGOS =
  /^(games?|jogos?|repacks?|pc ?games|meus jogos|gog games|epic games|steamlibrary|installed ?games|xboxgames)$/i;

/** Subpastas genéricas onde o .exe costuma ficar ("Binaries\Win64", "bin"). */
const PASTAS_GENERICAS =
  /^(bin|bin32|bin64|binaries|win32|win64|x64|x86|wingdk|windows|game|release|retail|shipping|app|exe|executable|launcher|live|pbe)$/i;

export function pastaGenerica(nome: string): boolean {
  return PASTAS_GENERICAS.test(nome);
}

/**
 * Dada a pasta onde um .exe foi achado, sobe pelas pastas genéricas até a pasta
 * do jogo: "D:\Jogos\Stray\Binaries\Win64" → "D:\Jogos\Stray". Não sobe para
 * uma pasta contêiner (D:\Jogos) nem para a raiz do disco.
 */
export function raizDoJogo(pastaDoExe: string): string {
  const sep = pastaDoExe.includes("\\") ? "\\" : "/";
  const partes = pastaDoExe.split(/[\\/]/).filter(Boolean);
  // Mantém pelo menos disco + 1 pasta.
  while (partes.length > 2 && pastaGenerica(partes[partes.length - 1]!)) {
    const pai = partes[partes.length - 2]!;
    if (pastaConteiner(pai) || /:$/.test(pai)) break;
    partes.pop();
  }
  const r = partes.join(sep);
  return /^[a-z]:$/i.test(r) ? r + sep : r;
}

/** O que a varredura viu dentro da pasta de um jogo. */
export interface PastaVista {
  /** Caminho completo da pasta do jogo. */
  folder: string;
  /** Executáveis (já sem instaladores etc.), relativos à pasta. */
  exes: ExeInfo[];
  /** Nomes de arquivos vistos (só o nome, qualquer nível até o limite). */
  files: string[];
  /** Nomes de subpastas vistas (só o nome). */
  dirs: string[];
  /** Soma do tamanho dos arquivos vistos. */
  sizeBytes: number;
}

export interface Avaliacao {
  score: number;
  /** Motivos legíveis, para mostrar na revisão. */
  reasons: string[];
  /** Exes ordenados, o mais provável primeiro (relativos à pasta). */
  exes: ExeInfo[];
  suggestedName: string;
}

function normalizar(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

/** Pastas de programas que não são jogos, pelo nome da pasta. */
const NAO_JOGO = new RegExp(
  "(?<![a-z0-9])(" +
    [
      "drivers?", "sdk", "toolkit", "runtimes?", "redistributables?", "redist", "framework",
      "visual studio", "python\\d*", "nodejs", "jdk", "jre", "java", "git", "cmake", "msys\\d*",
      "mingw\\d*", "cuda", "nvidia", "geforce experience", "radeon", "realtek", "logitech",
      "razer", "corsair", "steelseries", "avast", "kaspersky", "norton", "malwarebytes",
      "google", "chrome", "firefox", "brave", "microsoft office", "libreoffice", "adobe",
      "photoshop", "obs[- ]studio", "discord", "spotify", "zoom", "skype", "whatsapp",
      "telegram", "vlc", "winrar", "7-zip", "notepad\\+\\+", "teamviewer", "anydesk",
      "virtualbox", "vmware", "docker", "postman", "blender", "gimp", "audacity", "handbrake",
      "qbittorrent", "utorrent", "ccleaner", "cpu-?z", "gpu-?z", "hwmonitor", "msi afterburner",
      "rivatuner", "epic games launcher", "steam", "battle\\.net", "ubisoft connect", "ea app",
      "ea desktop", "origin", "riot client", "riot vanguard", "gog galaxy", "xbox app", "playnite", "hydra", "heroic",
      "uninstall", "backup",
    ].join("|") +
    ")(?![a-z0-9])",
  "i",
);

/** Avalia se uma pasta parece ser de um jogo. Pura: não toca no disco. */
export function avaliarPasta(p: PastaVista): Avaliacao {
  const partes = p.folder.split(/[\\/]/).filter(Boolean);
  const nomePasta = partes[partes.length - 1] ?? p.folder;
  const ancestrais = partes.slice(0, -1);
  const exes = ordenarExes(p.exes, nomePasta);
  const arquivos = p.files.map((f) => f.toLowerCase());
  const pastas = p.dirs.map((d) => d.toLowerCase());
  const temArquivo = (re: RegExp) => arquivos.some((f) => re.test(f));
  const temPasta = (re: RegExp) => pastas.some((d) => re.test(d));

  let score = 0;
  const reasons: string[] = [];
  const somar = (pts: number, motivo: string) => {
    score += pts;
    reasons.push(motivo);
  };

  // Sinais de engine
  let engine = false;
  const unity =
    temArquivo(/^unityplayer\.dll$/) ||
    (temPasta(/_data$/) && temArquivo(/^(globalgamemanagers|data\.unity3d|maindata)$/));
  if (unity) {
    somar(40, "Unity");
    engine = true;
  } else if (temPasta(/_data$/) && exes.some((e) => pastas.includes(normalizarData(e.relPath)))) {
    somar(30, "pasta _Data do jogo");
    engine = true;
  }
  const unreal =
    (temPasta(/^engine$/) && (temPasta(/^binaries$/) || temArquivo(/\.pak$/))) ||
    temArquivo(/-win(64|gdk)-shipping\.exe$/);
  if (!engine && unreal) {
    somar(40, "Unreal Engine");
    engine = true;
  }
  if (!engine && temArquivo(/^(fna|monogame\.framework|microsoft\.xna\.framework.*)\.dll$/)) {
    somar(35, "FNA/MonoGame/XNA");
    engine = true;
  }
  if (!engine && (temArquivo(/^data\.win$/) || temArquivo(/\.(pck|rpa|rgssad|rgss\dad|wad|vpk|arc|cpk|forge|big)$/) || temPasta(/^renpy$/))) {
    somar(30, "arquivos de dados de jogo");
    engine = true;
  }
  if (!engine && temArquivo(/\.pak$/)) {
    somar(25, "arquivos .pak");
    engine = true;
  }
  if (temArquivo(/^steam_api(64)?\.dll$/) || temArquivo(/^steam_(appid|emu|interfaces)\.(txt|ini)$/)) {
    somar(25, "steam_api");
  }
  const dllsDeJogo = arquivos.filter((f) =>
    /^(d3dx9_\d+|d3dcompiler_\d+|d3d(9|11|12)|dxgi|xinput1_\d|openal32|fmod(ex)?(64)?|fmodstudio|bink2?w(32|64)|binkw32|physx.*|galaxy(64)?|eossdk-win64-shipping|nvngx_dlss|amd_fidelityfx.*|sdl2|libogg.*|vorbis.*)\.dll$/.test(
      f,
    ),
  );
  if (dllsDeJogo.length) somar(Math.min(dllsDeJogo.length * 6, 15), "DLLs de jogo (DirectX/áudio)");

  // Onde está
  if (ancestrais.some((a) => PASTAS_DE_JOGOS.test(a))) somar(20, "dentro de uma pasta de jogos");
  else if (ancestrais.some((a) => /^steamapps$/i.test(a))) somar(30, "biblioteca da Steam");

  // Tamanho
  const gb = p.sizeBytes / 1024 ** 3;
  if (gb >= 2) somar(15, "pasta grande");
  else if (gb >= 0.5) somar(10, "pasta média");
  else if (gb >= 0.1) score += 4;
  else if (p.sizeBytes < 20 * 1024 ** 2) score -= 10;

  // Nome do exe principal parecido com o da pasta
  const principal = exes[0];
  if (principal) {
    const arq = normalizar(nomeSemExtensao(principal.relPath.split(/[\\/]/).pop() ?? ""));
    const pasta = normalizar(limparNomeDoJogo(nomePasta));
    if (arq && pasta && (arq === pasta || (arq.length >= 4 && pasta.includes(arq)) || (pasta.length >= 4 && arq.includes(pasta)))) {
      somar(15, "exe com o nome da pasta");
    }
  }

  // Cara de programa comum
  if (NAO_JOGO.test(nomePasta)) score -= 35;
  if (p.exes.length > 12 && !engine) score -= 15; // muitos exes: pacote de ferramentas

  score = Math.max(0, Math.min(100, Math.round(score)));
  return { score, reasons, exes, suggestedName: limparNomeDoJogo(nomePasta) };
}

/** "Hollow Knight.exe" → "hollow knight_data" (pasta de dados do Unity). */
function normalizarData(relPath: string): string {
  const arq = relPath.split(/[\\/]/).pop() ?? "";
  return `${nomeSemExtensao(arq)}_data`.toLowerCase();
}

export { pastaIgnorada };
