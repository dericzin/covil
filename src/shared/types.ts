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

/** Jogo em que só a partida conta (LoL): no cliente (lobby, fila...) ou em partida. */
export type FaseDoJogo = "cliente" | "partida";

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
  /** Jogo de loja (Steam, Riot, Epic): quem desinstala é a loja. Ganha do `uninstaller`. */
  store: StoreUninstall | null;
  /** Sem loja nem desinstalador: dá para apagar a `folder`? Se não, o motivo. */
  deleteFolder: { allowed: true } | { allowed: false; reason: string } | null;
}

export type DeleteFolderResult =
  | { status: "removido" }
  /** A Lixeira não aceitou: só apaga de vez com uma segunda confirmação. */
  | { status: "lixeiraRecusou"; error: string }
  | { status: "erro"; error: string };

/** Desinstalação pela loja (ver src/shared/store-uninstall-rules.ts). */
export interface StoreUninstall {
  kind: "steam" | "riot" | "epic";
  /** "Steam (appid 1623730)" */
  label: string;
  /** steam://uninstall/<appid>, RiotClientServices.exe ou EpicGamesLauncher.exe. */
  target: string;
  args: string[];
  /** Pasta do jogo. */
  folder: string;
  /** Arquivo que some quando a loja desinstala (appmanifest da Steam), ou null. */
  marker: string | null;
  /** Nome do jogo na loja. */
  name: string;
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

/** De onde veio uma capa achada na busca (ver src/main/covers.ts). */
export type CoverSource = "steam-local" | "pasta" | "steamgriddb" | "steam";

/** Uma opção de capa para o usuário escolher. */
export interface CoverOption {
  /** Identificador opaco: o processo principal sabe de onde baixar. */
  id: string;
  source: CoverSource;
  /** Nome do jogo na fonte ("Hollow Knight" na Steam). */
  title: string;
  /** Miniatura para a grade (https, ou data: para arquivo do PC). */
  preview: string;
}

export interface CoverSearchResult {
  /** Nome usado na busca, já limpo. */
  query: string;
  options: CoverOption[];
  /** Fontes que falharam (sem internet, chave recusada...), em texto para a tela. */
  warnings: string[];
}

export type CoverBatchEvent =
  | { type: "progress"; done: number; total: number; name: string; found: number }
  | { type: "done"; canceled: boolean; total: number; found: number; missing: string[] };

export interface Settings {
  /** Há chave da SteamGridDB salva (a chave nunca volta para a tela). */
  steamGridDbKey: boolean;
  /** Buscar a capa sozinho ao adicionar um jogo (ligado por padrão). */
  autoCover: boolean;
  /** Perceber jogo aberto por fora do Covil (pela Steam, atalho...) e contar o tempo. */
  detectOutside: boolean;
  /** LoL: contar só a partida, não o tempo no cliente (lobby, fila, seleção de campeão). */
  onlyMatchTime: boolean;
  /** Minimizar para a bandeja do Windows, a setinha (desligado por padrão). */
  minimizeToTray: boolean;
}

/** "Abrir o Covil quando o Windows iniciar", lido do registro do Windows. */
export interface StartupState {
  /** false no `npm run dev` (apontaria para o electron.exe de desenvolvimento). */
  disponivel: boolean;
  ligado: boolean;
  /** O atalho abre o Covil minimizado (na barra de tarefas ou na bandeja). */
  minimizado: boolean;
  /** A entrada existe, mas foi desativada no Gerenciador de Tarefas. */
  desativadoNoWindows: boolean;
  /** Há uma entrada do Covil apontando para outra pasta (instalação antiga). */
  outroCaminho: boolean;
}

/** De onde veio um jogo achado pela vigia de jogos novos. */
export type FonteDaVigia = "pasta" | "steam" | "epic" | "riot";

/** Jogo novo duvidoso: não entrou sozinho, espera o usuário decidir. */
export interface Achado {
  /** Identificador estável ("pasta:d:\jogos\x", "steam:123"). */
  key: string;
  folder: string;
  name: string;
  /** Executáveis (caminho completo), o mais provável primeiro. */
  exes: string[];
  score: number;
  reasons: string[];
  sizeBytes: number;
  source: FonteDaVigia;
  /** ISO */
  foundAt: string;
}

/** "Jogos novos no Covil": vigia das pastas de jogos e das lojas. */
export interface VigiaState {
  ligada: boolean;
  /** Pastas de jogos vigiadas (D:\Jogos, Repacks...). */
  pastas: string[];
  /** Pastas onde a biblioteca já tem jogos e que ainda não são vigiadas. */
  sugeridas: string[];
  /** Lojas achadas neste PC. */
  lojas: { steam: boolean; epic: boolean; riot: boolean };
  conferindo: boolean;
  /** ISO da última conferida, ou null. */
  ultima: string | null;
}

/** Jogo que a vigia pôs sozinha no Covil. */
export interface Chegada {
  id: string;
  name: string;
}

export interface LauncherApi {
  listGames(): Promise<Game[]>;
  runningGames(): Promise<string[]>;
  /** Fase dos jogos abertos em que só a partida conta (LoL). */
  gamePhases(): Promise<Record<string, FaseDoJogo>>;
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
  /** Para de esperar a desinstalação ("Cancelei na Steam"). */
  stopUninstall(id: string): Promise<void>;
  // Jogo sem desinstalador: apagar a pasta dele
  folderSize(id: string): Promise<number | null>;
  /** Manda a pasta para a Lixeira. `folder` é a que a tela mostrou. */
  trashGameFolder(id: string, folder: string): Promise<DeleteFolderResult>;
  /** Apaga de vez; só depois de a Lixeira recusar, com o nome do jogo digitado. */
  deleteGameFolder(id: string, folder: string, typedName: string): Promise<DeleteFolderResult>;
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
  onRunningChanged(cb: (ids: string[], phases: Record<string, FaseDoJogo>) => void): () => void;
  // Capas
  searchCovers(id: string, query?: string): Promise<CoverSearchResult>;
  /** Baixa (ou copia) a opção escolhida para covers\ e liga ao jogo. */
  applyCover(id: string, optionId: string): Promise<{ ok: true } | { ok: false; error: string }>;
  startCoverBatch(): Promise<void>;
  cancelCoverBatch(): Promise<void>;
  onCoverBatchEvent(cb: (ev: CoverBatchEvent) => void): () => void;
  getSettings(): Promise<Settings>;
  /** Chave vazia apaga. Devolve erro se a SteamGridDB recusar a chave. */
  setSteamGridDbKey(key: string): Promise<{ ok: true } | { ok: false; error: string }>;
  openExternal(url: string): Promise<void>;
  setAutoCover(on: boolean): Promise<void>;
  setDetectOutside(on: boolean): Promise<void>;
  setOnlyMatchTime(on: boolean): Promise<void>;
  setMinimizeToTray(on: boolean): Promise<void>;
  /** Capas aplicadas sozinhas ao adicionar jogos (nomes dos jogos). */
  onAutoCovers(cb: (names: string[]) => void): () => void;
  getStartup(): Promise<StartupState>;
  setStartup(on: boolean, minimized: boolean): Promise<StartupState>;
  // Jogos novos (vigia)
  getWatch(): Promise<VigiaState>;
  setWatchOn(on: boolean): Promise<VigiaState>;
  addWatchFolder(folder: string): Promise<VigiaState>;
  removeWatchFolder(folder: string): Promise<VigiaState>;
  /** Confere agora (sem esperar o intervalo). */
  checkWatchNow(): Promise<void>;
  onWatchState(cb: (s: VigiaState) => void): () => void;
  listFinds(): Promise<Achado[]>;
  /** Põe os achados no Covil com o nome e o .exe escolhidos. Devolve quantos entraram. */
  importFinds(items: { key: string; name: string; exePath: string }[]): Promise<number>;
  /** "Não é jogo": some da lista e a pasta não volta. */
  rejectFinds(keys: string[]): Promise<void>;
  onFindsChanged(cb: (finds: Achado[]) => void): () => void;
  /** Jogos que entraram sozinhos (para o aviso com Desfazer). */
  onArrivals(cb: (games: Chegada[]) => void): () => void;
  // Atualização do Covil
  updateState(): Promise<UpdateState>;
  onUpdateState(cb: (s: UpdateState) => void): () => void;
  downloadUpdate(): Promise<void>;
  installUpdate(): Promise<void>;
}
