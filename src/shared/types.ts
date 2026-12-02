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
}

export type NewGame = Pick<Game, "name" | "exePath"> &
  Partial<Pick<Game, "workingDir" | "args" | "runAsAdmin">>;

export type GamePatch = Partial<
  Pick<Game, "name" | "exePath" | "workingDir" | "args" | "runAsAdmin" | "favorite">
>;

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
  onLibraryChanged(cb: (games: Game[]) => void): () => void;
  onRunningChanged(cb: (ids: string[]) => void): () => void;
}
