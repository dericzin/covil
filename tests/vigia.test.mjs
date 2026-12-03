// Vigia de jogos novos: regras puras e a vigia rodando em pastas falsas.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  NOTA_ENTRA_SOZINHO,
  decidirDestino,
  decidirPronto,
  downloadIncompleto,
  jogoEpic,
  lerEstadoSteam,
  pareceInstalador,
  pastasSugeridas,
  steamNaoEJogo,
  textoDeChegada,
} from "../src/shared/vigia-rules.ts";
import { criarVigia, olharPasta } from "../src/main/vigia.ts";

const acf = (appid, nome, dir, flags) =>
  [
    '"AppState"',
    "{",
    `\t"appid"\t\t"${appid}"`,
    `\t"name"\t\t"${nome}"`,
    `\t"StateFlags"\t\t"${flags}"`,
    `\t"installdir"\t\t"${dir}"`,
    "}",
  ].join("\n");

// ---------- Regras puras ----------

test("Steam: só conta como instalado com o bit 4 do StateFlags", () => {
  assert.equal(lerEstadoSteam(acf("413150", "Stardew Valley", "Stardew Valley", 4)).instalado, true);
  // Baixando pela primeira vez (UpdateRequired | UpdateStarted)
  assert.equal(lerEstadoSteam(acf("413150", "Stardew Valley", "Stardew Valley", 1026)).instalado, false);
  // Instalado com atualização pendente continua instalado
  assert.equal(lerEstadoSteam(acf("413150", "Stardew Valley", "Stardew Valley", 6)).instalado, true);
  // Desinstalando
  assert.equal(lerEstadoSteam(acf("413150", "Stardew Valley", "Stardew Valley", 2052)).instalado, false);
  const m = lerEstadoSteam(acf("413150", "Stardew Valley", "Stardew Valley", 4));
  assert.deepEqual([m.appid, m.name, m.installdir], ["413150", "Stardew Valley", "Stardew Valley"]);
  assert.equal(lerEstadoSteam('"AppState" { "name" "x" }'), null);
});

test("Steam: redistribuíveis, Proton e servidores não são jogos", () => {
  assert.equal(steamNaoEJogo({ appid: "228980", name: "Steamworks Common Redistributables" }), true);
  assert.equal(steamNaoEJogo({ appid: "1", name: "Proton 9.0" }), true);
  assert.equal(steamNaoEJogo({ appid: "2", name: "Valheim Dedicated Server" }), true);
  assert.equal(steamNaoEJogo({ appid: "3", name: "Hollow Knight" }), false);
});

test("Epic: manifesto incompleto espera; Unreal Engine e plugins ficam de fora", () => {
  const base = {
    AppName: "Fortnite",
    DisplayName: "Fortnite",
    InstallLocation: "C:/Program Files/Epic Games/Fortnite",
    LaunchExecutable: "FortniteGame/Binaries/Win64/FortniteLauncher.exe",
    AppCategories: ["public", "games", "applications"],
  };
  const j = jogoEpic(base);
  assert.equal(j.pronto, true);
  assert.equal(j.pasta, "C:\\Program Files\\Epic Games\\Fortnite");
  assert.equal(j.exe, "C:\\Program Files\\Epic Games\\Fortnite\\FortniteGame\\Binaries\\Win64\\FortniteLauncher.exe");
  assert.equal(j.chave, "epic:fortnite");
  assert.equal(jogoEpic({ ...base, bIsIncompleteInstall: true }).pronto, false);
  assert.equal(jogoEpic({ ...base, AppName: "UE_5.4", DisplayName: "Unreal Engine 5.4" }), null);
  assert.equal(jogoEpic({ ...base, AppCategories: ["plugins", "engine"] }), null);
  assert.equal(jogoEpic({ ...base, InstallLocation: undefined }), null);
});

test("download pela metade e instalador de repack", () => {
  assert.equal(downloadIncompleto(["jogo.exe", "data.pak.part"]), true);
  assert.equal(downloadIncompleto(["Jogo.zip.crdownload"]), true);
  assert.equal(downloadIncompleto(["data.pak.!qb"]), true);
  assert.equal(downloadIncompleto(["jogo.exe", "data.pak"]), false);
  assert.equal(pareceInstalador(["setup.exe", "fg-01.bin", "fg-02.bin", "MD5"]), true);
  assert.equal(pareceInstalador(["Setup.exe", "setup-jogo.bin"]), true);
  assert.equal(pareceInstalador(["setup.exe", "Jogo.part1.rar"]), true);
  // Jogo que traz um Setup.exe de configurações não é instalador
  assert.equal(pareceInstalador(["Jogo.exe", "Setup.exe", "data.pak"]), false);
});

