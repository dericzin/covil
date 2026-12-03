// "Abrir o Covil quando o Windows iniciar".
//
// O Electron grava em HKCU\Software\Microsoft\Windows\CurrentVersion\Run o
// valor "Covil" apontando para o .exe instalado (e o "ligado/desligado" do
// Gerenciador de Tarefas em ...\Explorer\StartupApproved\Run). A tela sempre
// lê de lá, nunca de uma preferência salva: se o usuário desligar pelo
// Gerenciador de Tarefas, o interruptor mostra desligado.
//
// A atualização automática reinstala na mesma pasta, então o caminho continua
// valendo. O desinstalador apaga o valor (build/installer.nsh).
//
// No `npm run dev` fica indisponível: o .exe seria o electron.exe de
// desenvolvimento, não o Covil.

import { app } from "electron";
import { execFileSync } from "node:child_process";
import type { StartupState } from "../shared/types.ts";
import {
  argumentosDaInicializacao,
  estadoDaInicializacao,
  linhaEscondida,
  NOME_NA_INICIALIZACAO,
  valorDoRegQuery,
  type ItemDeInicializacao,
} from "../shared/startup-rules.ts";

function disponivel(): boolean {
  return process.platform === "win32" && app.isPackaged && !process.env.PORTABLE_EXECUTABLE_DIR;
}

export function lerInicializacao(): StartupState {
  if (!disponivel()) {
    return { disponivel: false, ligado: false, minimizado: true, desativadoNoWindows: false, outroCaminho: false };
  }
  const exe = process.execPath;
  const itens = (app.getLoginItemSettings({ path: exe }).launchItems ?? []) as ItemDeInicializacao[];
  // O Electron (launchItems[].args e o openAtLogin com `args`) ignora o que
  // começa com "--": o Chromium trata como opção, não argumento. O --escondido
  // só aparece lendo a linha gravada no registro.
  return { disponivel: true, ...estadoDaInicializacao(itens, exe, linhaEscondida(lerValorRun())) };
}

/** Linha de comando gravada em HKCU\...\Run\Covil, ou null. */
function lerValorRun(): string | null {
  try {
    const saida = execFileSync(
      "reg.exe",
      ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", NOME_NA_INICIALIZACAO],
      { encoding: "utf8", windowsHide: true, timeout: 5000, stdio: ["ignore", "pipe", "ignore"] },
    );
    return valorDoRegQuery(saida, NOME_NA_INICIALIZACAO);
  } catch {
    return null; // sem o valor, o reg.exe sai com erro
  }
}

export function gravarInicializacao(ligado: boolean, minimizado: boolean): StartupState {
  if (!disponivel()) return lerInicializacao();
  app.setLoginItemSettings({
    openAtLogin: ligado,
    enabled: ligado,
    name: NOME_NA_INICIALIZACAO,
    path: process.execPath,
    args: argumentosDaInicializacao(minimizado),
  });
  return lerInicializacao();
}
