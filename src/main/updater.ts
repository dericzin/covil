// Atualização do próprio Covil pelo GitHub Releases (electron-updater).
//
// O app confere ao abrir e a cada 4 horas. Achou versão nova, avisa a janela
// e espera o usuário clicar em "Baixar"; baixada, espera "Reiniciar e
// atualizar". Nada é baixado nem instalado sem clique.
//
// Só roda no app instalado (no `npm run dev` não há o que atualizar). Para
// testar sem publicar, COVIL_ATUALIZACAO_URL aponta para uma pasta servida
// por HTTP com o latest.yml e o instalador (ver README).

import { app, BrowserWindow } from "electron";
import electronUpdater from "electron-updater";
import type { UpdateState } from "../shared/types.ts";

const { autoUpdater } = electronUpdater;

const INTERVALO_MS = 4 * 60 * 60 * 1000;

let estado: UpdateState = { fase: "nada" };
let janela: () => BrowserWindow | null = () => null;

function mudar(novo: UpdateState): void {
  estado = novo;
  janela()?.webContents.send("update:state", estado);
}

export function estadoDaAtualizacao(): UpdateState {
  return estado;
}

export function iniciarAtualizador(pegarJanela: () => BrowserWindow | null): void {
  janela = pegarJanela;
  if (!app.isPackaged) return;

  const urlDeTeste = process.env.COVIL_ATUALIZACAO_URL;
  if (urlDeTeste) autoUpdater.setFeedURL({ provider: "generic", url: urlDeTeste });

  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;

  autoUpdater.on("update-available", (info) => {
    if (estado.fase === "baixando" || estado.fase === "pronta") return;
    mudar({ fase: "disponivel", versao: info.version });
  });
  autoUpdater.on("download-progress", (p) => {
    const versao = "versao" in estado ? estado.versao : "";
    mudar({ fase: "baixando", versao, pct: Math.round(p.percent) });
  });
  autoUpdater.on("update-downloaded", (info) => mudar({ fase: "pronta", versao: info.version }));
  autoUpdater.on("error", (e) => {
    // Sem internet ou GitHub fora: só importa se o usuário estava baixando.
    console.error("Atualização:", e?.message ?? e);
    if (estado.fase === "baixando") {
      mudar({ fase: "erro", versao: estado.versao, mensagem: "Não deu pra baixar. Tenta de novo daqui a pouco." });
    }
  });

  const conferir = () => {
    if (estado.fase === "nada" || estado.fase === "disponivel") {
      autoUpdater.checkForUpdates().catch(() => {});
    }
  };
  setTimeout(conferir, 5000);
  setInterval(conferir, INTERVALO_MS);
}

export async function baixarAtualizacao(): Promise<void> {
  if (estado.fase !== "disponivel" && estado.fase !== "erro") return;
  mudar({ fase: "baixando", versao: estado.versao, pct: 0 });
  try {
    await autoUpdater.downloadUpdate();
  } catch {
    /* o evento "error" já avisou */
  }
}

/** Fecha o Covil, roda o instalador novo sem perguntas e abre de novo. */
export function instalarAtualizacao(): void {
  if (estado.fase !== "pronta") return;
  autoUpdater.quitAndInstall(true, true);
}
