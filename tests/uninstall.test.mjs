// Desinstalador que vem com o jogo: reconhecer, escolher e achar (com pastas falsas).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  argumentosSilenciosos,
  desinstaladorRodando,
  ehDesinstalador,
  ordenarDesinstaladores,
  pastaDoJogo,
  pastasParaProcurar,
  tipoDeDesinstalador,
} from "../src/shared/uninstall-rules.ts";
import { acharDesinstalador, listarDesinstaladores } from "../src/main/uninstall-finder.ts";
import { acompanharDesinstalacao } from "../src/main/uninstaller.ts";

test("reconhece desinstaladores do Inno, do NSIS e parecidos", () => {
  for (const n of ["unins000.exe", "UNINS001.EXE", "Uninstall.exe", "uninst.exe", "uninstall_Celeste.exe", "Uninstaller.exe"]) {
    assert.equal(ehDesinstalador(n), true, n);
  }
  for (const n of ["unins000.dat", "Celeste.exe", "setup.exe", "unins.exe.bak", "myuninstall.exe"]) {
    assert.equal(ehDesinstalador(n), false, n);
  }
});

test("tipo e modo silencioso", () => {
  assert.equal(tipoDeDesinstalador("D:\\Jogos\\X\\unins000.exe"), "inno");
  assert.equal(tipoDeDesinstalador("Uninstall.exe"), "nsis");
  assert.equal(tipoDeDesinstalador("uninst.exe"), "nsis");
  assert.equal(tipoDeDesinstalador("uninstall_game.exe"), "outro");
  assert.deepEqual(argumentosSilenciosos("inno"), ["/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"]);
  assert.deepEqual(argumentosSilenciosos("nsis"), ["/S"]);
  assert.equal(argumentosSilenciosos("outro"), null);
});

test("prefere o mais perto da pasta do jogo, depois o número mais alto, depois o mais recente", () => {
  const ordem = ordenarDesinstaladores([
    { path: "D:\\J\\X\\_Uninstall\\unins009.exe", nivel: 1, mtimeMs: 9 },
    { path: "D:\\J\\X\\unins000.exe", nivel: 0, mtimeMs: 50 },
    { path: "D:\\J\\X\\unins001.exe", nivel: 0, mtimeMs: 10 },
    { path: "D:\\J\\X\\Uninstall.exe", nivel: 0, mtimeMs: 99 },
  ]).map((c) => path.win32.basename(c.path));
  assert.deepEqual(ordem, ["unins001.exe", "unins000.exe", "Uninstall.exe", "unins009.exe"]);

  const recentes = ordenarDesinstaladores([
    { path: "a\\uninstall.exe", nivel: 0, mtimeMs: 1 },
    { path: "b\\uninst.exe", nivel: 0, mtimeMs: 2 },
  ]);
  assert.equal(recentes[0].path, "b\\uninst.exe");
});

test("sobe pelas pastas genéricas e para antes do disco e de D:\\Jogos", () => {
  assert.deepEqual(pastasParaProcurar("D:\\Jogos\\Celeste\\Celeste.exe"), {
    acima: ["D:\\Jogos\\Celeste"],
    raiz: "D:\\Jogos\\Celeste",
  });
  assert.deepEqual(pastasParaProcurar("D:\\Jogos\\Stray\\Stray\\Binaries\\Win64\\Stray-Win64-Shipping.exe"), {
    acima: [
      "D:\\Jogos\\Stray\\Stray\\Binaries\\Win64",
      "D:\\Jogos\\Stray\\Stray\\Binaries",
      "D:\\Jogos\\Stray\\Stray",
      "D:\\Jogos\\Stray",
    ],
    raiz: "D:\\Jogos\\Stray\\Stray",
  });
  // Jogo solto na raiz do disco: não procura em D:\.
  assert.deepEqual(pastasParaProcurar("D:\\Jogo.exe").acima, []);
  // Pasta genérica logo abaixo do disco: não sobe até D:\.
  assert.deepEqual(pastasParaProcurar("D:\\Games\\Jogo.exe").acima, ["D:\\Games"]);
});

