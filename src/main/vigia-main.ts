// Lado Electron da vigia de jogos novos (src/main/vigia.ts): configurações,
// IPC, aviso na janela e notificação do Windows quando o Covil está minimizado.

import { BrowserWindow, ipcMain, Notification } from "electron";
import fs from "node:fs";
import path from "node:path";
import type { Achado, Chegada, Game, NewGame, VigiaState } from "../shared/types.ts";
import { dentroDe, normalizarCaminho } from "../shared/launcher-rules.ts";
import { chavePasta, pastasSugeridas, textoDeChegada } from "../shared/vigia-rules.ts";
import * as store from "./store.ts";
import { criarVigia, TEMPOS_PADRAO, TEMPOS_RAPIDOS, type NovoJogo, type Vigia } from "./vigia.ts";
import { gravarPastasVigiadas, gravarVigiaLigada, pastasVigiadas, vigiaLigada } from "./settings.ts";
import { pastaDaSteam } from "./store-uninstall.ts";
import { detectarLauncher } from "./launcher-detect.ts";

interface Ganchos {
  janela: () => BrowserWindow | null;
  /** Põe no Covil com ícone, capa automática e aviso de biblioteca mudada. */
  adicionar: (novos: NewGame[]) => Promise<Game[]>;
  icone: string;
}

let vigia: Vigia | null = null;
let g: Ganchos | null = null;

function existe(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

const mesma = (a: string, b: string) => normalizarCaminho(a) === normalizarCaminho(b);

function sugeridas(): string[] {
  return pastasSugeridas(store.listar().map((x) => x.exePath)).filter(existe);
}

/** Pastas vigiadas. Na primeira vez, as pastas onde a biblioteca já tem jogos. */
function pastas(): string[] {
  const p = pastasVigiadas();
  if (p) return p;
  const s = sugeridas();
  if (s.length) gravarPastasVigiadas(s); // vazio: tenta de novo quando a biblioteca crescer
  return s;
}

function estado(): VigiaState {
  const lista = pastas();
  return {
    ligada: vigiaLigada(),
    pastas: lista,
    sugeridas: sugeridas().filter((s) => !lista.some((p) => mesma(p, s))),
    lojas: vigia?.lojas() ?? { steam: false, epic: false, riot: false },
    conferindo: vigia?.conferindo() ?? false,
    ultima: vigia?.ultima() ?? null,
  };
}

function enviar(canal: string, dados: unknown): void {
  g?.janela()?.webContents.send(canal, dados);
}

async function chegaram(novos: NovoJogo[]): Promise<void> {
  if (!g) return;
  const criados = await g.adicionar(novos.map((n) => ({ name: n.name, exePath: n.exePath })));
  if (!criados.length) return;
  const chegadas: Chegada[] = criados.map((c) => ({ id: c.id, name: c.name }));
  enviar("vigia:chegaram", chegadas);
  const j = g.janela();
  // Minimizado ou em outra janela: avisa pelo Windows.
  if ((!j || !j.isVisible() || j.isMinimized() || !j.isFocused()) && Notification.isSupported()) {
    const n = new Notification({
      title: textoDeChegada(chegadas.map((c) => c.name)),
      body: "Já tá no Covil. Não era pra entrar? Abre o Covil e clica em Desfazer.",
      icon: g.icone,
    });
    n.on("click", () => {
      const w = g?.janela();
      if (!w) return;
      if (w.isMinimized()) w.restore();
      w.show();
      w.focus();
    });
    n.show();
  }
  j?.flashFrame(!j.isFocused());
}

export function iniciarVigia(ganchos: Ganchos): void {
  g = ganchos;
  const pd = process.env.COVIL_PROGRAMDATA || process.env.ProgramData || "C:\\ProgramData";
  vigia = criarVigia({
    arquivo: path.join(store.dataDir(), "vigia.json"),
    pastas,
    steam: pastaDaSteam,
    programData: pd,
    exesDaBiblioteca: () => store.listar().map((x) => x.exePath),
    recusados: () => store.listarRecusados(),
    ehDeLoja: (exe) => detectarLauncher(exe) !== null,
    adicionar: (novos) => void chegaram(novos),
    achadosMudaram: (lista) => enviar("vigia:achados", lista),
    estadoMudou: () => enviar("vigia:state", estado()),
    tempos: process.env.COVIL_VIGIA_RAPIDA ? TEMPOS_RAPIDOS : TEMPOS_PADRAO,
  });
  // Ao abrir: pega o que foi instalado com o Covil fechado (sem atrasar a janela).
  if (vigiaLigada()) vigia.iniciar(8000);

  ipcMain.handle("vigia:get", () => estado());

  ipcMain.handle("vigia:set-on", (_e, ligado: unknown) => {
    if (typeof ligado !== "boolean" || !vigia) return estado();
    gravarVigiaLigada(ligado);
    if (ligado) {
      // Religada: o que foi instalado enquanto estava desligada é a nova base.
      vigia.esquecerBase();
      vigia.iniciar(500);
    } else vigia.parar();
    return estado();
  });

  ipcMain.handle("vigia:add-folder", (_e, pasta: unknown) => {
    if (typeof pasta !== "string" || !existe(pasta) || !vigia) return estado();
    const lista = pastas();
    if (!lista.some((p) => mesma(p, pasta))) {
      gravarPastasVigiadas([...lista, path.normalize(pasta)]);
      // O que já está lá conta como base; só o que chegar depois entra.
      vigia.esquecerBase(chavePasta(pasta));
      if (vigia.ativa()) void vigia.conferir();
    }
    return estado();
  });

  ipcMain.handle("vigia:remove-folder", (_e, pasta: unknown) => {
    if (typeof pasta !== "string" || !vigia) return estado();
    gravarPastasVigiadas(pastas().filter((p) => !mesma(p, pasta)));
    vigia.esquecerBase(chavePasta(pasta));
    return estado();
  });

  ipcMain.handle("vigia:check", async () => {
    await vigia?.conferir();
  });

  ipcMain.handle("vigia:finds", () => vigia?.achados() ?? []);

  ipcMain.handle("vigia:import", async (_e, itens: unknown) => {
    if (!vigia || !Array.isArray(itens)) return 0;
    const porChave = new Map<string, Achado>(vigia.achados().map((a) => [a.key, a]));
    const novos: NewGame[] = [];
    const chaves: string[] = [];
    for (const it of itens as { key?: unknown; name?: unknown; exePath?: unknown }[]) {
      const a = typeof it?.key === "string" ? porChave.get(it.key) : undefined;
      if (!a || typeof it.exePath !== "string" || !/\.exe$/i.test(it.exePath)) continue;
      // Só .exe de dentro da pasta achada.
      if (!dentroDe(it.exePath, a.folder)) continue;
      const nome = typeof it.name === "string" && it.name.trim() ? it.name.trim() : a.name;
      novos.push({ name: nome, exePath: it.exePath });
      chaves.push(a.key);
    }
    const criados = novos.length ? await ganchos.adicionar(novos) : [];
    vigia.tirarAchados(chaves);
    enviar("vigia:achados", vigia.achados());
    return criados.length;
  });

  ipcMain.handle("vigia:reject", (_e, chaves: unknown) => {
    if (!vigia || !Array.isArray(chaves)) return;
    const tirados = vigia.tirarAchados(chaves.filter((k): k is string => typeof k === "string"));
    // "Não é jogo" vale também para o Escanear o PC.
    store.recusar(tirados.map((a) => a.folder));
    enviar("vigia:achados", vigia.achados());
  });
}

export function pararVigia(): void {
  vigia?.parar();
}
