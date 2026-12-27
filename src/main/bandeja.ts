// "Minimizar para a setinha": com a opção ligada, o Covil ganha um ícone na
// bandeja do Windows (a setinha ao lado do relógio) e minimizar tira a janela
// da barra de tarefas. Fechar no X continua fechando o Covil de verdade.

import { app, Menu, Tray, type BrowserWindow } from "electron";

let bandeja: Tray | null = null;

/** Põe ou tira o ícone da bandeja. `abrir` traz a janela de volta. */
export function ligarBandeja(ligado: boolean, icone: string, abrir: () => void): void {
  if (!ligado) {
    bandeja?.destroy();
    bandeja = null;
    return;
  }
  if (bandeja) return;
  try {
    bandeja = new Tray(icone);
  } catch (e) {
    // Sem ícone não dá para esconder a janela: segue minimizando na barra.
    console.error("Não deu pra pôr o ícone na bandeja:", e);
    return;
  }
  bandeja.setToolTip("Covil");
  bandeja.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Abrir o Covil", click: abrir },
      { type: "separator" },
      { label: "Sair", click: () => app.quit() },
    ]),
  );
  bandeja.on("click", abrir);
}

/** Há ícone na bandeja: a janela pode sumir da barra de tarefas. */
export function naBandeja(): boolean {
  return !!bandeja;
}

/** Traz a janela de volta, minimizada ou escondida na bandeja. */
export function mostrarJanela(j: BrowserWindow | null): void {
  if (!j) return;
  if (j.isMinimized()) j.restore();
  j.show();
  j.focus();
}
