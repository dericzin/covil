// Jogo aberto por fora do Covil: achar, confirmar em duas listas, contar desde o início.
import test from "node:test";
import assert from "node:assert/strict";
import {
  confirmar,
  inicioDaSessao,
  jogosAbertos,
} from "../src/shared/detectar-rules.ts";
import { lerProcessos } from "../src/shared/acompanhar-rules.ts";
import { iniciarDetector } from "../src/main/detector.ts";
import { acompanharPasta, criarListaContinua } from "../src/main/processos.ts";

const STEAM = "d:\\steam\\steamapps\\common\\";
const HADES = { id: "hades", pasta: STEAM + "hades\\" };
const MOD = { id: "mod", pasta: STEAM + "hades\\mods\\coop\\" };
const proc = (pid, caminho, inicio) => ({ pid, caminho, ...(inicio ? { inicio } : {}) });

test("lê a hora de início e continua lendo o formato antigo", () => {
  const p = lerProcessos("10|C:\\a\\b.exe|1700000000000\r\n11|C:\\a\\c.exe\r\n12|C:\\a\\d.exe|0");
  assert.deepEqual(p, [
    { pid: 10, caminho: "C:\\a\\b.exe", inicio: 1700000000000 },
    { pid: 11, caminho: "C:\\a\\c.exe" },
    { pid: 12, caminho: "C:\\a\\d.exe" },
  ]);
});

test("acha o jogo pela pasta, com o processo mais antigo como início", () => {
  const r = jogosAbertos(
    [
      proc(1, "D:\\Steam\\steamapps\\common\\Hades\\x64\\Hades.exe", 2000),
      proc(2, "D:\\Steam\\steamapps\\common\\Hades\\x64\\Helper.exe", 1000),
      proc(3, "D:\\Steam\\steam.exe", 500),
    ],
    [HADES],
    [],
  );
  assert.deepEqual([...r], [["hades", { pids: [1, 2], inicio: 1000 }]]);
});

test("a pasta mais específica ganha", () => {
  const r = jogosAbertos([proc(1, STEAM + "hades\\mods\\coop\\coop.exe")], [HADES, MOD], []);
  assert.deepEqual([...r.keys()], ["mod"]);
});

test("ignora desinstalador, crash reporter e subpasta de anticheat", () => {
  const r = jogosAbertos(
    [
      proc(1, STEAM + "hades\\unins000.exe"),
      proc(2, STEAM + "hades\\CrashReportClient.exe"),
      proc(3, STEAM + "hades\\EasyAntiCheat\\EasyAntiCheat_EOS.exe"),
      proc(4, STEAM + "hades\\_CommonRedist\\foo.exe"),
    ],
    [HADES],
    [],
  );
  assert.equal(r.size, 0);
});

test("jogo já acompanhado não é achado de novo", () => {
  const r = jogosAbertos([proc(1, STEAM + "hades\\Hades.exe")], [HADES], ["hades"]);
  assert.equal(r.size, 0);
});

test("só confirma o que apareceu em duas listas seguidas", () => {
  const achado = new Map([["hades", { pids: [1], inicio: null }]]);
  const a = confirmar(new Set(), achado);
  assert.deepEqual(a.confirmados, []);
  assert.deepEqual([...a.vistos], ["hades"]);
  const b = confirmar(a.vistos, achado);
  assert.deepEqual(b.confirmados, [["hades", { pids: [1], inicio: null }]]);
  assert.equal(b.vistos.size, 0);
  // Sumiu antes de confirmar (atualizador rápido): esquece.
  assert.equal(confirmar(a.vistos, new Map()).vistos.size, 0);
});

test("início da sessão: o do processo; sem ele ou no futuro, agora", () => {
  assert.equal(inicioDaSessao(1000, 5000), 1000);
  assert.equal(inicioDaSessao(null, 5000), 5000);
  assert.equal(inicioDaSessao(9000, 5000), 5000);
  assert.equal(inicioDaSessao(0, 5000), 5000);
});

test("o detector avisa na segunda lista e não avisa de jogo ocupado", async () => {
  const listas = [
    [proc(1, STEAM + "hades\\Hades.exe", 100)],
    [proc(1, STEAM + "hades\\Hades.exe", 100)],
    [proc(1, STEAM + "hades\\Hades.exe", 100)],
  ];
  const achou = [];
  const ocupados = [];
  let n = 0;
  let det;
  await new Promise((fim) => {
    det = iniciarDetector({
      alvos: () => [HADES],
      ocupados: () => ocupados,
      listar: async () => listas[n++] ?? [],
      aoAchar: (id, a) => {
        achou.push([id, a.inicio]);
        ocupados.push(id);
      },
      esperar: async () => {
        if (n >= listas.length) {
          det.parar();
          fim();
        }
      },
    });
  });
  assert.deepEqual(achou, [["hades", 100]]);
});

test("acompanhar jogo já achado começa olhando os PIDs, sem listar", async () => {
  let listou = 0;
  let vida = 3;
  await acompanharPasta({
    pasta: HADES.pasta,
    pids: [7],
    faltasParaFechar: 2,
    continuar: () => true,
    desistir: () => true,
    aoVer: () => {},
    listar: async () => (listou++, []),
    vivo: () => vida-- > 0,
    esperar: async () => {},
  });
  assert.equal(listou, 2); // só depois que o PID morreu
});

test("a lista contínua responde várias vezes com o próprio Node", { skip: process.platform !== "win32" }, async () => {
  const lista = criarListaContinua();
  try {
    const [a, b] = await Promise.all([lista.listar(), lista.listar()]);
    for (const l of [a, b]) {
      const eu = l.find((p) => p.pid === process.pid);
      assert.equal(eu?.caminho.toLowerCase(), process.execPath.toLowerCase());
      assert.ok(Math.abs(eu.inicio - (Date.now() - process.uptime() * 1000)) < 10_000);
    }
  } finally {
    lista.fechar();
  }
});