test("pasta do jogo é a do desinstalador quando o jogo está dentro dela", () => {
  const exe = "D:\\Jogos\\Stray\\Stray\\Binaries\\Win64\\Stray-Win64-Shipping.exe";
  assert.equal(pastaDoJogo(exe, "D:\\Jogos\\Stray\\unins000.exe"), "D:\\Jogos\\Stray");
  assert.equal(pastaDoJogo(exe, "C:\\Outro\\unins000.exe"), "D:\\Jogos\\Stray\\Stray");
  assert.equal(pastaDoJogo(exe, null), "D:\\Jogos\\Stray\\Stray");
});

test("reconhece o desinstalador rodando, inclusive a cópia temporária do Inno", () => {
  const des = "D:\\Jogos\\X\\unins000.exe";
  assert.equal(desinstaladorRodando(["explorer.exe", "_iu14D2N.tmp"], des), true);
  assert.equal(desinstaladorRodando(["Au_.exe"], "D:\\Jogos\\X\\Uninstall.exe"), true);
  assert.equal(desinstaladorRodando(["Un_A.exe"], "D:\\Jogos\\X\\Uninstall.exe"), true);
  assert.equal(desinstaladorRodando(["UNINS000.EXE"], des), true);
  assert.equal(desinstaladorRodando(["explorer.exe", "Celeste.exe", "chrome.exe"], des), false);
});

// ---------- Com pastas falsas no disco ----------

function pastaTemp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "covil-desinstalar-"));
}

function criar(arquivo, mtime) {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, "x");
  if (mtime) fs.utimesSync(arquivo, mtime, mtime);
}

test("acha o unins000.exe na pasta do jogo e prefere o de número mais alto", () => {
  const base = pastaTemp();
  const jogo = path.join(base, "Jogos", "Celeste");
  criar(path.join(jogo, "Celeste.exe"));
  criar(path.join(jogo, "unins000.exe"));
  criar(path.join(jogo, "unins000.dat"));
  criar(path.join(jogo, "unins001.exe"));
  assert.equal(acharDesinstalador(path.join(jogo, "Celeste.exe")), path.join(jogo, "unins001.exe"));
});

test("acha o desinstalador acima de Binaries\\Win64 e na pasta de mesmo nome (Unreal)", () => {
  const base = pastaTemp();
  const raiz = path.join(base, "Jogos", "Stray");
  const exe = path.join(raiz, "Stray", "Binaries", "Win64", "Stray-Win64-Shipping.exe");
  criar(exe);
  criar(path.join(raiz, "unins000.exe"));
  assert.equal(acharDesinstalador(exe), path.join(raiz, "unins000.exe"));
});

test("acha o desinstalador numa subpasta da pasta do jogo", () => {
  const base = pastaTemp();
  const jogo = path.join(base, "Jogos", "Hades");
  criar(path.join(jogo, "x64", "Hades.exe"));
  criar(path.join(jogo, "_Uninstall", "Uninstall.exe"));
  assert.equal(acharDesinstalador(path.join(jogo, "x64", "Hades.exe")), path.join(jogo, "_Uninstall", "Uninstall.exe"));
});

test("o da pasta do jogo ganha do de uma subpasta; empate vai para o mais recente", () => {
  const base = pastaTemp();
  const jogo = path.join(base, "Jogos", "Dead Cells");
  criar(path.join(jogo, "deadcells.exe"));
  criar(path.join(jogo, "Redist", "unins005.exe"));
  criar(path.join(jogo, "uninstall.exe"), new Date("2024-01-01"));
  criar(path.join(jogo, "uninst.exe"), new Date("2025-01-01"));
  assert.deepEqual(listarDesinstaladores(path.join(jogo, "deadcells.exe")), [
    path.join(jogo, "uninst.exe"),
    path.join(jogo, "uninstall.exe"),
    path.join(jogo, "Redist", "unins005.exe"),
  ]);
});

