import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from "electron";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { GamePatch, NewGame } from "../shared/types.ts";
import * as store from "./store.ts";
import { escanear } from "./scanner.ts";
import { encerrarAcompanhamento, jogar, rodando } from "./launcher.ts";
import { cancelarVarredura, iniciarVarredura, listarDiscos } from "./full-scan-main.ts";
import { migrarPastaAntiga } from "./migracao.ts";
import icone from "../../build/icon.ico?asset";

app.setName("Covil");
app.setAppUserModelId("local.thiago.covil");
// Pasta de dados alternativa (testes): COVIL_DADOS=C:\algum\lugar (BIBLIOTECA_DADOS ainda vale).
const dadosDeTeste = process.env.COVIL_DADOS || process.env.BIBLIOTECA_DADOS;
if (dadosDeTeste) {
  app.setPath("userData", dadosDeTeste);
} else {
  // Antes era %APPDATA%\Biblioteca: traz a biblioteca para %APPDATA%\Covil na primeira abertura.
  try {
    const r = migrarPastaAntiga(path.join(app.getPath("appData"), "Biblioteca"), app.getPath("userData"));
    if (r === "migrado") console.log("Biblioteca antiga copiada para", app.getPath("userData"));
  } catch (e) {
    console.error("Não deu pra copiar a biblioteca antiga:", e);
  }
}

