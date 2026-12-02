// Varredura completa numa estrutura de pastas falsa (não toca nos discos de verdade).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  avaliarPasta,
  pularPasta,
  raizDoJogo,
  NOTA_PROVAVEL,
  NOTA_MINIMA,
} from "../src/shared/full-scan-rules.ts";
import { varrer } from "../src/main/full-scan.ts";

const MB = 1024 * 1024;
const GB = 1024 * MB;

// ---------- Regras puras ----------

test("pula pastas de sistema e de ferramentas", () => {
  for (const p of [
    "C:\\Windows",
    "C:\\Windows\\System32",
    "C:\\ProgramData",
    "C:\\$Recycle.Bin",
    "D:\\System Volume Information",
    "C:\\Users\\Thiago\\AppData\\Local\\Temp",
    "C:\\Users\\Thiago\\AppData\\Local\\Microsoft",
    "C:\\Program Files\\Common Files",
    "C:\\Program Files (x86)\\Common Files",
    "C:\\Program Files\\NVIDIA Corporation",
    "D:\\projetos\\site\\node_modules",
    "D:\\projetos\\site\\.git",
    "C:\\Windows\\System32\\drivers",
    "C:\\Program Files (x86)\\Steam\\steamapps\\shadercache",
  ]) {
    assert.equal(pularPasta(p), true, p);
  }
  for (const p of [
    "C:\\",
    "D:\\Jogos",
    "D:\\Jogos\\Hollow Knight",
    "C:\\Program Files (x86)\\Steam\\steamapps\\common",
    "C:\\Users\\Thiago\\AppData\\Local\\Programs",
    "C:\\Users\\Thiago\\Games",
    "E:\\Games\\Stray\\Binaries\\Win64",
    "E:\\Games\\Jogo\\Binaries\\Windows",
  ]) {
    assert.equal(pularPasta(p), false, p);
  }
});

test("sobe das pastas genéricas até a pasta do jogo", () => {
  assert.equal(raizDoJogo("D:\\Jogos\\Stray\\Binaries\\Win64"), "D:\\Jogos\\Stray");
  assert.equal(raizDoJogo("D:\\Jogos\\Celeste"), "D:\\Jogos\\Celeste");
  assert.equal(raizDoJogo("D:\\Repacks\\Jogo [FitGirl]\\bin"), "D:\\Repacks\\Jogo [FitGirl]");
  // não sobe para a pasta contêiner
  assert.equal(raizDoJogo("D:\\Jogos\\bin"), "D:\\Jogos\\bin");
});

const exe = (relPath, mb) => ({ relPath, sizeBytes: mb * MB });

test("Unity em pasta de jogos: nota alta", () => {
  const a = avaliarPasta({
    folder: "D:\\Jogos\\Hollow Knight",
    exes: [exe("hollow_knight.exe", 0.6)],
    files: ["hollow_knight.exe", "UnityPlayer.dll", "steam_api.dll"],
    dirs: ["hollow_knight_Data"],
    sizeBytes: 9 * GB,
  });
  assert.ok(a.score >= NOTA_PROVAVEL, `nota ${a.score}`);
  assert.ok(a.reasons.includes("Unity"));
  assert.equal(a.suggestedName, "Hollow Knight");
});

test("Unreal com Engine e .pak, fora de pasta de jogos: provável", () => {
  const a = avaliarPasta({
    folder: "E:\\Stray",
    exes: [exe("Stray.exe", 0.3), exe("Stray\\Binaries\\Win64\\Stray-Win64-Shipping.exe", 90)],
    files: ["Stray.exe", "Stray-Win64-Shipping.exe", "Stray-WindowsNoEditor.pak"],
    dirs: ["Engine", "Stray", "Binaries", "Win64", "Content", "Paks"],
    sizeBytes: 7 * GB,
  });
  assert.ok(a.score >= NOTA_PROVAVEL, `nota ${a.score}`);
  assert.ok(a.reasons.includes("Unreal Engine"));
});

test("repack indie (FNA) em D:\\Jogos: provável", () => {
  const a = avaliarPasta({
    folder: "D:\\Jogos\\Celeste [FitGirl Repack]",
    exes: [exe("Celeste.exe", 2)],
    files: ["Celeste.exe", "FNA.dll", "steam_api.dll"],
    dirs: ["Content"],
    sizeBytes: 1.2 * GB,
  });
  assert.ok(a.score >= NOTA_PROVAVEL, `nota ${a.score}`);
  assert.equal(a.suggestedName, "Celeste");
});

test("programas comuns ficam abaixo da nota mínima", () => {
  for (const [folder, exes, files, size] of [
    ["C:\\Program Files\\7-Zip", [exe("7zFM.exe", 1)], ["7z.dll"], 5 * MB],
    ["C:\\Program Files\\Notepad++", [exe("notepad++.exe", 6)], ["SciLexer.dll"], 15 * MB],
    ["C:\\Users\\Thiago\\AppData\\Local\\Discord", [exe("Discord.exe", 150)], ["ffmpeg.dll"], 400 * MB],
    ["C:\\Program Files (x86)\\Steam", [exe("steam.exe", 4)], ["steamclient.dll"], 600 * MB],
    ["D:\\Ferramentas\\CPU-Z", [exe("cpuz.exe", 3)], [], 4 * MB],
  ]) {
    const a = avaliarPasta({ folder, exes, files, dirs: [], sizeBytes: size });
    assert.ok(a.score < NOTA_MINIMA, `${folder}: nota ${a.score}`);
  }
});

