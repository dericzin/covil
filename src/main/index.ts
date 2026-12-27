import { app, BrowserWindow, dialog, ipcMain, net, protocol, shell } from "electron";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { CoverBatchEvent, DeleteFolderResult, Game, GamePatch, NewGame, Settings, StoreUninstall, UninstallInfo, UninstallResult } from "../shared/types.ts";
import { argumentosSilenciosos, pastaDoJogo, tipoDeDesinstalador } from "../shared/uninstall-rules.ts";
import { pastaParaApagar, type PodeApagar } from "../shared/delete-folder-rules.ts";
import { conferirPasta, tamanhoDaPasta } from "./delete-folder.ts";
import * as store from "./store.ts";
import { escanear } from "./scanner.ts";
import {
  adotar,
  encerrarAcompanhamento,
  fases,
  jogar,
  jogoAberto,
  nomesDosProcessos,
  pastaVigiada,
  rodando,
  type FimDeSessao,
  type Partidas,
} from "./launcher.ts";
import { iniciarDetector, type Detector } from "./detector.ts";
import { criarListaContinua, type ListaContinua } from "./processos.ts";
import { inicioDaSessao } from "../shared/detectar-rules.ts";
import { acharDesinstalador } from "./uninstall-finder.ts";
import { detectarLauncher, relocarJogoRiot } from "./launcher-detect.ts";
import {
  abrirDesinstalador,
  acompanharDesinstalacao,
  acompanharLoja,
  comTrava,
  desinstalando,
  deveParar,
  pedirParada,
} from "./uninstaller.ts";
import { desinstalacaoPelaLoja } from "./store-uninstall.ts";
import { NOME_DO_LAUNCHER, exesDaPartida } from "../shared/launcher-rules.ts";
import { cancelarVarredura, iniciarVarredura, listarDiscos } from "./full-scan-main.ts";
import { migrarPastaAntiga } from "./migracao.ts";
import { baixarAtualizacao, estadoDaAtualizacao, iniciarAtualizador, instalarAtualizacao } from "./updater.ts";
import {
  aplicarOpcao,
  buscarCapaAoAdicionar,
  buscarCapas,
  cancelarCapaAoAdicionar,
  cancelarLote,
  capasParaTodos,
  configurarCapaAoAdicionar,
  loteRodando,
  testarChaveSteamGridDb,
} from "./covers.ts";
import {
  bandejaLigada,
  capaAoAdicionar,
  chaveSteamGridDb,
  detectarLigado,
  gravarBandejaLigada,
  gravarCapaAoAdicionar,
  gravarChaveSteamGridDb,
  gravarDetectarLigado,
  gravarSoPartidaLigado,
  soPartidaLigado,
  pastasVigiadas,
} from "./settings.ts";
import { chaveSteamGridDbValida } from "../shared/cover-rules.ts";
import { gravarInicializacao, lerInicializacao } from "./startup.ts";
import { abertoEscondido } from "../shared/startup-rules.ts";
import { ligarBandeja, mostrarJanela, naBandeja } from "./bandeja.ts";
import { iniciarVigia, pararVigia } from "./vigia-main.ts";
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