test("não pega o desinstalador de outro jogo da mesma pasta de jogos", () => {
  const base = pastaTemp();
  const jogos = path.join(base, "Jogos");
  criar(path.join(jogos, "Celeste", "Celeste.exe"));
  criar(path.join(jogos, "unins000.exe")); // de outra coisa, na pasta de cima
  criar(path.join(jogos, "Hades", "unins000.exe")); // de outro jogo, ao lado
  assert.equal(acharDesinstalador(path.join(jogos, "Celeste", "Celeste.exe")), null);
});

test("sem pasta ou sem desinstalador devolve null", () => {
  const base = pastaTemp();
  assert.equal(acharDesinstalador(path.join(base, "nao-existe", "Jogo.exe")), null);
  criar(path.join(base, "Jogos", "Portal", "portal.exe"));
  assert.equal(acharDesinstalador(path.join(base, "Jogos", "Portal", "portal.exe")), null);
});

// ---------- Acompanhar até o fim (processos e disco falsos) ----------

/**
 * Roteiro: a cada olhada nos processos, devolve o próximo da lista (o último
 * se repete). `apagarNa`: em qual olhada o desinstalador apaga o jogo.
 */
function simulacao({ processos, apagarNa = Infinity, apagaPasta = true, cancelouAdmin = false }) {
  let relogio = 0;
  let olhadas = 0;
  const pasta = path.win32.join("D:\\", "J", "X");
  const exe = path.win32.join(pasta, "X.exe");
  const existentes = new Set([exe, pasta]);
  return {
    olhadas: () => olhadas,
    params: {
      exePath: exe,
      pasta,
      desinstalador: path.win32.join(pasta, "unins000.exe"),
      saida: Promise.resolve({ cancelouAdmin }),
      nomesDosProcessos: async () => {
        olhadas++;
        if (olhadas >= apagarNa) {
          existentes.delete(exe);
          if (apagaPasta) existentes.delete(pasta);
        }
        return processos[Math.min(olhadas - 1, processos.length - 1)];
      },
      existe: (p) => existentes.has(p),
      esperar: async (ms) => {
        relogio += ms;
      },
      agora: () => relogio,
    },
  };
}

test("Inno: o .exe original sai na hora, a cópia temporária apaga o jogo", async () => {
  const s = simulacao({
    processos: [["_iu14D2N.tmp"], ["_iu14D2N.tmp"], ["_iu14D2N.tmp"], ["explorer.exe"]],
    apagarNa: 3,
  });
  assert.deepEqual(await acompanharDesinstalacao(s.params), { status: "removido", sobrouPasta: false });
});

test("jogo apagado mas pasta com saves sobrando", async () => {
  const s = simulacao({ processos: [["_iu1.tmp"], []], apagarNa: 2, apagaPasta: false });
  assert.deepEqual(await acompanharDesinstalacao(s.params), { status: "removido", sobrouPasta: true });
});

test("usuário cancelou no desinstalador: o jogo continua lá", async () => {
  const s = simulacao({ processos: [["_iu1.tmp"], ["_iu1.tmp"], ["explorer.exe"]] });
  assert.deepEqual(await acompanharDesinstalacao(s.params), { status: "continua", cancelouAdmin: false });
  // Espera algumas olhadas sem o processo antes de concluir (a cópia pode demorar a abrir).
  assert.ok(s.olhadas() >= 6, `olhadas: ${s.olhadas()}`);
});

test("cópia temporária demora a aparecer: não conclui cedo demais", async () => {
  const s = simulacao({ processos: [[], [], ["_iu9.tmp"], ["_iu9.tmp"], ["_iu9.tmp"], []], apagarNa: 6 });
  assert.equal((await acompanharDesinstalacao(s.params)).status, "removido");
});

test("UAC recusado: continua lá e avisa", async () => {
  const s = simulacao({ processos: [[]], cancelouAdmin: true });
  assert.deepEqual(await acompanharDesinstalacao(s.params), { status: "continua", cancelouAdmin: true });
});
