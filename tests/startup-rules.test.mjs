import test from "node:test";
import assert from "node:assert/strict";
import {
  abertoEscondido,
  argumentosDaInicializacao,
  estadoDaInicializacao,
  linhaEscondida,
  valorDoRegQuery,
} from "../src/shared/startup-rules.ts";

const EXE = "C:\\Users\\Fulano\\AppData\\Local\\Programs\\Covil\\Covil.exe";
const item = (extra = {}) => ({ name: "Covil", path: EXE, args: [], scope: "user", enabled: true, ...extra });

test("sem entrada: desligado, minimizado como padrão", () => {
  assert.deepEqual(estadoDaInicializacao([], EXE), {
    ligado: false,
    minimizado: true,
    desativadoNoWindows: false,
    outroCaminho: false,
  });
});

test("entrada do Covil: ligado, com ou sem --escondido", () => {
  assert.equal(estadoDaInicializacao([item()], EXE).ligado, true);
  assert.equal(estadoDaInicializacao([item()], EXE).minimizado, false);
  assert.equal(estadoDaInicializacao([item({ args: ["--escondido"] })], EXE).minimizado, true);
  // O Electron não devolve "--escondido" em args: vem pelo terceiro parâmetro.
  assert.equal(estadoDaInicializacao([item()], EXE, true).minimizado, true);
});

test("caminho com aspas, barras e maiúsculas diferentes ainda é o mesmo", () => {
  const p = `"${EXE.toUpperCase().replace(/\\/g, "/")}"`;
  assert.equal(estadoDaInicializacao([item({ path: p })], EXE).ligado, true);
});

test("desativado no Gerenciador de Tarefas", () => {
  const e = estadoDaInicializacao([item({ enabled: false })], EXE);
  assert.equal(e.ligado, false);
  assert.equal(e.desativadoNoWindows, true);
});

test("entrada de outra pasta ou de outro app não conta", () => {
  const outro = estadoDaInicializacao([item({ path: "D:\\Velho\\Covil.exe" })], EXE);
  assert.equal(outro.ligado, false);
  assert.equal(outro.outroCaminho, true);
  assert.equal(estadoDaInicializacao([item({ name: "Steam" })], EXE).ligado, false);
  assert.equal(estadoDaInicializacao([item({ scope: "machine" })], EXE).ligado, false);
});

test("lê a linha gravada no registro", () => {
  const saida = [
    "",
    "HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",
    `    Covil    REG_SZ    "${EXE}" --escondido`,
    "",
  ].join("\r\n");
  const linha = valorDoRegQuery(saida, "Covil");
  assert.equal(linha, `"${EXE}" --escondido`);
  assert.equal(valorDoRegQuery(saida, "Steam"), null);
  assert.equal(linhaEscondida(linha), true);
  assert.equal(linhaEscondida(`"${EXE}"`), false);
  assert.equal(linhaEscondida(`"C:\\Pasta --escondido\\Covil.exe"`), false);
  assert.equal(linhaEscondida("C:\\Covil\\Covil.exe --escondido"), true);
  assert.equal(linhaEscondida(null), false);
});

test("argumentos e --escondido", () => {
  assert.deepEqual(argumentosDaInicializacao(true), ["--escondido"]);
  assert.deepEqual(argumentosDaInicializacao(false), []);
  assert.equal(abertoEscondido(["Covil.exe", "--escondido"]), true);
  assert.equal(abertoEscondido(["Covil.exe"]), false);
});
