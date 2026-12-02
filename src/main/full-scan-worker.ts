// Roda a varredura do computador fora do processo principal (worker_thread),
// para a janela não travar. Recebe as opções em workerData e manda os eventos
// por postMessage. Cancelar: mensagem "cancelar" (ou terminate()).

import { parentPort, workerData } from "node:worker_threads";
import { varrer, type OpcoesVarredura } from "./full-scan.ts";

let cancelado = false;
parentPort?.on("message", (m) => {
  if (m === "cancelar") cancelado = true;
});

void varrer(
  workerData as OpcoesVarredura,
  (ev) => parentPort?.postMessage(ev),
  () => cancelado,
);
