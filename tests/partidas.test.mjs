// LoL: só a partida conta (não o cliente, a fila e a seleção de campeão).
import test from "node:test";
import assert from "node:assert/strict";
import { exesDaPartida } from "../src/shared/launcher-rules.ts";
import { pidsDaPasta, separarPartida } from "../src/shared/acompanhar-rules.ts";
import { acompanharPartidas } from "../src/main/processos.ts";

const PASTA = "d:\\riot games\\league of legends\\";
const EXES = ["game\\league of legends.exe"];
const CLIENTE = (pid) => ({ pid, caminho: "D:\\Riot Games\\League of Legends\\LeagueClient.exe" });
const UX = (pid) => ({ pid, caminho: "D:\\Riot Games\\League of Legends\\LeagueClientUx.exe" });
const PARTIDA = (pid, inicio) => ({
  pid,
  caminho: "D:\\Riot Games\\League of Legends\\Game\\League of Legends.exe",
  ...(inicio ? { inicio } : {}),
});
const RIOT_CLIENT = { pid: 1, caminho: "C:\\Riot Games\\Riot Client\\RiotClientServices.exe" };

const via = (args, kind = "riot") => ({ kind, target: "x", args, watchDir: "x", name: "x" });

test("o LoL tem .exe de partida; VALORANT, TFT e jogo de outra loja não", () => {
  assert.deepEqual(exesDaPartida(via("--launch-product=league_of_legends --launch-patchline=live")), EXES);
  assert.deepEqual(exesDaPartida(via("--launch-product=league_of_legends --launch-patchline=pbe")), EXES);
  assert.equal(exesDaPartida(via("--launch-product=valorant --launch-patchline=live")), null);
  assert.equal(exesDaPartida(via("--launch-product=teamfighttactics --launch-patchline=live")), null);
  assert.equal(exesDaPartida(via("--launch-product=league_of_legends", "steam")), null);
  assert.equal(exesDaPartida(null), null);
  assert.equal(exesDaPartida(undefined), null);
});

test("separa o cliente da partida e ignora o que é de fora da pasta", () => {
  const r = separarPartida([RIOT_CLIENT, CLIENTE(2), UX(3), PARTIDA(4, 500)], PASTA, EXES);
  assert.deepEqual(r.cliente, [2, 3]);
  assert.deepEqual(r.partida, [PARTIDA(4, 500)]);
  // Barra normal no caminho também vale.
  const barra = { pid: 5, caminho: "D:/Riot Games/League of Legends/Game/League of Legends.exe" };
  assert.deepEqual(separarPartida([barra], PASTA, EXES).partida, [barra]);
});

test("pidsDaPasta com .exe só pega a partida; sem, a pasta toda", () => {
  const procs = [CLIENTE(2), PARTIDA(4)];
  assert.deepEqual(pidsDaPasta(procs, PASTA, EXES), [4]);
  assert.deepEqual(pidsDaPasta(procs, PASTA), [2, 4]);
});

/**
 * Roda acompanharPartidas com listas prontas. Cada lista é um array de
 * processos; os PIDs da partida continuam vivos por `vidas` olhadas.
 */
async function simular(listas, { vidas = 2, desistir = () => false } = {}) {
  const eventos = [];
  let relogio = 10_000;
  const vivos = new Map();
  await acompanharPartidas({
    pasta: PASTA,
    exes: EXES,
    continuar: () => true,
    desistir,
    aoCliente: () => eventos.push("cliente"),
    aoComecar: (inicio) => eventos.push(["começou", inicio]),
    aoAcabar: (fim) => eventos.push(["acabou", fim]),
    listar: async () => {
      const l = listas.shift() ?? [];
      for (const p of l) if (EXES.some((e) => p.caminho.toLowerCase().endsWith(e)) && !vivos.has(p.pid)) vivos.set(p.pid, vidas);
      return l;
    },
    vivo: (pid) => {
      const v = vivos.get(pid) ?? 0;
      vivos.set(pid, v - 1);
      return v > 0;
    },
    esperar: async (ms) => (relogio += ms),
    agora: () => relogio,
  });
  return eventos;
}

test("cliente aberto não conta; cada partida vira uma sessão desde o início do processo", async () => {
  const eventos = await simular([
    [], // Riot Client ainda no login
    [CLIENTE(2)], // lobby
    [CLIENTE(2)], // fila, seleção de campeão
    [CLIENTE(2), PARTIDA(10, 9_000)], // tela de carregamento
    [CLIENTE(2)], // PIDs da partida morreram: a lista confirma que acabou
    [CLIENTE(2)], // de volta ao cliente
    [CLIENTE(2), PARTIDA(11, 50_000)], // segunda partida
    [CLIENTE(2)], // acabou
    [], // fechou o cliente
    [],
  ]);
  const so = eventos.map((e) => (Array.isArray(e) ? e[0] : e));
  assert.deepEqual(so, ["cliente", "cliente", "começou", "acabou", "cliente", "começou", "acabou"]);
  assert.deepEqual(eventos[2], ["começou", 9_000]);
  assert.deepEqual(eventos[5], ["começou", 50_000]);
});

test("a partida que já estava aberta conta desde que o processo abriu", async () => {
  const eventos = await simular([[CLIENTE(2), PARTIDA(10, 1234)], [], []]);
  assert.deepEqual(eventos[0], ["começou", 1234]);
  assert.equal(eventos[1][0], "acabou");
});

test("o fim da partida é a última vez em que ela foi vista viva", async () => {
  const eventos = await simular([[CLIENTE(2), PARTIDA(10, 1)], [CLIENTE(2)], [], []], { vidas: 3 });
  // Vista viva em 10 000, 15 000 e 20 000; morta na olhada de 25 000.
  assert.deepEqual(eventos[1], ["acabou", 20_000]);
});

test("sem cliente nem partida: desiste quando mandado (o jogo nunca abriu)", async () => {
  let vezes = 0;
  const eventos = await simular([[], [], [], []], { desistir: () => ++vezes >= 3 });
  assert.deepEqual(eventos, []);
  assert.equal(vezes, 3);
});

test("uma lista vazia no meio (troca de processo) não fecha o cliente", async () => {
  const eventos = await simular([[CLIENTE(2)], [], [UX(3)], [], []]);
  assert.deepEqual(eventos, ["cliente", "cliente"]);
});

test("encerrado por fora (o Covil vai sair) no meio da partida: não chama aoAcabar", async () => {
  const eventos = [];
  let ativo = true;
  await acompanharPartidas({
    pasta: PASTA,
    exes: EXES,
    continuar: () => ativo,
    desistir: () => false,
    aoCliente: () => eventos.push("cliente"),
    aoComecar: () => eventos.push("começou"),
    aoAcabar: () => eventos.push("acabou"),
    listar: async () => [PARTIDA(10, 1)],
    vivo: () => {
      ativo = false;
      return true;
    },
    esperar: async () => {},
  });
  assert.deepEqual(eventos, ["começou"]);
});
