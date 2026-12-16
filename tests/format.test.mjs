import test from "node:test";
import assert from "node:assert/strict";
import {
  discoDaPasta,
  formatarHorasCurto,
  formatarTempoDeJogo,
  formatarUltimaVez,
  nomeDoDisco,
  resumoDosAchados,
} from "../src/shared/format.ts";

test("tempo de jogo", () => {
  assert.equal(formatarTempoDeJogo(0), "nunca jogado");
  assert.equal(formatarTempoDeJogo(30), "menos de 1 min");
  assert.equal(formatarTempoDeJogo(25 * 60), "25 min");
  assert.equal(formatarTempoDeJogo(3600 * 3 + 20 * 60), "3 h 20 min");
  assert.equal(formatarTempoDeJogo(7200), "2 h");
});

test("tempo de jogo curto, para o card", () => {
  assert.equal(formatarHorasCurto(0), "");
  assert.equal(formatarHorasCurto(30), "<1 min");
  assert.equal(formatarHorasCurto(25 * 60), "25 min");
  assert.equal(formatarHorasCurto(3600), "1 h");
  assert.equal(formatarHorasCurto(3600 * 3 + 30 * 60), "3,5 h");
  assert.equal(formatarHorasCurto(3600 * 9 + 59 * 60), "9,9 h");
  assert.equal(formatarHorasCurto(3600 * 142 + 50 * 60), "142 h");
  assert.equal(formatarHorasCurto(3600 * 1234), "1.234 h");
});

test("última vez jogado", () => {
  const agora = new Date(2026, 11, 2, 15, 0);
  assert.equal(formatarUltimaVez(null, agora), "Nunca jogado");
  assert.equal(formatarUltimaVez(new Date(2026, 11, 2, 14, 50).toISOString(), agora), "Jogado há 10 min");
  assert.equal(formatarUltimaVez(new Date(2026, 11, 2, 10, 0).toISOString(), agora), "Jogado há 5 h");
  assert.equal(formatarUltimaVez(new Date(2026, 11, 1, 9, 0).toISOString(), agora), "Jogado ontem");
  assert.equal(formatarUltimaVez(new Date(2026, 10, 25, 9, 0).toISOString(), agora), "Jogado há 7 dias");
});

test("resumo da varredura por disco", () => {
  assert.equal(nomeDoDisco("D:\\"), "D:");
  assert.equal(nomeDoDisco("C:\\teste\\E"), "E");
  assert.equal(discoDaPasta("D:\\Jogos\\Hades", ["C:\\", "D:\\"]), "D:");
  assert.equal(discoDaPasta("C:\\teste\\E\\Jogo", ["C:\\teste\\D", "C:\\teste\\E"]), "E");
  assert.equal(resumoDosAchados([], ["D:\\"]), "Nenhum jogo novo por aqui.");
  assert.equal(resumoDosAchados(["D:\\Jogos\\Hades"], ["D:\\"]), "Achamos 1 jogo no disco D:");
  const doze = Array.from({ length: 12 }, (_, i) => `D:\\Jogos\\Jogo ${i}`);
  assert.equal(resumoDosAchados(doze, ["C:\\", "D:\\"]), "Achamos 12 jogos no disco D:");
  const misto = [...doze.slice(0, 8), "E:\\Games\\A", "E:\\Games\\B", "E:\\Games\\C", "E:\\Games\\D"];
  assert.equal(resumoDosAchados(misto, ["D:\\", "E:\\"]), "Achamos 12 jogos: 8 no D: e 4 no E:");
});
