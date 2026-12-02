export interface Game {
  id: string;
  name: string;
  exePath: string;
  /** Pasta de trabalho ao abrir o jogo. Padrão: a pasta do .exe. */
  workingDir: string;
  args: string;
  runAsAdmin: boolean;
  favorite: boolean;
  /** Nome do arquivo de capa na pasta de capas (imagem escolhida pelo usuário). */
  cover: string | null;
  /** Nome do arquivo do ícone extraído do .exe (capa padrão). */
  icon: string | null;
  addedAt: string;
  lastPlayedAt: string | null;
  playSeconds: number;
  /**
   * Desinstalador que veio com o jogo (unins000.exe, Uninstall.exe...). null: não achado.
   * Ausente nas bibliotecas antigas: o Covil procura ao abrir.
   */
  uninstallerPath?: string | null;
  /**
   * Jogo que só abre pelo launcher da loja (LoL pelo Riot Client etc.). null: abre
   * o .exe direto. Ausente nas bibliotecas antigas: o Covil confere ao abrir.
   */
  launchVia?: LaunchVia | null;
}

/** Como abrir um jogo pelo launcher dele (ver src/shared/launcher-rules.ts). */
export interface LaunchVia {
  kind: "riot" | "epic" | "steam";
  /** Executável do launcher (Riot) ou endereço (steam://, com.epicgames.launcher://). */
  target: string;
  args: string;
  /** Pasta do jogo: o tempo conta enquanto algum processo dela estiver aberto. */
  watchDir: string;
  /** Nome do jogo na loja. */
  name: string;
}

export type NewGame = Pick<Game, "name" | "exePath"> &
  Partial<Pick<Game, "workingDir" | "args" | "runAsAdmin">>;

export type GamePatch = Partial<
  Pick<Game, "name" | "exePath" | "workingDir" | "args" | "runAsAdmin" | "favorite" | "uninstallerPath">
> & {
  /** true: abre pelo launcher achado para o .exe; false: abre o .exe direto. */
  useLauncher?: boolean;
};

/** O que a tela precisa para perguntar antes de desinstalar. */
export interface UninstallInfo {
  /** null: nenhum desinstalador achado. */
  uninstaller: string | null;
  /** Pasta que o desinstalador vai apagar. */
  folder: string;
  /** Inno ou NSIS: dá para rodar sem janelas. */
  silentAvailable: boolean;
  /** Jogo aberto: não dá para desinstalar agora. */
  running: boolean;
}

export type UninstallResult =
  | { status: "removido"; sobrouPasta: boolean }
  | { status: "continua"; cancelouAdmin: boolean }
  | { status: "erro"; error: string };

export interface ScanCandidate {
  /** Pasta do jogo (primeiro nível dentro da pasta escaneada). */
  folder: string;
  suggestedName: string;
  /** Executáveis encontrados, o mais provável primeiro. */
  exes: string[];
}

export interface ScanResult {
  root: string;
  candidates: ScanCandidate[];
}

/** Disco fixo que pode ser varrido. */
export interface DriveInfo {
  /** "C:\" */
  root: string;
  label: string;
  sizeBytes: number;
  freeBytes: number;
  /** Disco onde está o Windows. */
  system: boolean;
}

/** Jogo provável achado na varredura do computador. */
export interface FullScanCandidate {
  /** Pasta do jogo. */
  folder: string;
  suggestedName: string;
  /** Executáveis (caminho completo), o mais provável primeiro. */
  exes: string[];
  /** 0 a 100: quanto parece ser jogo. */
  score: number;
  /** Por que parece jogo ("Unity", "steam_api"...). */
  reasons: string[];
  sizeBytes: number;
}

export type FullScanEvent =
  | { type: "progress"; dir: string; dirs: number; found: number }
  | { type: "candidate"; candidate: FullScanCandidate }
  | { type: "done"; canceled: boolean; dirs: number; found: number; ms: number; error?: string };

/** Atualização do próprio Covil (ver src/main/updater.ts). */
export type UpdateState =
  | { fase: "nada" }
  | { fase: "disponivel"; versao: string }
  | { fase: "baixando"; versao: string; pct: number }
  | { fase: "pronta"; versao: string }
  | { fase: "erro"; versao: string; mensagem: string };

export interface LauncherApi {
  listGames(): Promise<Game[]>;
  runningGames(): Promise<string[]>;
  pickExe(): Promise<string | null>;
  pickFolder(): Promise<string | null>;
  pickImage(): Promise<string | null>;
  addGames(games: NewGame[]): Promise<Game[]>;
  updateGame(id: string, patch: GamePatch): Promise<Game>;
  setCover(id: string, imagePath: string | null): Promise<Game>;
  removeGame(id: string): Promise<void>;
  scanFolder(folder: string): Promise<ScanResult>;
  launch(id: string): Promise<{ ok: true } | { ok: false; error: string }>;
  openFolder(id: string): Promise<void>;
  // Desinstalar com o desinstalador do jogo
  findUninstaller(exePath: string): Promise<string | null>;
  /** Launcher que este .exe precisa (Riot Client, Epic, Steam), se algum. */
  detectLauncher(exePath: string, args: string): Promise<LaunchVia | null>;
  uninstallInfo(id: string): Promise<UninstallInfo>;
  uninstall(id: string, silent: boolean): Promise<UninstallResult>;
  onLibraryChanged(cb: (games: Game[]) => void): () => void;
  // Varredura do computador
  listDrives(): Promise<DriveInfo[]>;
  startFullScan(roots: string[]): Promise<void>;
  cancelFullScan(): Promise<void>;
  onFullScanEvent(cb: (ev: FullScanEvent) => void): () => void;
  exeIcon(exePath: string): Promise<string | null>;
  rejectFolders(folders: string[]): Promise<number>;
  rejectedCount(): Promise<number>;
  forgetRejected(): Promise<void>;
  onRunningChanged(cb: (ids: string[]) => void): () => void;
  // Atualização do Covil
  updateState(): Promise<UpdateState>;
  onUpdateState(cb: (s: UpdateState) => void): () => void;
  downloadUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
}