test("pasta genérica com exe pequeno: nota baixa mas pasta de jogos ajuda", () => {
  const fora = avaliarPasta({
    folder: "D:\\coisas\\utilitario",
    exes: [exe("utilitario.exe", 0.5)],
    files: ["utilitario.exe"],
    dirs: [],
    sizeBytes: 1 * MB,
  });
  const dentro = avaliarPasta({
    folder: "D:\\Jogos\\Jogo Pequeno",
    exes: [exe("JogoPequeno.exe", 0.5)],
    files: ["JogoPequeno.exe", "d3dx9_43.dll"],
    dirs: [],
    sizeBytes: 150 * MB,
  });
  assert.ok(fora.score < NOTA_MINIMA, `fora ${fora.score}`);
  assert.ok(dentro.score >= NOTA_MINIMA, `dentro ${dentro.score}`);
  assert.ok(dentro.score > fora.score);
});

test("Steam (steamapps\\common) conta como biblioteca de jogos", () => {
  const a = avaliarPasta({
    folder: "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Terraria",
    exes: [exe("Terraria.exe", 15)],
    files: ["Terraria.exe", "steam_api.dll"],
    dirs: ["Content"],
    sizeBytes: 400 * MB,
  });
  assert.ok(a.score >= NOTA_PROVAVEL, `nota ${a.score}`);
});

// ---------- Varredura numa árvore falsa ----------

function criarArvore() {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "varredura-"));
  const arq = (rel, conteudo = "x") => {
    const p = path.join(raiz, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, conteudo);
  };
  const pasta = (rel) => fs.mkdirSync(path.join(raiz, rel), { recursive: true });

  // Jogos
  arq("Jogos\\Hollow Knight\\hollow_knight.exe");
  arq("Jogos\\Hollow Knight\\UnityPlayer.dll");
  arq("Jogos\\Hollow Knight\\UnityCrashHandler64.exe");
  arq("Jogos\\Hollow Knight\\hollow_knight_Data\\globalgamemanagers");
  arq("Jogos\\Hollow Knight\\unins000.exe");
  arq("Jogos\\Celeste [FitGirl Repack]\\Celeste.exe");
  arq("Jogos\\Celeste [FitGirl Repack]\\FNA.dll");
  arq("Jogos\\Celeste [FitGirl Repack]\\_CommonRedist\\vcredist_x64.exe");
  arq("Jogos\\Celeste [FitGirl Repack]\\_CommonRedist\\algumacoisa.exe");
  arq("Games\\Stray\\Engine\\Binaries\\ThirdParty\\x.dll");
  arq("Games\\Stray\\Stray\\Binaries\\Win64\\Stray-Win64-Shipping.exe");
  arq("Games\\Stray\\Stray\\Content\\Paks\\Stray-WindowsNoEditor.pak");
  arq("Repacks\\Hades-CODEX\\x64\\Hades.exe");
  arq("Repacks\\Hades-CODEX\\x64\\steam_api64.dll");
  arq("Repacks\\Hades-CODEX\\Content\\Game.pak");
  arq("Repacks\\Hades-CODEX\\setup.exe");
  // Em qualquer lugar do disco, fora de pasta de jogos
  arq("Coisas\\Velhas\\Portal 2\\portal2.exe");
  arq("Coisas\\Velhas\\Portal 2\\steam_api.dll");
  arq("Coisas\\Velhas\\Portal 2\\portal2\\pak01_dir.vpk");

  // Não são jogos / não devem ser vistos
  arq("Windows\\System32\\notepad.exe");
  arq("Windows\\Games\\Solitaire\\solitaire.exe");
  arq("ProgramData\\Jogo Escondido\\jogo.exe");
  arq("Program Files\\Common Files\\Algo\\algo.exe");
  arq("Program Files\\7-Zip\\7zFM.exe");
  arq("Program Files\\7-Zip\\7z.dll");
  arq("Users\\Thiago\\AppData\\Local\\Temp\\Jogo Temp\\jogo.exe");
  arq("Users\\Thiago\\AppData\\Local\\Temp\\Jogo Temp\\UnityPlayer.dll");
  arq("$Recycle.Bin\\S-1-5\\Jogo Apagado\\UnityPlayer.dll");
  arq("$Recycle.Bin\\S-1-5\\Jogo Apagado\\jogo.exe");
  arq("projetos\\site\\node_modules\\electron\\dist\\electron.exe");
  arq("Instaladores\\Algum Jogo Setup\\setup.exe");
  arq("Jogos\\Recusado\\Recusado.exe");
  arq("Jogos\\Recusado\\UnityPlayer.dll");
  pasta("Vazia\\Mais Vazia");

  // Junction em loop (aponta para a raiz) e outra para dentro de Jogos:
  // a varredura não deve entrar em nenhuma.
  let junction = true;
  try {
    fs.symlinkSync(raiz, path.join(raiz, "Coisas\\loop"), "junction");
    fs.symlinkSync(path.join(raiz, "Jogos"), path.join(raiz, "Atalho Jogos"), "junction");
  } catch {
    junction = false;
  }

  // Pasta sem permissão de leitura
  let semPermissao = false;
  const bloqueada = path.join(raiz, "Bloqueada");
  pasta("Bloqueada\\Jogo Trancado");
  arq("Bloqueada\\Jogo Trancado\\trancado.exe");
  try {
    const { execFileSync } = await_import_child();
    execFileSync("icacls", [bloqueada, "/deny", `${os.userInfo().username}:(RX)`], { stdio: "ignore" });
    semPermissao = true;
  } catch {
    /* sem icacls: segue sem esse caso */
  }
  return { raiz, junction, semPermissao, bloqueada };
}