test("pronto: só quando parou de mudar pelo tempo combinado", () => {
  const T = 60_000;
  const olhada = (impressao, maisRecenteMs, extra = {}) => ({
    impressao,
    maisRecenteMs,
    temExe: true,
    incompleto: false,
    instalador: false,
    ...extra,
  });
  // Primeira olhada num repack recém-mexido: espera
  let r = decidirPronto(olhada("10:100", 1000), null, 1000, T);
  assert.equal(r.estado, "esperando");
  // Ainda crescendo: recomeça a contar
  r = decidirPronto(olhada("20:500", 50_000), r.acompanhamento, 50_000, T);
  assert.equal(r.estado, "esperando");
  assert.equal(r.acompanhamento.desdeMs, 50_000);
  // Parou, mas faz pouco tempo
  r = decidirPronto(olhada("20:500", 50_000), r.acompanhamento, 80_000, T);
  assert.equal(r.estado, "esperando");
  // Parado há mais de um minuto: pronto
  assert.equal(decidirPronto(olhada("20:500", 50_000), r.acompanhamento, 111_000, T).estado, "pronto");
  // Arquivo .part: espera mesmo parado
  assert.equal(
    decidirPronto(olhada("20:500", 0, { incompleto: true }), { impressao: "20:500", desdeMs: 0 }, 999_999, T).estado,
    "esperando",
  );
  // Instalado com o Covil fechado (nada mexido há horas): pronto na primeira olhada
  assert.equal(decidirPronto(olhada("5:5", 0), null, 3 * 3600_000, T).estado, "pronto");
  // Parada mas sem .exe / com cara de instalador
  const s = decidirPronto(olhada("5:5", 0, { temExe: false }), null, 3600_000, T);
  assert.equal(s.estado, "sem-jogo");
  assert.equal(s.instalador, false);
  assert.equal(decidirPronto(olhada("5:5", 0, { temExe: false, instalador: true }), null, 3600_000, T).instalador, true);
});

test("entra sozinho: loja ou nota alta; o resto com .exe vira achado", () => {
  assert.equal(decidirDestino({ loja: true, score: 10, temExe: true }), "entra");
  assert.equal(decidirDestino({ loja: false, score: NOTA_ENTRA_SOZINHO, temExe: true }), "entra");
  assert.equal(decidirDestino({ loja: false, score: NOTA_ENTRA_SOZINHO - 1, temExe: true }), "duvidoso");
  assert.equal(decidirDestino({ loja: false, score: 0, temExe: true }), "duvidoso");
  assert.equal(decidirDestino({ loja: true, score: 90, temExe: false }), "fora");
});

test("pastas sugeridas: onde a biblioteca já tem jogos", () => {
  const s = pastasSugeridas([
    "D:\\Jogos\\Celeste\\Celeste.exe",
    "D:\\Jogos\\Stray\\Binaries\\Win64\\Stray-Win64-Shipping.exe",
    "E:\\Coisas\\Hades\\Hades.exe",
    "E:\\Coisas\\Hollow Knight\\hollow_knight.exe",
    "F:\\Downloads\\Repacks\\Jogo X\\x.exe",
    "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Portal 2\\portal2.exe",
    "C:\\Riot Games\\League of Legends\\LeagueClient.exe",
    "C:\\Program Files\\Algo\\algo.exe",
    "G:\\Sozinho\\Jogo\\jogo.exe",
  ]);
  assert.deepEqual(s, ["D:\\Jogos", "E:\\Coisas", "F:\\Downloads\\Repacks"]);
});

test("texto do aviso de chegada", () => {
  assert.equal(textoDeChegada(["Celeste"]), "Chegou jogo novo: Celeste");
  assert.equal(textoDeChegada(["A", "B"]), "Chegaram 2 jogos novos: A e B");
  assert.equal(textoDeChegada(["A", "B", "C", "D"]), "Chegaram 4 jogos novos: A, B e mais 2");
});

// ---------- Vigia em pastas falsas ----------

