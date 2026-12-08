// Acompanhar o jogo sem pesar: lista completa só para achar, depois só PIDs.
import test from "node:test";
import assert from "node:assert/strict";
import {
  ACOMPANHAMENTO_INICIAL,
  OLHADA_MS,
  PROCURA_MS,
  lerProcessos,
  pidsDaPasta,
  proximoPasso,
} from "../src/shared/acompanhar-rules.ts";
import { acompanharPasta, listarProcessos, processoVivo } from "../src/main/processos.ts";

const PASTA = "c:\\riot games\\league of legends\\";
const lista = (pids, desistir = false) => ({ tipo: "lista", pids, desistir });
const vivos = (...v) => ({ tipo: "vivos", vivos: v });
const seguindo = (...pids) => ({ pids, visto: true, faltas: 0 });

test("lê pid e caminho e filtra a pasta do jogo", () => {
  const p = lerProcessos(
    [
      "4|C:\\Windows\\a.exe",
      "120|C:\\Riot Games\\League of Legends\\LeagueClient.exe",
      "lixo",
      "0|C:\\x.exe",
      "77|C:\\Riot Games\\Riot Client\\RiotClientServices.exe",
    ].join("\r\n"),
  );
  assert.equal(p.length, 3);
  assert.deepEqual(pidsDaPasta(p, PASTA), [120]);
});

test("antes de achar: lista de novo com intervalo maior, até desistir", () => {
  const a = proximoPasso(ACOMPANHAMENTO_INICIAL, lista([]), 2);
  assert.deepEqual([a.fazer, a.esperaMs], ["lista", PROCURA_MS]);
  assert.ok(PROCURA_MS >= 10000 && PROCURA_MS <= 15000);
  assert.equal(proximoPasso(a.estado, lista([], true), 2).fazer, "encerrar");
});

test("achou: passa a perguntar só pelos PIDs, mesmo na hora de desistir", () => {
  const a = proximoPasso(ACOMPANHAMENTO_INICIAL, lista([10, 11], true), 2);
  assert.deepEqual(a, { estado: seguindo(10, 11), fazer: "vivos", esperaMs: OLHADA_MS });
});

test("parte dos PIDs morreu: segue com os vivos, sem listar", () => {
  const a = proximoPasso(seguindo(10, 11), vivos(11), 2);
  assert.deepEqual(a, { estado: seguindo(11), fazer: "vivos", esperaMs: OLHADA_MS });
});

test("morreu tudo: lista na hora e segue o processo novo", () => {
  const a = proximoPasso(seguindo(10), vivos(), 2);
  assert.deepEqual([a.fazer, a.esperaMs], ["lista", 0]);
  const b = proximoPasso(a.estado, lista([20]), 2);
  assert.deepEqual(b.estado, seguindo(20));
});

test("no launcher só fecha na segunda falta; jogo comum, na primeira", () => {
  const a = proximoPasso(seguindo(10), vivos(), 2);
  const b = proximoPasso(a.estado, lista([]), 2);
  assert.deepEqual([b.fazer, b.esperaMs], ["lista", OLHADA_MS]);
  assert.equal(proximoPasso(b.estado, lista([]), 2).fazer, "encerrar");
  assert.equal(proximoPasso(b.estado, lista([30]), 2).estado.faltas, 0);
  assert.equal(proximoPasso(a.estado, lista([]), 1).fazer, "encerrar");
});

test("o laço não lista processos enquanto o jogo está vivo", async () => {
  const listas = [[], [{ pid: 10, caminho: PASTA + "client.exe" }], [{ pid: 20, caminho: PASTA + "game.exe" }], [], []];
  const vida = { 10: 50, 20: 50 }; // quantas olhadas cada um aguenta
  let listou = 0;
  let viu = 0;
  const esperas = [];
  await acompanharPasta({
    pasta: PASTA,
    faltasParaFechar: 2,
    continuar: () => true,
    desistir: () => false,
    aoVer: () => viu++,
    listar: async () => listas[listou++],
    vivo: (pid) => vida[pid]-- > 0,
    esperar: async (ms) => esperas.push(ms),
  });
  assert.equal(listou, 5);
  assert.equal(viu, 102);
  assert.equal(esperas[0], PROCURA_MS);
});

test("a lista de verdade traz o pid e o caminho do próprio Node", { skip: process.platform !== "win32" }, async () => {
  const eu = (await listarProcessos()).find((p) => p.pid === process.pid);
  assert.equal(eu?.caminho.toLowerCase(), process.execPath.toLowerCase());
});

test("processoVivo reconhece o próprio processo e um PID que não existe", () => {
  assert.equal(processoVivo(process.pid), true);
  assert.equal(processoVivo(999999999), false);
});
