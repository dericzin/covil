// Migração de %APPDATA%\Biblioteca para %APPDATA%\Covil (em pastas temporárias).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { migrarPastaAntiga } from "../src/main/migracao.ts";

function pastaTemp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "covil-migracao-"));
}

test("copia biblioteca, recusados e capas para a pasta nova e mantém a antiga", () => {
  const base = pastaTemp();
  const antiga = path.join(base, "Biblioteca");
  const nova = path.join(base, "Covil");
  fs.mkdirSync(path.join(antiga, "covers"), { recursive: true });
  fs.writeFileSync(path.join(antiga, "library.json"), '{"version":1,"games":[{"id":"a"}]}');
  fs.writeFileSync(path.join(antiga, "recusados.json"), '{"folders":["D:\\\\Lixo"]}');
  fs.writeFileSync(path.join(antiga, "covers", "a-capa.png"), "png");
  fs.mkdirSync(path.join(antiga, "Cache"));

  assert.equal(migrarPastaAntiga(antiga, nova), "migrado");
  assert.equal(fs.readFileSync(path.join(nova, "library.json"), "utf8"), '{"version":1,"games":[{"id":"a"}]}');
  assert.ok(fs.existsSync(path.join(nova, "recusados.json")));
  assert.equal(fs.readFileSync(path.join(nova, "covers", "a-capa.png"), "utf8"), "png");
  assert.ok(!fs.existsSync(path.join(nova, "Cache")), "cache do Chromium não vem junto");
  assert.ok(fs.existsSync(path.join(antiga, "library.json")), "a pasta antiga fica como backup");

  // Segunda abertura: não mexe em nada.
  fs.writeFileSync(path.join(nova, "library.json"), '{"version":1,"games":[]}');
  assert.equal(migrarPastaAntiga(antiga, nova), "ja-tem-dados");
  assert.equal(fs.readFileSync(path.join(nova, "library.json"), "utf8"), '{"version":1,"games":[]}');
});

test("sem pasta antiga não faz nada", () => {
  const base = pastaTemp();
  assert.equal(migrarPastaAntiga(path.join(base, "Biblioteca"), path.join(base, "Covil")), "nada-para-migrar");
  assert.ok(!fs.existsSync(path.join(base, "Covil")));
});
