import { contextBridge, ipcRenderer } from "electron";
import type {
  Achado,
  Chegada,
  CoverBatchEvent,
  FaseDoJogo,
  FullScanEvent,
  Game,
  LauncherApi,
  UpdateState,
  VigiaState,
} from "../shared/types.ts";

const api: LauncherApi = {
  listGames: () => ipcRenderer.invoke("games:list"),
  runningGames: () => ipcRenderer.invoke("games:running"),
  gamePhases: () => ipcRenderer.invoke("games:phases"),
  pickExe: () => ipcRenderer.invoke("dialog:exe"),
  pickFolder: () => ipcRenderer.invoke("dialog:folder"),
  pickImage: () => ipcRenderer.invoke("dialog:image"),
  addGames: (games) => ipcRenderer.invoke("games:add", games),
  updateGame: (id, patch) => ipcRenderer.invoke("games:update", id, patch),
  setCover: (id, imagePath) => ipcRenderer.invoke("games:cover", id, imagePath),
  removeGame: (id) => ipcRenderer.invoke("games:remove", id),
  scanFolder: (folder) => ipcRenderer.invoke("games:scan", folder),
  launch: (id) => ipcRenderer.invoke("games:launch", id),
  openFolder: (id) => ipcRenderer.invoke("games:open-folder", id),
  findUninstaller: (exePath) => ipcRenderer.invoke("uninstall:find", exePath),
  detectLauncher: (exePath, args) => ipcRenderer.invoke("launcher:detect", exePath, args),
  uninstallInfo: (id) => ipcRenderer.invoke("uninstall:info", id),
  uninstall: (id, silent) => ipcRenderer.invoke("uninstall:run", id, silent),
  stopUninstall: (id) => ipcRenderer.invoke("uninstall:stop", id),
  folderSize: (id) => ipcRenderer.invoke("uninstall:folder-size", id),
  trashGameFolder: (id, folder) => ipcRenderer.invoke("uninstall:trash-folder", id, folder),
  deleteGameFolder: (id, folder, typedName) => ipcRenderer.invoke("uninstall:delete-folder", id, folder, typedName),
  onLibraryChanged: (cb) => {
    const fn = (_e: unknown, games: Game[]) => cb(games);
    ipcRenderer.on("library-changed", fn);
    return () => ipcRenderer.removeListener("library-changed", fn);
  },
  listDrives: () => ipcRenderer.invoke("fullscan:drives"),
  startFullScan: (roots) => ipcRenderer.invoke("fullscan:start", roots),
  cancelFullScan: () => ipcRenderer.invoke("fullscan:cancel"),
  onFullScanEvent: (cb) => {
    const fn = (_e: unknown, ev: FullScanEvent) => cb(ev);
    ipcRenderer.on("fullscan:event", fn);
    return () => ipcRenderer.removeListener("fullscan:event", fn);
  },
  exeIcon: (exePath) => ipcRenderer.invoke("fullscan:icon", exePath),
  rejectFolders: (folders) => ipcRenderer.invoke("fullscan:reject", folders),
  rejectedCount: () => ipcRenderer.invoke("fullscan:rejected-count"),
  forgetRejected: () => ipcRenderer.invoke("fullscan:forget-rejected"),
  onRunningChanged: (cb) => {
    const fn = (_e: unknown, ids: string[], phases?: Record<string, FaseDoJogo>) => cb(ids, phases ?? {});
    ipcRenderer.on("running-changed", fn);
    return () => ipcRenderer.removeListener("running-changed", fn);
  },
  searchCovers: (id, query) => ipcRenderer.invoke("covers:search", id, query),
  applyCover: (id, optionId) => ipcRenderer.invoke("covers:apply", id, optionId),
  startCoverBatch: () => ipcRenderer.invoke("covers:batch-start"),
  cancelCoverBatch: () => ipcRenderer.invoke("covers:batch-cancel"),
  onCoverBatchEvent: (cb) => {
    const fn = (_e: unknown, ev: CoverBatchEvent) => cb(ev);
    ipcRenderer.on("covers:batch", fn);
    return () => ipcRenderer.removeListener("covers:batch", fn);
  },
  getSettings: () => ipcRenderer.invoke("settings:get"),
  setSteamGridDbKey: (key) => ipcRenderer.invoke("settings:sgdb-key", key),
  openExternal: (url) => ipcRenderer.invoke("shell:open-external", url),
  setAutoCover: (on) => ipcRenderer.invoke("settings:auto-cover", on),
  setDetectOutside: (on) => ipcRenderer.invoke("settings:detect-outside", on),
  setOnlyMatchTime: (on) => ipcRenderer.invoke("settings:only-match", on),
  setMinimizeToTray: (on) => ipcRenderer.invoke("settings:tray", on),
  onAutoCovers: (cb) => {
    const fn = (_e: unknown, names: string[]) => cb(names);
    ipcRenderer.on("covers:auto", fn);
    return () => ipcRenderer.removeListener("covers:auto", fn);
  },
  getStartup: () => ipcRenderer.invoke("startup:get"),
  setStartup: (on, minimized) => ipcRenderer.invoke("startup:set", on, minimized),
  getWatch: () => ipcRenderer.invoke("vigia:get"),
  setWatchOn: (on) => ipcRenderer.invoke("vigia:set-on", on),
  addWatchFolder: (folder) => ipcRenderer.invoke("vigia:add-folder", folder),
  removeWatchFolder: (folder) => ipcRenderer.invoke("vigia:remove-folder", folder),
  checkWatchNow: () => ipcRenderer.invoke("vigia:check"),
  onWatchState: (cb) => {
    const fn = (_e: unknown, s: VigiaState) => cb(s);
    ipcRenderer.on("vigia:state", fn);
    return () => ipcRenderer.removeListener("vigia:state", fn);
  },
  listFinds: () => ipcRenderer.invoke("vigia:finds"),
  importFinds: (items) => ipcRenderer.invoke("vigia:import", items),
  rejectFinds: (keys) => ipcRenderer.invoke("vigia:reject", keys),
  onFindsChanged: (cb) => {
    const fn = (_e: unknown, finds: Achado[]) => cb(finds);
    ipcRenderer.on("vigia:achados", fn);
    return () => ipcRenderer.removeListener("vigia:achados", fn);
  },
  onArrivals: (cb) => {
    const fn = (_e: unknown, games: Chegada[]) => cb(games);
    ipcRenderer.on("vigia:chegaram", fn);
    return () => ipcRenderer.removeListener("vigia:chegaram", fn);
  },
  updateState: () => ipcRenderer.invoke("update:get"),
  onUpdateState: (cb) => {
    const fn = (_e: unknown, s: UpdateState) => cb(s);
    ipcRenderer.on("update:state", fn);
    return () => ipcRenderer.removeListener("update:state", fn);
  },
  downloadUpdate: () => ipcRenderer.invoke("update:download"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
};

contextBridge.exposeInMainWorld("launcher", api);
