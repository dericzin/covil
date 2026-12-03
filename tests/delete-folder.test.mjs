// Travas do "apagar a pasta do jogo": o que pode e o que nunca pode ir para a Lixeira.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pastaParaApagar, podeApagarPasta } from "../src/shared/delete-folder-rules.ts";
import { conferirPasta, tamanhoDaPasta } from "../src/main/delete-folder.ts";

const U = "C:\\Users\\Ana";
const base = {
  outrosJogos: [],
  deLoja: false,
  intocaveis: ["C:\\Windows", `${U}\\AppData\\Roaming\\Covil`, `${U}\\AppData\\Local\\Programs\\Covil`, "D:\\Apps\\Covil"],
  pessoais: [U, `${U}\\Desktop`, `${U}\\Documents`, `${U}\\Downloads`, `${U}\\OneDrive`, "E:\\Minhas coisas\\Fotos"],
  pastasDeJogos: ["D:\\Biblioteca de jogos"],
  temporaria: `${U}\\AppData\\Local\\Temp`,
};
const pedir = (exePath, extra = {}) => podeApagarPasta({ ...base, exePath, pasta: pastaParaApagar(exePath), ...extra });

test("apaga a pasta de um jogo solto", () => {
  for (const exe of [
    "D:\\Jogos\\Celeste\\Celeste.exe",
    "D:\\Celeste\\Celeste.exe",
    "D:\\Jogos\\Stray\\Binaries\\Win64\\Stray-Win64-Shipping.exe",
    `${U}\\Desktop\\Celeste\\Celeste.exe`,
    `${U}\\Downloads\\Hades\\x64\\Hades.exe`,
    `${U}\\AppData\\Local\\Temp\\teste\\Celeste\\Celeste.exe`,
  ]) {
    assert.deepEqual(pedir(exe), { ok: true }, exe);
  }
  assert.equal(pastaParaApagar("D:\\Jogos\\Stray\\Binaries\\Win64\\Stray.exe"), "D:\\Jogos\\Stray");
});

test("nunca disco, sistema, programas, usuário ou pastas pessoais", () => {
  for (const exe of [
    "C:\\jogo.exe",
    "D:\\jogo.exe",
    "C:\\Windows\\jogo.exe",
    "C:\\Windows\\System32\\jogo.exe",
    "C:\\Windows.\\Coisa\\jogo.exe",
    "C:\\PROGRA~1\\Coisa\\jogo.exe",
    "C:\\Program Files\\Celeste\\Celeste.exe",
    "C:\\Program Files (x86)\\Celeste\\Celeste.exe",
    "D:\\Program Files\\Celeste\\Celeste.exe",
    "C:\\ProgramData\\Celeste\\Celeste.exe",
    "C:\\Users\\jogo.exe",
    "C:\\Users\\Outro\\jogo.exe",
    `${U}\\jogo.exe`,
    `${U}\\AppData\\jogo.exe`,
    `${U}\\AppData\\Local\\Celeste\\Celeste.exe`,
    `${U}\\AppData\\Roaming\\Celeste\\Celeste.exe`,
    `${U}\\AppData\\Local\\Temp\\jogo.exe`,
    `${U}\\Desktop\\jogo.exe`,
    `${U}\\Documents\\jogo.exe`,
    `${U}\\Downloads\\jogo.exe`,
    `${U}\\Downloads\\bin\\jogo.exe`,
    `${U}\\OneDrive\\jogo.exe`,
    "E:\\OneDrive - Escola\\jogo.exe",
    "E:\\Minhas coisas\\jogo.exe",
    "\\\\servidor\\jogos\\Celeste\\Celeste.exe",
  ]) {
    assert.equal(pedir(exe).ok, false, exe);
  }
});

test("nunca o Covil nem os dados dele", () => {
  for (const exe of [
    `${U}\\AppData\\Roaming\\Covil\\x\\jogo.exe`,
    "D:\\Apps\\Covil\\Covil.exe",
    "D:\\Apps\\Covil\\jogos\\X\\x.exe",
    "D:\\Apps\\jogo.exe",
  ]) {
    assert.equal(pedir(exe).ok, false, exe);
  }
  // Nem os dados de teste dentro da pasta temporária.
  const dados = `${U}\\AppData\\Local\\Temp\\covil-dados`;
  assert.equal(pedir(`${dados}\\jogo.exe`, { intocaveis: [dados] }).ok, false);
});

