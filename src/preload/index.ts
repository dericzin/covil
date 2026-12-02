import { contextBridge, ipcRenderer } from "electron";
import type { FullScanEvent, Game, LauncherApi, UpdateState } from "../shared/types.ts";

const api: LauncherApi = {
  listGames: () => ipcRenderer.invoke("games:list"),
  runningGames: () => ipcRenderer.invoke("games:running"),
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
    const fn = (_e: unknown, ids: string[]) => cb(ids);
    ipcRenderer.on("running-changed", fn);
    return () => ipcRenderer.removeListener("running-changed", fn);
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
