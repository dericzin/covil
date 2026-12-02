import test from "node:test";
import assert from "node:assert/strict";
import {
  exeIgnorado,
  pastaIgnorada,
  limparNomeDoJogo,
  ordenarExes,
  separarArgumentos,
  nomeSugeridoParaExe,
} from "../src/shared/scan-rules.ts";

test("ignora instaladores, desinstaladores e redistribuíveis", () => {
  for (const n of [
    "unins000.exe",
    "Uninstall.exe",
    "setup.exe",
    "vcredist_x64.exe",
    "VC_redist.x64.exe",
    "DXSETUP.exe",
    "dxwebsetup.exe",
    "UnityCrashHandler64.exe",
    "UE4PrereqSetup_x64.exe",
    "CrashReportClient.exe",
    "EasyAntiCheat_Setup.exe",
    "oalinst.exe",
  ]) {
    assert.equal(exeIgnorado(n), true, n);
  }
  for (const n of ["HollowKnight.exe", "Game.exe", "Cyberpunk2077.exe", "Celeste.exe"]) {
    assert.equal(exeIgnorado(n), false, n);
  }
});

test("pastas de redistribuíveis não são varridas", () => {
  assert.equal(pastaIgnorada("_CommonRedist"), true);
  assert.equal(pastaIgnorada("Redist"), true);
  assert.equal(pastaIgnorada("Binaries"), false);
});

test("limpa nomes de pasta", () => {
  assert.equal(limparNomeDoJogo("Hollow_Knight"), "Hollow Knight");
  assert.equal(limparNomeDoJogo("Celeste [FitGirl Repack]"), "Celeste");
  assert.equal(limparNomeDoJogo("Dead.Cells.v1.2.3"), "Dead Cells");
  assert.equal(limparNomeDoJogo("Hades-CODEX"), "Hades");
  assert.equal(limparNomeDoJogo("Stardew Valley (2016)"), "Stardew Valley");
  assert.equal(limparNomeDoJogo("Portal 2"), "Portal 2");
});

test("prefere o executável com o nome da pasta, raso e grande", () => {
  const MB = 1024 * 1024;
  const ordem = ordenarExes(
    [
      { relPath: "tools/ModEditor.exe", sizeBytes: 5 * MB },
      { relPath: "launcher.exe", sizeBytes: 2 * MB },
      { relPath: "hollow_knight.exe", sizeBytes: 0.6 * MB },
    ],
    "Hollow Knight",
  );
  assert.equal(ordem[0].relPath, "hollow_knight.exe");

  const ue = ordenarExes(
    [
      { relPath: "Stray/Binaries/Win64/Stray-Win64-Shipping.exe", sizeBytes: 90 * MB },
      { relPath: "Stray.exe", sizeBytes: 0.3 * MB },
    ],
    "Stray",
  );
  assert.equal(ue[0].relPath, "Stray.exe");
});

test("separa argumentos com aspas", () => {
  assert.deepEqual(separarArgumentos('-windowed  -lang "pt BR" ""'), ["-windowed", "-lang", "pt BR", ""]);
  assert.deepEqual(separarArgumentos("   "), []);
});

test("nome sugerido sobe pelas pastas genéricas", () => {
  assert.equal(nomeSugeridoParaExe("D:\\Jogos\\Stray\\Stray\\Binaries\\Win64\\Stray-Win64-Shipping.exe"), "Stray");
  assert.equal(nomeSugeridoParaExe("D:\\Jogos\\Celeste [Repack]\\Celeste.exe"), "Celeste");
  assert.equal(nomeSugeridoParaExe("D:\\Games\\hollow_knight.exe"), "hollow knight");
});
