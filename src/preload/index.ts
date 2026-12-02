import { contextBridge, ipcRenderer } from "electron";
import type { Game, LauncherApi } from "../shared/types.ts";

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
  onLibraryChanged: (cb) => {
    const fn = (_e: unknown, games: Game[]) => cb(games);
    ipcRenderer.on("library-changed", fn);
    return () => ipcRenderer.removeListener("library-changed", fn);
  },
  onRunningChanged: (cb) => {
    const fn = (_e: unknown, ids: string[]) => cb(ids);
    ipcRenderer.on("running-changed", fn);
    return () => ipcRenderer.removeListener("running-changed", fn);
  },
};

contextBridge.exposeInMainWorld("launcher", api);
