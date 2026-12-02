import test from "node:test";
import assert from "node:assert/strict";
import { formatarTempoDeJogo, formatarUltimaVez } from "../src/shared/format.ts";

test("tempo de jogo", () => {
  assert.equal(formatarTempoDeJogo(0), "nunca jogado");
  assert.equal(formatarTempoDeJogo(30), "menos de 1 min");
  assert.equal(formatarTempoDeJogo(25 * 60), "25 min");
  assert.equal(formatarTempoDeJogo(3600 * 3 + 20 * 60), "3 h 20 min");
  assert.equal(formatarTempoDeJogo(7200), "2 h");
});

test("última vez jogado", () => {
  const agora = new Date(2026, 11, 2, 15, 0);
  assert.equal(formatarUltimaVez(null, agora), "Nunca jogado");
  assert.equal(formatarUltimaVez(new Date(2026, 11, 2, 14, 50).toISOString(), agora), "Jogado há 10 min");
  assert.equal(formatarUltimaVez(new Date(2026, 11, 2, 10, 0).toISOString(), agora), "Jogado há 5 h");
  assert.equal(formatarUltimaVez(new Date(2026, 11, 1, 9, 0).toISOString(), agora), "Jogado ontem");
  assert.equal(formatarUltimaVez(new Date(2026, 10, 25, 9, 0).toISOString(), agora), "Jogado há 7 dias");
});