// media://cover/<arquivo> serve as capas e ícones da pasta de dados.
protocol.registerSchemesAsPrivileged([
  { scheme: "media", privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let janela: BrowserWindow | null = null;

function criarJanela(): void {
  janela = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 760,
    minHeight: 520,
    backgroundColor: "#12161c",
    autoHideMenuBar: true,
    title: "Covil",
    icon: icone,
    webPreferences: {
      preload: path.join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  // Links externos abrem no navegador, nunca dentro do app.
  janela.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void janela.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void janela.loadFile(path.join(__dirname, "../renderer/index.html"));
  }
  janela.on("closed", () => (janela = null));
}

function avisarBiblioteca(): void {
  janela?.webContents.send("library-changed", store.listar());
}

function avisarRodando(): void {
  janela?.webContents.send("running-changed", rodando());
}

async function extrairIcone(id: string, exePath: string): Promise<void> {
  try {
    const img = await app.getFileIcon(exePath, { size: "large" });
    if (img.isEmpty()) return;
    const arquivo = `${id}-icone.png`;
    fs.writeFileSync(path.join(store.coversDir(), arquivo), img.toPNG());
    store.atualizar(id, { icon: arquivo });
  } catch {
    /* sem ícone: a capa mostra as iniciais */
  }
}

function registrarIpc(): void {
  ipcMain.handle("games:list", () => store.listar());
  ipcMain.handle("games:running", () => rodando());

  ipcMain.handle("dialog:exe", async () => {
    const r = await dialog.showOpenDialog(janela!, {
      title: "Escolha o executável do jogo",
      properties: ["openFile"],
      filters: [{ name: "Executáveis", extensions: ["exe"] }],
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });

  ipcMain.handle("dialog:folder", async () => {
    const r = await dialog.showOpenDialog(janela!, {
      title: "Escolha uma pasta",
      properties: ["openDirectory"],
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });

  ipcMain.handle("dialog:image", async () => {
    const r = await dialog.showOpenDialog(janela!, {
      title: "Escolha a imagem da capa",
      properties: ["openFile"],
      filters: [{ name: "Imagens", extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp"] }],
    });
    return r.canceled ? null : (r.filePaths[0] ?? null);
  });

  ipcMain.handle("games:add", async (_e, novos: NewGame[]) => {
    const criados = store.adicionar(novos);
    await Promise.all(criados.map((g) => extrairIcone(g.id, g.exePath)));
    avisarBiblioteca();
    return criados.map((g) => store.obter(g.id));
  });

  ipcMain.handle("games:update", async (_e, id: string, patch: GamePatch) => {
    const antes = store.obter(id).exePath;
    const g = store.atualizar(id, limparPatch(patch));
    if (g.exePath !== antes) await extrairIcone(id, g.exePath);
    avisarBiblioteca();
    return store.obter(id);
  });

  ipcMain.handle("games:cover", (_e, id: string, imagem: string | null) => {
    const g = store.obter(id);
    const antiga = g.cover;
    let nova: string | null = null;
    if (imagem) {
      const ext = path.extname(imagem).toLowerCase() || ".png";
      nova = `${id}-capa-${Date.now()}${ext}`;
      fs.copyFileSync(imagem, path.join(store.coversDir(), nova));
    }
    const atualizado = store.atualizar(id, { cover: nova });
    if (antiga) fs.rm(path.join(store.coversDir(), antiga), { force: true }, () => {});
    avisarBiblioteca();
    return atualizado;
  });

  ipcMain.handle("games:remove", (_e, id: string) => {
    store.remover(id);
    avisarBiblioteca();
  });

  ipcMain.handle("games:scan", async (_e, pasta: string) => {
    const resultado = await escanear(pasta);
    const naBiblioteca = new Set(store.listar().map((g) => g.exePath.toLowerCase()));
    resultado.candidates = resultado.candidates.filter(
      (c) => !c.exes.some((exe) => naBiblioteca.has(exe.toLowerCase())),
    );
    return resultado;
  });

  // ---------- Varredura do computador ----------
  ipcMain.handle("fullscan:drives", () => listarDiscos());

  ipcMain.handle("fullscan:start", (_e, raizes: unknown) => {
    const lista = Array.isArray(raizes) ? raizes.filter((r): r is string => typeof r === "string" && !!r) : [];
    if (!lista.length) return;
    // Jogos que já estão na biblioteca não voltam como sugestão.
    const exes = store.listar().map((g) => g.exePath.toLowerCase());
    const jaTem = (pasta: string) => {
      const prefixo = pasta.toLowerCase().replace(/[\\/]+$/, "") + "\\";
      return exes.some((e) => e.startsWith(prefixo));
    };
    iniciarVarredura(lista, store.listarRecusados(), (ev) => {
      if (ev.type === "candidate" && jaTem(ev.candidate.folder)) return;
      janela?.webContents.send("fullscan:event", ev);
    });
  });

  ipcMain.handle("fullscan:cancel", () => cancelarVarredura());

  ipcMain.handle("fullscan:icon", async (_e, exe: string) => {
    try {
      const img = await app.getFileIcon(exe, { size: "normal" });
      return img.isEmpty() ? null : img.toDataURL();
    } catch {
      return null;
    }
  });

  ipcMain.handle("fullscan:reject", (_e, pastas: unknown) => {
    if (Array.isArray(pastas)) store.recusar(pastas.filter((p): p is string => typeof p === "string"));
    return store.listarRecusados().length;
  });
  ipcMain.handle("fullscan:rejected-count", () => store.listarRecusados().length);
  ipcMain.handle("fullscan:forget-rejected", () => store.esquecerRecusados());

  ipcMain.handle("games:launch", async (_e, id: string) => {
    const game = store.obter(id);
    const r = await jogar(game, avisarRodando, (gid, inicio, fim, contar) => {
      if (contar) store.registrarSessao(gid, inicio, fim);
      avisarBiblioteca();
    });
    if (r.ok) {
      store.marcarInicio(id, new Date());
      avisarBiblioteca();
    }
    return r;
  });

  ipcMain.handle("games:open-folder", (_e, id: string) => {
    const g = store.obter(id);
    shell.showItemInFolder(g.exePath);
  });
}

/** Só os campos editáveis passam do renderer para o arquivo. */
function limparPatch(p: GamePatch): GamePatch {
  const r: GamePatch = {};
  if (typeof p.name === "string" && p.name.trim()) r.name = p.name.trim();
  if (typeof p.exePath === "string" && p.exePath.trim()) r.exePath = p.exePath.trim();
  if (typeof p.workingDir === "string") r.workingDir = p.workingDir.trim();
  if (typeof p.args === "string") r.args = p.args;
  if (typeof p.runAsAdmin === "boolean") r.runAsAdmin = p.runAsAdmin;
  if (typeof p.favorite === "boolean") r.favorite = p.favorite;
  return r;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (janela) {
      if (janela.isMinimized()) janela.restore();
      janela.focus();
    }
  });

  void app.whenReady().then(() => {
    protocol.handle("media", (req) => {
      const url = new URL(req.url);
      const arquivo = path.basename(decodeURIComponent(url.pathname));
      return net.fetch(pathToFileURL(path.join(store.coversDir(), arquivo)).toString());
    });
    registrarIpc();
    criarJanela();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) criarJanela();
    });
  });

  app.on("window-all-closed", () => app.quit());

  // Fechar o launcher com jogo aberto: conta o tempo até agora.
  app.on("before-quit", () => {
    cancelarVarredura();
    const agora = new Date();
    for (const { id, inicio } of encerrarAcompanhamento()) {
      store.registrarSessao(id, inicio, agora);
    }
  });
}