function escrever(arquivo, conteudo = "x") {
  fs.mkdirSync(path.dirname(arquivo), { recursive: true });
  fs.writeFileSync(arquivo, conteudo);
}

function envelhecer(pasta) {
  const velho = new Date(Date.now() - 24 * 3600_000);
  const andar = (p) => {
    const st = fs.statSync(p);
    if (st.isDirectory()) for (const f of fs.readdirSync(p)) andar(path.join(p, f));
    fs.utimesSync(p, velho, velho);
  };
  andar(pasta);
}

/** Jogo Unity falso (nota alta). */
function jogoUnity(pasta, nome) {
  escrever(path.join(pasta, `${nome}.exe`), Buffer.alloc(2 * 1024 * 1024));
  escrever(path.join(pasta, "UnityPlayer.dll"));
  escrever(path.join(pasta, `${nome}_Data`, "globalgamemanagers"));
}

test("vigia: base, jogo pronto, repack extraindo, instalador, achado e lojas", async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "covil-vigia-"));
  const jogos = path.join(raiz, "Jogos");
  const steam = path.join(raiz, "Steam");
  const pd = path.join(raiz, "ProgramData");
  const epicDir = path.join(pd, "Epic", "EpicGamesLauncher", "Data", "Manifests");
  fs.mkdirSync(jogos, { recursive: true });
  fs.mkdirSync(epicDir, { recursive: true });
  escrever(path.join(steam, "steamapps", "libraryfolders.vdf"), '"libraryfolders" { }');

  // Já existiam antes da vigia: não contam como novos
  jogoUnity(path.join(jogos, "Velho"), "Velho");
  envelhecer(path.join(jogos, "Velho"));
  escrever(path.join(steam, "steamapps", "appmanifest_10.acf"), acf("10", "Antigo", "Antigo", 4));
  escrever(path.join(steam, "steamapps", "common", "Antigo", "Antigo.exe"));

  let desloc = 0;
  const adicionados = [];
  const biblioteca = [];
  let achadosAvisados = null;
  const v = criarVigia({
    arquivo: path.join(raiz, "dados", "vigia.json"),
    pastas: () => [jogos],
    steam: async () => steam,
    programData: pd,
    exesDaBiblioteca: () => biblioteca,
    recusados: () => [],
    adicionar: (novos) => {
      adicionados.push(...novos);
      biblioteca.push(...novos.map((n) => n.exePath));
    },
    achadosMudaram: (l) => (achadosAvisados = l),
    tempos: { estavelMs: 1000, reolharMs: 500, semJogoMs: 500, intervaloMs: 60_000, debounceMs: 10 },
    agora: () => Date.now() + desloc,
  });

  await v.conferir();
  assert.deepEqual(adicionados, [], "a base não entra");
  assert.equal(v.lojas().steam, true);

  // Chegam: um jogo pronto, um repack sendo extraído, um instalador, uma ferramenta e um download da Steam
  jogoUnity(path.join(jogos, "Celeste"), "Celeste");
  escrever(path.join(jogos, "Repack Extraindo", "Hades.exe"), Buffer.alloc(1024 * 1024));
  escrever(path.join(jogos, "Hades [FitGirl Repack]", "setup.exe"));
  escrever(path.join(jogos, "Hades [FitGirl Repack]", "fg-01.bin"));
  escrever(path.join(jogos, "Ferramenta", "coisa.exe"));
  escrever(path.join(jogos, "Baixando", "jogo.exe"));
  escrever(path.join(jogos, "Baixando", "data.pak.part"));
  escrever(path.join(steam, "steamapps", "appmanifest_20.acf"), acf("20", "Novo da Steam", "NovoSteam", 1026));
  escrever(path.join(steam, "steamapps", "common", "NovoSteam", "Novo.exe"));
  escrever(
    path.join(epicDir, "a.item"),
    JSON.stringify({
      AppName: "Pato",
      DisplayName: "Jogo do Pato",
      InstallLocation: path.join(raiz, "Epic Games", "Pato"),
      LaunchExecutable: "Pato.exe",
      bIsIncompleteInstall: true,
    }),
  );
  escrever(path.join(raiz, "Epic Games", "Pato", "Pato.exe"));

  await v.conferir();
  assert.deepEqual(adicionados, [], "primeira olhada: tudo recém-mexido, ninguém entra");

  // Passa o tempo; o repack continua extraindo
  desloc += 1500;
  escrever(path.join(jogos, "Repack Extraindo", "data.pak"), Buffer.alloc(4096));
  await v.conferir();
  assert.deepEqual(adicionados.map((a) => a.name), ["Celeste"]);
  assert.equal(adicionados[0].exePath, path.join(jogos, "Celeste", "Celeste.exe"));
  assert.equal(adicionados[0].source, "pasta");
  assert.deepEqual(
    achadosAvisados.map((a) => a.name),
    ["Ferramenta"],
    "nota baixa vira achado, não entra",
  );

  // Steam terminou, Epic terminou, download do navegador terminou, repack parou
  escrever(path.join(steam, "steamapps", "appmanifest_20.acf"), acf("20", "Novo da Steam", "NovoSteam", 4));
  fs.rmSync(path.join(jogos, "Baixando", "data.pak.part"));
  escrever(path.join(jogos, "Baixando", "data.pak"));
  const item = JSON.parse(fs.readFileSync(path.join(epicDir, "a.item"), "utf8"));
  item.bIsIncompleteInstall = false;
  fs.writeFileSync(path.join(epicDir, "a.item"), JSON.stringify(item));
  desloc += 3000;
  await v.conferir();
  desloc += 3000;
  await v.conferir();
  const nomes = adicionados.map((a) => a.name).sort();
  assert.ok(nomes.includes("Novo da Steam"), nomes.join());
  assert.ok(nomes.includes("Jogo do Pato"), nomes.join());
  assert.equal(adicionados.find((a) => a.name === "Jogo do Pato").exePath, path.join(raiz, "Epic Games", "Pato", "Pato.exe"));
  assert.ok(!nomes.includes("Velho") && !nomes.includes("Antigo"), "a base nunca entra");
  assert.ok(!nomes.some((n) => /hades \[|fitgirl/i.test(n)), "instalador nunca entra");
  const apareceu = (pasta) =>
    adicionados.some((a) => a.exePath.startsWith(pasta + path.sep)) || v.achados().some((a) => a.folder === pasta);
  assert.ok(apareceu(path.join(jogos, "Repack Extraindo")), "repack que parou de mudar aparece");
  assert.ok(apareceu(path.join(jogos, "Baixando")), "download terminado aparece");
  // Enquanto extraía, nada dele entrou
  assert.ok(!adicionados.slice(0, 1).some((a) => a.exePath.includes("Repack Extraindo")));

  // Achado recusado some e não volta
  const [ferramenta] = v.achados().filter((a) => a.name === "Ferramenta");
  v.tirarAchados([ferramenta.key]);
  await v.conferir();
  assert.ok(!v.achados().some((a) => a.name === "Ferramenta"));

  // Nada entra duas vezes, e o estado sobrevive a reabrir o Covil
  const total = adicionados.length;
  const v2 = criarVigia({
    arquivo: path.join(raiz, "dados", "vigia.json"),
    pastas: () => [jogos],
    steam: async () => steam,
    programData: pd,
    exesDaBiblioteca: () => [],
    recusados: () => [],
    adicionar: (novos) => adicionados.push(...novos),
    tempos: { estavelMs: 1000, reolharMs: 500, semJogoMs: 500, intervaloMs: 60_000, debounceMs: 10 },
    agora: () => Date.now() + desloc,
  });
  await v2.conferir();
  assert.equal(adicionados.length, total);
  fs.rmSync(raiz, { recursive: true, force: true });
});

test("olhar pasta: impressão muda quando chega arquivo", async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "covil-olhar-"));
  escrever(path.join(raiz, "jogo.exe"));
  const a = await olharPasta(raiz);
  assert.equal(a.temExe, true);
  escrever(path.join(raiz, "sub", "data.pak"), Buffer.alloc(10));
  const b = await olharPasta(raiz);
  assert.notEqual(a.impressao, b.impressao);
  // .exe só dentro de _CommonRedist não conta
  const r2 = fs.mkdtempSync(path.join(os.tmpdir(), "covil-olhar-"));
  escrever(path.join(r2, "_CommonRedist", "vcredist", "algo.exe"));
  assert.equal((await olharPasta(r2)).temExe, false);
  fs.rmSync(raiz, { recursive: true, force: true });
  fs.rmSync(r2, { recursive: true, force: true });
});