function await_import_child() {
  return process.getBuiltinModule("node:child_process");
}

function limpar({ raiz, semPermissao, bloqueada }) {
  if (semPermissao) {
    try {
      process
        .getBuiltinModule("node:child_process")
        .execFileSync("icacls", [bloqueada, "/remove:d", os.userInfo().username], { stdio: "ignore" });
    } catch {
      /* ignora */
    }
  }
  fs.rmSync(raiz, { recursive: true, force: true });
}

test("varre a árvore falsa: acha os jogos, pula o resto, não entra em loop", async (t) => {
  const arvore = criarArvore();
  t.after(() => limpar(arvore));
  const { raiz } = arvore;

  const eventos = [];
  await varrer({ raizes: [raiz], ignorar: [path.join(raiz, "Jogos\\Recusado")] }, (ev) => eventos.push(ev));

  const candidatos = eventos.filter((e) => e.type === "candidate").map((e) => e.candidate);
  const porPasta = new Map(candidatos.map((c) => [path.relative(raiz, c.folder), c]));
  const fim = eventos.at(-1);
  assert.equal(fim.type, "done");
  assert.equal(fim.canceled, false);
  assert.equal(fim.found, candidatos.length);
  assert.ok(eventos.some((e) => e.type === "progress"));

  // Um resultado por jogo, com o exe principal primeiro
  assert.deepEqual(
    [...porPasta.keys()].sort(),
    [
      "Coisas\\Velhas\\Portal 2",
      "Games\\Stray",
      "Jogos\\Celeste [FitGirl Repack]",
      "Jogos\\Hollow Knight",
      "Repacks\\Hades-CODEX",
    ].sort(),
  );
  const hk = porPasta.get("Jogos\\Hollow Knight");
  assert.equal(path.basename(hk.exes[0]), "hollow_knight.exe");
  assert.equal(hk.exes.length, 1, "crash handler e desinstalador ficam de fora");
  assert.equal(hk.suggestedName, "Hollow Knight");
  assert.ok(hk.score >= NOTA_PROVAVEL);

  const celeste = porPasta.get("Jogos\\Celeste [FitGirl Repack]");
  assert.equal(celeste.suggestedName, "Celeste");
  assert.deepEqual(celeste.exes.map((e) => path.basename(e)), ["Celeste.exe"], "nada de _CommonRedist");

  const stray = porPasta.get("Games\\Stray");
  assert.equal(path.basename(stray.exes[0]), "Stray-Win64-Shipping.exe");
  assert.ok(stray.reasons.includes("Unreal Engine"));

  const hades = porPasta.get("Repacks\\Hades-CODEX");
  assert.equal(hades.suggestedName, "Hades");
  assert.deepEqual(hades.exes.map((e) => path.basename(e)), ["Hades.exe"]);

  // Nada de sistema, lixeira, temp, node_modules, recusado, junction
  for (const c of candidatos) {
    assert.doesNotMatch(path.relative(raiz, c.folder), /Windows|ProgramData|Temp|Recycle|node_modules|Common Files|Recusado|Atalho Jogos|loop|7-Zip|Bloqueada/i, c.folder);
  }
  if (!arvore.junction) t.diagnostic("junctions não puderam ser criadas; caso de loop não testado");
  if (!arvore.semPermissao) t.diagnostic("icacls indisponível; caso sem permissão não testado");
});

test("cancelar para a varredura e avisa", async (t) => {
  const arvore = criarArvore();
  t.after(() => limpar(arvore));
  const eventos = [];
  let cancelar = false;
  await varrer(
    { raizes: [arvore.raiz] },
    (ev) => {
      eventos.push(ev);
      cancelar = true; // cancela no primeiro evento
    },
    () => cancelar,
  );
  const fim = eventos.at(-1);
  assert.equal(fim.type, "done");
  assert.equal(fim.canceled, true);
});
