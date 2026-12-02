// Lado do processo principal da varredura do computador: lista os discos,
// liga/desliga o worker e repassa os eventos para a janela.

import { execFile } from "node:child_process";
import fs from "node:fs";
import type { Worker } from "node:worker_threads";
import type { DriveInfo, FullScanEvent } from "../shared/types.ts";
import criarWorker from "./full-scan-worker.ts?nodeWorker";

/**
 * Discos fixos (DriveType=3). Para testes, COVIL_VARRER="C:\falso\D;C:\falso\E"
 * troca os discos por pastas.
 */
export async function listarDiscos(): Promise<DriveInfo[]> {
  const sistema = (process.env.SystemDrive ?? "C:").toUpperCase();
  // BIBLIOTECA_VARRER: nome antigo, ainda aceito.
  const teste = process.env.COVIL_VARRER || process.env.BIBLIOTECA_VARRER;
  if (teste) {
    return teste
      .split(";")
      .filter(Boolean)
      .map((p) => ({ root: p, label: "pasta de teste", sizeBytes: 0, freeBytes: 0, system: false }));
  }

  const viaPowerShell = await new Promise<DriveInfo[] | null>((resolve) => {
    execFile(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | Select-Object DeviceID,VolumeName,Size,FreeSpace | ConvertTo-Json -Compress",
      ],
      { windowsHide: true, timeout: 15000 },
      (err, stdout) => {
        if (err || !stdout.trim()) return resolve(null);
        try {
          const bruto = JSON.parse(stdout) as unknown;
          const lista = (Array.isArray(bruto) ? bruto : [bruto]) as {
            DeviceID: string;
            VolumeName: string | null;
            Size: number | null;
            FreeSpace: number | null;
          }[];
          resolve(
            lista.map((d) => ({
              root: `${d.DeviceID}\\`,
              label: d.VolumeName || "Disco local",
              sizeBytes: d.Size ?? 0,
              freeBytes: d.FreeSpace ?? 0,
              system: d.DeviceID.toUpperCase() === sistema,
            })),
          );
        } catch {
          resolve(null);
        }
      },
    );
  });
  if (viaPowerShell?.length) return viaPowerShell.sort((a, b) => a.root.localeCompare(b.root));

  // Sem PowerShell: as letras que existem (pode incluir pendrives).
  const discos: DriveInfo[] = [];
  for (const letra of "CDEFGHIJKLMNOPQRSTUVWXYZ") {
    const root = `${letra}:\\`;
    if (fs.existsSync(root)) {
      discos.push({ root, label: "Disco", sizeBytes: 0, freeBytes: 0, system: `${letra}:` === sistema });
    }
  }
  return discos;
}

let atual: Worker | null = null;

export function varrendo(): boolean {
  return atual !== null;
}

/** Começa a varredura; encerra a anterior se houver. */
export function iniciarVarredura(
  raizes: string[],
  ignorar: string[],
  aoEvento: (ev: FullScanEvent) => void,
): void {
  if (atual) void atual.terminate();
  const w = criarWorker({ workerData: { raizes, ignorar } });
  atual = w;
  let terminou = false;
  const fim = (ev: FullScanEvent) => {
    if (terminou) return;
    terminou = true;
    if (atual === w) atual = null;
    aoEvento(ev);
    void w.terminate();
  };
  w.on("message", (ev: FullScanEvent) => {
    if (atual !== w) return; // varredura antiga
    if (ev.type === "done") fim(ev);
    else if (!terminou) aoEvento(ev);
  });
  w.on("error", (e) => atual === w && fim({ type: "done", canceled: false, dirs: 0, found: 0, ms: 0, error: String(e) }));
  // Encerrado à força (cancelar demorou, ou outra varredura começou).
  w.on("exit", () => {
    if (atual === w) fim({ type: "done", canceled: true, dirs: 0, found: 0, ms: 0 });
    else terminou = true;
  });
}

/** Pede para parar; o worker manda "done" com canceled=true. */
export function cancelarVarredura(): void {
  const w = atual;
  if (!w) return;
  w.postMessage("cancelar");
  // Se ficar preso numa leitura lenta de disco, encerra à força.
  setTimeout(() => {
    if (atual === w) void w.terminate();
  }, 3000).unref();
}