function criarJanela(escondido = false): void {
  janela = new BrowserWindow({
    // Aberto pelo Windows com "Começar minimizado": nasce escondido e vai
    // direto para a barra de tarefas (ou fica só na bandeja), sem roubar o foco.
    show: !escondido,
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
  // Com a opção ligada, minimizar tira a janela da barra: fica só na bandeja.
  janela.on("minimize", () => {
    if (naBandeja()) janela?.hide();
  });
  if (escondido && !naBandeja()) {
    const j = janela;
    // minimize() numa janela escondida usa SW_SHOWMINIMIZED, que rouba o foco.
    // Mostra sem ativar (transparente, para não piscar) e aí minimiza.
    j.once("ready-to-show", () => {
      j.setOpacity(0);
      j.showInactive();
      j.minimize();
      j.setOpacity(1);
    });
  }
  janela.on("closed", () => (janela = null));
}

function aplicarBandeja(): void {
  ligarBandeja(bandejaLigada(), icone, () => mostrarJanela(janela));
}

function avisarBiblioteca(): void {
  janela?.webContents.send("library-changed", store.listar());
}

function avisarRodando(): void {
  janela?.webContents.send("running-changed", rodando(), fases());
}

const fimDeSessao: FimDeSessao = (id, inicio, fim, contar) => {
  if (contar) store.registrarSessao(id, inicio, fim);
  avisarBiblioteca();
  // Detector desligado com jogo percebido aberto: a lista ficou só para ele.
  if (!detector && !rodando().length) {
    listaContinua?.fechar();
    listaContinua = null;
  }
};

// ---------- Jogo aberto por fora do Covil ----------
// O detector olha os processos de tempos em tempos (num PowerShell que fica
// aberto, para não pesar) e, achando um jogo da biblioteca, o launcher.ts
// passa a acompanhar como se tivesse sido aberto pelo "Jogar".

let detector: Detector | null = null;
let listaContinua: ListaContinua | null = null;

function ligarDetector(): void {
  if (detector) return;
  const lista = (listaContinua ??= criarListaContinua());
  detector = iniciarDetector({
    alvos: () =>
      store
        .listar()
        .filter((g) => !desinstalando(g.id))
        .map((g) => ({ id: g.id, pasta: pastaVigiada(g) ?? "" }))
        .filter((a) => !!a.pasta),
    ocupados: rodando,
    listar: () => lista.listar(),
    aoAchar: (id, achado) => {
      let game;
      try {
        game = store.obter(id);
      } catch {
        return; // removido no meio
      }
      const inicio = new Date(inicioDaSessao(achado.inicio, Date.now()));
      const partidas = partidasDo(game);
      if (adotar(game, inicio, achado.pids, avisarRodando, fimDeSessao, () => lista.listar(), partidas)) {
        // LoL: "jogado por último" só quando a partida começa (no cliente ainda não é jogar).
        if (!partidas) store.marcarInicio(id, inicio);
        avisarBiblioteca();
      }
    },
  });
}

/**
 * LoL com "Contar só a partida" ligado: o tempo no cliente (lobby, fila,
 * seleção de campeão) não conta. null: o jogo conta inteiro.
 */
function partidasDo(game: Game): Partidas | null {
  const exes = soPartidaLigado() ? exesDaPartida(game.launchVia) : null;
  if (!exes) return null;
  return {
    exes,
    // Lista no PowerShell que fica aberto: o cliente pode ficar horas no lobby.
    listar: () => (listaContinua ??= criarListaContinua()).listar(),
    aoComecar: (inicio) => {
      try {
        store.marcarInicio(game.id, inicio);
      } catch {
        return; // removido no meio
      }
      avisarBiblioteca();
    },
  };
}

function desligarDetector(): void {
  detector?.parar();
  detector = null;
  // Sessões percebidas que ainda estão abertas usam a lista: só fecha sem nenhuma.
  if (!rodando().length) {
    listaContinua?.fechar();
    listaContinua = null;
  }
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
  ipcMain.handle("games:phases", () => fases());

  ipcMain.handle("update:get", () => estadoDaAtualizacao());
  ipcMain.handle("update:download", () => baixarAtualizacao());
  ipcMain.handle("update:install", () => instalarAtualizacao());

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

  ipcMain.handle("games:add", (_e, novos: NewGame[]) => adicionarJogos(novos));

  ipcMain.handle("games:update", async (_e, id: string, patch: GamePatch) => {
    const anterior = store.obter(id);
    const antes = anterior.exePath;
    const argsAntes = anterior.args;
    const { useLauncher, ...limpo } = limparPatch(patch);
    const g = store.atualizar(id, limpo);
    // Launcher: o que a tela pediu, ou de novo se trocou o .exe/argumentos.
    if (useLauncher === false) store.atualizar(id, { launchVia: null });
    else if (useLauncher === true || g.exePath !== antes || g.args !== argsAntes) {
      const via = detectarLauncher(g.exePath, g.args);
      // Quem tinha desligado e só mexeu nos argumentos continua desligado.
      if (useLauncher === true || g.exePath !== antes || anterior.launchVia !== null) {
        store.atualizar(id, { launchVia: via });
      }
    }
    if (g.exePath !== antes) {
      // Trocou o .exe sem dizer o desinstalador: procura de novo.
      if (!("uninstallerPath" in limpo)) store.atualizar(id, { uninstallerPath: acharDesinstalador(g.exePath) });
      await extrairIcone(id, g.exePath);
    }
    avisarBiblioteca();
    return store.obter(id);
  });

  ipcMain.handle("games:cover", (_e, id: string, imagem: string | null) => {
    let nova: string | null = null;
    if (imagem) {
      const ext = path.extname(imagem).toLowerCase() || ".png";
      nova = `${id}-capa-${Date.now()}${ext}`;
      fs.copyFileSync(imagem, path.join(store.coversDir(), nova));
    }
    return trocarCapa(id, nova);
  });

  // ---------- Capas da internet e do PC ----------
  ipcMain.handle("covers:search", (_e, id: string, consulta: unknown) =>
    buscarCapas(store.obter(id), typeof consulta === "string" ? consulta : undefined),
  );

  ipcMain.handle("covers:apply", async (_e, id: string, opcao: unknown) => {
    store.obter(id);
    if (typeof opcao !== "string") return { ok: false, error: "Opção inválida." };
    const r = await aplicarOpcao(id, opcao, store.coversDir());
    if (!r.ok) return r;
    trocarCapa(id, r.arquivo);
    return { ok: true };
  });

  ipcMain.handle("covers:batch-start", () => {
    if (loteRodando()) return;
    const semCapa = store.listar().filter((g) => !g.cover);
    const total = semCapa.length;
    const enviar = (ev: CoverBatchEvent) => janela?.webContents.send("covers:batch", ev);
    void capasParaTodos(
      semCapa,
      store.coversDir(),
      (id, arquivo) => {
        // Capa escolhida à mão enquanto o lote rodava ganha: descarta a automática.
        let atual: Game | null = null;
        try {
          atual = store.obter(id);
        } catch {
          /* removido no meio */
        }
        if (!atual || atual.cover) {
          fs.rm(path.join(store.coversDir(), arquivo), { force: true }, () => {});
          return;
        }
        trocarCapa(id, arquivo);
      },
      (done, name, found) => enviar({ type: "progress", done, total, name, found }),
    ).then((r) => enviar({ type: "done", canceled: r.canceled, total, found: r.found, missing: r.missing }));
  });

  ipcMain.handle("covers:batch-cancel", () => cancelarLote());

  ipcMain.handle(
    "settings:get",
    (): Settings => ({
      steamGridDbKey: !!chaveSteamGridDb(),
      autoCover: capaAoAdicionar(),
      detectOutside: detectarLigado(),
      onlyMatchTime: soPartidaLigado(),
      minimizeToTray: bandejaLigada(),
    }),
  );

  ipcMain.handle("settings:tray", (_e, ligado: unknown) => {
    if (typeof ligado !== "boolean") return;
    gravarBandejaLigada(ligado);
    aplicarBandeja();
  });

  ipcMain.handle("settings:only-match", (_e, ligado: unknown) => {
    // Vale a partir da próxima vez que o jogo abrir.
    if (typeof ligado === "boolean") gravarSoPartidaLigado(ligado);
  });

  ipcMain.handle("settings:detect-outside", (_e, ligado: unknown) => {
    if (typeof ligado !== "boolean") return;
    gravarDetectarLigado(ligado);
    if (ligado) ligarDetector();
    else desligarDetector();
  });

  ipcMain.handle("settings:auto-cover", (_e, ligado: unknown) => {
    if (typeof ligado === "boolean") gravarCapaAoAdicionar(ligado);
  });

  ipcMain.handle("settings:sgdb-key", async (_e, chave: unknown) => {
    const k = typeof chave === "string" ? chave.trim() : "";
    if (!k) {
      gravarChaveSteamGridDb(null);
      return { ok: true };
    }
    if (!chaveSteamGridDbValida(k)) {
      return { ok: false, error: "Essa não parece uma chave da SteamGridDB (são 32 letras e números)." };
    }
    const r = await testarChaveSteamGridDb(k);
    if (r.ok) gravarChaveSteamGridDb(k);
    return r;
  });

  ipcMain.handle("startup:get", () => lerInicializacao());
  ipcMain.handle("startup:set", (_e, ligado: unknown, minimizado: unknown) =>
    gravarInicializacao(ligado === true, minimizado !== false),
  );

  ipcMain.handle("shell:open-external", (_e, url: unknown) => {
    if (typeof url === "string" && /^https:\/\/(www\.)?steamgriddb\.com\//i.test(url)) void shell.openExternal(url);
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

  // ---------- Desinstalar com o desinstalador do jogo ----------
  ipcMain.handle("uninstall:find", (_e, exe: unknown) =>
    typeof exe === "string" && exe.trim() ? acharDesinstalador(exe.trim()) : null,
  );

  ipcMain.handle("launcher:detect", (_e, exe: unknown, args: unknown) =>
    typeof exe === "string" && exe.trim()
      ? detectarLauncher(exe.trim(), typeof args === "string" ? args : "")
      : null,
  );

  ipcMain.handle("uninstall:info",(_e, id: string) => infoDeDesinstalacao(store.obter(id)));

  ipcMain.handle("uninstall:run", async (_e, id: string, silencioso: unknown): Promise<UninstallResult> => {
    if (desinstalando(id)) return { status: "erro", error: "Esse jogo já tá sendo desinstalado." };
    return comTrava(id, async () => {
      const game = store.obter(id);
      const info = await infoDeDesinstalacao(game);
      if (info.store) {
        if (info.running) return { status: "erro", error: "O jogo tá aberto. Fecha ele antes de desinstalar." };
        return desinstalarPelaLoja(game, info.store);
      }
      if (!info.uninstaller) {
        return { status: "erro", error: "Esse jogo não tem desinstalador. Abre o Desinstalar de novo." };
      }
      if (info.running) {
        return { status: "erro", error: "O jogo tá aberto. Fecha ele antes de desinstalar." };
      }
      const args = silencioso === true ? (argumentosSilenciosos(tipoDeDesinstalador(info.uninstaller)) ?? []) : [];
      let saida: Promise<{ cancelouAdmin: boolean }>;
      try {
        saida = abrirDesinstalador(info.uninstaller, args);
        // Erro ao abrir aparece logo; espera um instante para não confundir com "continua lá".
        await Promise.race([saida, new Promise((r) => setTimeout(r, 300))]);
      } catch (e) {
        return { status: "erro", error: `Não deu pra abrir o desinstalador (${(e as Error).message}).` };
      }
      try {
        return await acompanharDesinstalacao({
          exePath: game.exePath,
          pasta: info.folder,
          desinstalador: info.uninstaller,
          saida,
          nomesDosProcessos,
        });
      } catch (e) {
        return { status: "erro", error: `Não deu pra abrir o desinstalador (${(e as Error).message}).` };
      }
    });
  });

  // "Cancelei na Steam": para de esperar a loja (ou o desinstalador).
  ipcMain.handle("uninstall:stop", (_e, id: string) => pedirParada(id));

  // ---------- Jogo sem desinstalador: a pasta vai para a Lixeira ----------
  ipcMain.handle("uninstall:folder-size", async (_e, id: string) => {
    const info = await infoDeDesinstalacao(store.obter(id));
    return info.deleteFolder?.allowed ? tamanhoDaPasta(info.folder) : null;
  });

  ipcMain.handle("uninstall:trash-folder", (_e, id: string, pasta: unknown) =>
    apagarPastaDoJogo(id, pasta, async (folder) => {
      try {
        await shell.trashItem(folder);
      } catch {
        recusadasPelaLixeira.set(id, folder);
        return {
          status: "lixeiraRecusou",
          error: "A Lixeira não aceitou a pasta (grande demais, disco sem Lixeira ou arquivo em uso).",
        };
      }
      return { status: "removido" };
    }),
  );

  ipcMain.handle("uninstall:delete-folder", (_e, id: string, pasta: unknown, nome: unknown) =>
    apagarPastaDoJogo(id, pasta, async (folder) => {
      if (recusadasPelaLixeira.get(id) !== folder) {
        return { status: "erro", error: "Primeiro tenta a Lixeira." };
      }
      if (typeof nome !== "string" || !mesmoTexto(nome, store.obter(id).name)) {
        return { status: "erro", error: "O nome digitado não bate com o do jogo." };
      }
      try {
        await fs.promises.rm(folder, { recursive: true, force: true, maxRetries: 2 });
      } catch (e) {
        return {
          status: "erro",
          error: `Não deu pra apagar tudo (${(e as Error).message}). Pode ter sobrado parte da pasta.`,
        };
      }
      recusadasPelaLixeira.delete(id);
      return { status: "removido" };
    }),
  );

  ipcMain.handle("games:launch", async (_e, id: string) => {
    if (desinstalando(id)) return { ok: false, error: "Esse jogo tá sendo desinstalado." };
    let game = store.obter(id);
    // Jogo da Riot movido de pasta (ex.: de C: para D:): segue para a pasta nova.
    const relocado = relocarJogoRiot(game);
    if (relocado) {
      game = store.atualizar(id, relocado);
      avisarBiblioteca();
    }
    // Nunca conferido, ou o Riot Client mudou de lugar: confere agora.
    const via = game.launchVia;
    if (via === undefined || (via && via.kind === "riot" && !fs.existsSync(via.target))) {
      game = store.atualizar(id, { launchVia: detectarLauncher(game.exePath, game.args) });
      avisarBiblioteca();
    }
    const partidas = partidasDo(game);
    const r = await jogar(game, avisarRodando, fimDeSessao, partidas);
    if (r.ok && !partidas) {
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

/** Põe no Covil com ícone do .exe e capa automática (em segundo plano). */
async function adicionarJogos(novos: NewGame[]): Promise<Game[]> {
  const criados = store.adicionar(novos);
  await Promise.all(criados.map((g) => extrairIcone(g.id, g.exePath)));
  avisarBiblioteca();
  // Capa certa em segundo plano: a importação não espera por ela.
  if (criados.length && capaAoAdicionar()) buscarCapaAoAdicionar(criados.map((g) => g.id));
  return criados.map((g) => store.obter(g.id));
}

/** Liga a capa nova ao jogo e apaga a antiga (null volta para o ícone). */
function trocarCapa(id: string, nova: string | null): Game {
  const antiga = store.obter(id).cover;
  const atualizado = store.atualizar(id, { cover: nova });
  if (antiga && antiga !== nova) fs.rm(path.join(store.coversDir(), antiga), { force: true }, () => {});
  avisarBiblioteca();
  return atualizado;
}

/**
 * Desinstalador salvo (se ainda existe) ou um achado agora; a pasta que ele
 * cuida; e se o jogo está aberto.
 */
async function infoDeDesinstalacao(game: Game): Promise<UninstallInfo> {
  let des = game.uninstallerPath ?? null;
  if (!des || !fs.existsSync(des)) {
    const achado = acharDesinstalador(game.exePath);
    if (achado !== (game.uninstallerPath ?? null)) {
      store.atualizar(game.id, { uninstallerPath: achado });
      avisarBiblioteca();
    }
    des = achado;
  }
  // Jogo de loja (Steam, Riot, Epic): quem desinstala é a loja.
  const loja = await desinstalacaoPelaLoja(game.exePath);
  const folder = loja?.folder ?? pastaDoJogo(game.exePath, des);
  let deleteFolder: UninstallInfo["deleteFolder"] = null;
  if (!loja && !des) {
    const r = travasDaPasta(game, folder);
    deleteFolder = r.ok ? { allowed: true } : { allowed: false, reason: r.motivo };
  }
  return {
    uninstaller: des,
    store: loja,
    folder,
    silentAvailable: !!des && argumentosSilenciosos(tipoDeDesinstalador(des)) !== null,
    running: await jogoAberto(game, folder),
    deleteFolder,
  };
}

/** Pastas que a Lixeira recusou nesta execução: só elas podem ser apagadas de vez. */
const recusadasPelaLixeira = new Map<string, string>();

function mesmoTexto(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase("pt-BR") === b.trim().toLocaleLowerCase("pt-BR");
}

/** As travas de "apagar a pasta" com as pastas protegidas deste PC. */
function travasDaPasta(game: Game, pasta: string): PodeApagar {
  const env = process.env;
  const doElectron = (["home", "desktop", "documents", "downloads", "music", "pictures", "videos"] as const).map((n) => {
    try {
      return app.getPath(n);
    } catch {
      return "";
    }
  });
  const preenchidas = (lista: (string | undefined)[]) => lista.filter((p): p is string => !!p);
  return conferirPasta({
    pasta,
    exePath: game.exePath,
    outrosJogos: store.listar().filter((g) => g.id !== game.id),
    deLoja: !!game.launchVia || !!detectarLauncher(game.exePath, ""),
    intocaveis: preenchidas([
      env.SystemRoot,
      env.ProgramFiles,
      env["ProgramFiles(x86)"],
      env.ProgramW6432,
      env.ProgramData,
      // O próprio Covil (instalado ou em desenvolvimento) e os dados dele.
      path.dirname(process.execPath),
      app.getAppPath(),
      store.dataDir(),
      env.APPDATA && path.join(env.APPDATA, "Covil"),
      env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Programs", "Covil"),
      env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "covil-updater"),
    ]),
    pessoais: preenchidas([
      ...doElectron,
      env.USERPROFILE,
      env.PUBLIC,
      env.APPDATA,
      env.LOCALAPPDATA,
      env.OneDrive,
      env.OneDriveConsumer,
      env.OneDriveCommercial,
    ]),
    pastasDeJogos: pastasVigiadas() ?? [],
    temporaria: os.tmpdir(),
  });
}

/** Confere tudo de novo, na hora, e só então apaga com `fazer`. */
async function apagarPastaDoJogo(
  id: string,
  pastaMostrada: unknown,
  fazer: (pasta: string) => Promise<DeleteFolderResult>,
): Promise<DeleteFolderResult> {
  if (desinstalando(id)) return { status: "erro", error: "Esse jogo já tá sendo desinstalado." };
  return comTrava(id, async () => {
    const info = await infoDeDesinstalacao(store.obter(id));
    if (info.store || info.uninstaller || !info.deleteFolder) {
      return { status: "erro", error: "Esse jogo tem desinstalador: usa o Desinstalar normal." };
    }
    if (!info.deleteFolder.allowed) return { status: "erro", error: info.deleteFolder.reason };
    if (info.running) return { status: "erro", error: "O jogo tá aberto. Fecha ele antes de desinstalar." };
    if (info.folder !== pastaMostrada || info.folder !== pastaParaApagar(store.obter(id).exePath)) {
      return { status: "erro", error: "A pasta do jogo mudou. Abre o Desinstalar de novo." };
    }
    return fazer(info.folder);
  });
}

/** Chama a loja (Steam, Riot ou Epic) e espera o jogo sair do PC. */
async function desinstalarPelaLoja(game: Game, loja: StoreUninstall): Promise<UninstallResult> {
  const nome = NOME_DO_LAUNCHER[loja.kind];
  try {
    if (loja.kind === "steam") await shell.openExternal(loja.target);
    else if (loja.kind === "riot") await abrirDesinstalador(loja.target, loja.args, false);
    else {
      const erro = await shell.openPath(loja.target);
      if (erro) throw new Error(erro);
    }
  } catch {
    return { status: "erro", error: `Não deu pra chamar a ${nome}. Ela tá instalada?` };
  }
  return acompanharLoja({
    exePath: game.exePath,
    pasta: loja.folder,
    marcador: loja.marker,
    parar: () => deveParar(game.id),
  });
}

/** Bibliotecas de antes do "Desinstalar": procura o desinstalador de cada jogo uma vez. */
function procurarDesinstaladoresQueFaltam(): void {
  let mudou = false;
  for (const g of store.listar()) {
    if (g.uninstallerPath !== undefined) continue;
    store.atualizar(g.id, { uninstallerPath: acharDesinstalador(g.exePath) });
    mudou = true;
  }
  if (mudou) avisarBiblioteca();
}

/**
 * Bibliotecas de antes da 0.2.1: confere uma vez quais jogos só abrem pelo
 * launcher da loja (LoL cadastrado pelo LeagueClient.exe, por exemplo).
 */
function conferirLaunchers(): void {
  let mudou = false;
  for (const g of store.listar()) {
    if (g.launchVia === undefined) {
      store.atualizar(g.id, { launchVia: detectarLauncher(g.exePath, g.args) });
      mudou = true;
      continue;
    }
    // Jogo da Riot movido de pasta (ex.: de C: para D:): segue para a pasta nova.
    const relocado = relocarJogoRiot(g);
    if (relocado) {
      store.atualizar(g.id, relocado);
      mudou = true;
    }
  }
  if (mudou) avisarBiblioteca();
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
  if (typeof p.useLauncher === "boolean") r.useLauncher = p.useLauncher;
  if (p.uninstallerPath === null) r.uninstallerPath = null;
  if (typeof p.uninstallerPath === "string") r.uninstallerPath = p.uninstallerPath.trim() || null;
  return r;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    mostrarJanela(janela);
  });

  void app.whenReady().then(() => {
    protocol.handle("media", (req) => {
      const url = new URL(req.url);
      const arquivo = path.basename(decodeURIComponent(url.pathname));
      return net.fetch(pathToFileURL(path.join(store.coversDir(), arquivo)).toString());
    });
    registrarIpc();
    configurarCapaAoAdicionar({
      obter: (id) => {
        try {
          return store.obter(id);
        } catch {
          return null;
        }
      },
      pastaDeCapas: () => store.coversDir(),
      aplicar: (id, arquivo) => {
        let atual: Game | null = null;
        try {
          atual = store.obter(id);
        } catch {
          /* removido no meio */
        }
        // Capa escolhida à mão (ou jogo removido) ganha: descarta a automática.
        if (!atual || atual.cover) {
          fs.rm(path.join(store.coversDir(), arquivo), { force: true }, () => {});
          return false;
        }
        trocarCapa(id, arquivo);
        return true;
      },
      terminou: (nomes) => janela?.webContents.send("covers:auto", nomes),
    });
    aplicarBandeja();
    criarJanela(abertoEscondido(process.argv));
    setTimeout(() => {
      conferirLaunchers();
      procurarDesinstaladoresQueFaltam();
    }, 1500);
    iniciarAtualizador(() => janela);
    iniciarVigia({ janela: () => janela, adicionar: adicionarJogos, icone });
    if (detectarLigado()) ligarDetector();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) criarJanela();
    });
  });

  app.on("window-all-closed", () => app.quit());

  // Fechar o launcher com jogo aberto: conta o tempo até agora.
  app.on("before-quit", () => {
    cancelarVarredura();
    cancelarLote();
    cancelarCapaAoAdicionar();
    pararVigia();
    detector?.parar();
    detector = null;
    listaContinua?.fechar();
    listaContinua = null;
    const agora = new Date();
    for (const { id, inicio } of encerrarAcompanhamento()) {
      store.registrarSessao(id, inicio, agora);
    }
  });
}