test("pasta que guarda vários jogos", () => {
  for (const exe of [
    "D:\\Jogos\\jogo.exe",
    "D:\\Games\\jogo.exe",
    "D:\\Jogos\\Games\\jogo.exe",
    "D:\\Biblioteca de jogos\\jogo.exe",
    "D:\\SteamLibrary\\jogo.exe",
  ]) {
    assert.equal(pedir(exe).ok, false, exe);
  }
  const outro = { name: "Hades", exePath: "D:\\Coisas\\Hades\\Hades.exe" };
  const r = pedir("D:\\Coisas\\Celeste.exe", { outrosJogos: [outro] });
  assert.equal(r.ok, false);
  assert.match(r.motivo, /Hades/);
  // Rasa, com o .exe dentro e sem outro jogo: pode.
  assert.equal(pedir("D:\\Coisas\\Celeste.exe").ok, true);
});

test("pasta de outro jogo da biblioteca", () => {
  const exe = "D:\\J\\Celeste\\Celeste.exe";
  // Mesmo executável cadastrado duas vezes.
  assert.equal(pedir(exe, { outrosJogos: [{ name: "Celeste 2", exePath: exe }] }).ok, false);
  // Subpasta de outro jogo.
  const pai = { name: "Skyrim", exePath: "D:\\J\\Skyrim\\Skyrim.exe" };
  assert.equal(pedir("D:\\J\\Skyrim\\Creation Kit\\ck.exe", { outrosJogos: [pai] }).ok, false);
  // Vizinho não atrapalha, nem outro jogo solto numa pasta de coleção.
  const vizinhos = [
    { name: "Celeste Mod", exePath: "D:\\J\\Celeste Mod\\m.exe" },
    { name: "Solto", exePath: "D:\\Jogos\\solto.exe" },
  ];
  assert.equal(pedir(exe, { outrosJogos: vizinhos }).ok, true);
  assert.equal(pedir("D:\\Jogos\\Celeste\\Celeste.exe", { outrosJogos: vizinhos }).ok, true);
});

test("jogo de loja continua pela loja", () => {
  assert.equal(pedir("D:\\J\\Celeste\\Celeste.exe", { deLoja: true }).ok, false);
  assert.equal(pedir("D:\\SteamLibrary\\steamapps\\common\\Celeste\\Celeste.exe").ok, false);
});

test("o executável precisa estar dentro da pasta", () => {
  const r = podeApagarPasta({ ...base, pasta: "D:\\J\\Outra", exePath: "D:\\J\\Celeste\\Celeste.exe" });
  assert.equal(r.ok, false);
});

test("no disco: pasta de verdade passa, junção e exe sumido não, e o tamanho soma", async (t) => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "covil-apagar-"));
  t.after(() => fs.rmSync(raiz, { recursive: true, force: true }));
  const jogo = path.join(raiz, "Celeste");
  fs.mkdirSync(path.join(jogo, "Content"), { recursive: true });
  const exe = path.join(jogo, "Celeste.exe");
  fs.writeFileSync(exe, "x".repeat(10));
  fs.writeFileSync(path.join(jogo, "Content", "a.bin"), "y".repeat(5));
  const pedido = {
    pasta: jogo,
    exePath: exe,
    outrosJogos: [],
    deLoja: false,
    intocaveis: [],
    pessoais: [],
    pastasDeJogos: [],
    temporaria: os.tmpdir(),
  };
  assert.deepEqual(conferirPasta(pedido), { ok: true });

  const atalho = path.join(raiz, "Atalho");
  fs.symlinkSync(jogo, atalho, "junction");
  assert.equal(conferirPasta({ ...pedido, pasta: atalho, exePath: path.join(atalho, "Celeste.exe") }).ok, false);
  // Caminho que passa por uma junção até uma pasta protegida.
  const dentro = path.join(atalho, "Content");
  fs.writeFileSync(path.join(dentro, "b.exe"), "z");
  const r = conferirPasta({ ...pedido, pasta: dentro, exePath: path.join(dentro, "b.exe"), intocaveis: [jogo] });
  assert.equal(r.ok, false);
  fs.rmSync(path.join(dentro, "b.exe"));

  // Junção dentro do jogo não conta no tamanho.
  fs.symlinkSync(raiz, path.join(jogo, "volta"), "junction");
  assert.equal(await tamanhoDaPasta(jogo), 15);

  assert.equal(conferirPasta({ ...pedido, exePath: path.join(jogo, "sumiu.exe") }).ok, false);
});
