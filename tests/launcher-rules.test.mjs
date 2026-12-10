// Jogos que abrem pelo launcher da loja: Riot, Epic e Steam (regras e pastas falsas).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  abrePorEndereco,
  argumentosRiot,
  clientesRiot,
  dentroDe,
  descreverLaunchVia,
  detectarEpic,
  detectarRiot,
  detectarSteam,
  enderecoEpic,
  lerManifestoSteam,
  nomeDoProdutoRiot,
  pastaDoProdutoRiot,
  pastaSteam,
  relocarRiot,
  separarProdutoRiot,
} from "../src/shared/launcher-rules.ts";
import { detectarLauncher } from "../src/main/launcher-detect.ts";

const RC = "C:/Riot Games/Riot Client/RiotClientServices.exe";
const riot = {
  produtos: [
    { product: "league_of_legends", patchline: "live", installDir: "C:/Riot Games/League of Legends" },
    { product: "league_of_legends", patchline: "pbe", installDir: "D:/Riot Games/League of Legends (PBE)" },
    { product: "valorant", patchline: "live", installDir: "C:/Riot Games/VALORANT/live" },
  ],
  clientePadrao: RC,
  clientePorPasta: {},
};

test("caminhos: dentro da pasta, sem confundir prefixo", () => {
  assert.equal(dentroDe("C:\\Riot Games\\League of Legends\\LeagueClient.exe", "C:/Riot Games/League of Legends/"), true);
  assert.equal(dentroDe("c:\\riot games\\league of legends (pbe)\\x.exe", "C:/Riot Games/League of Legends"), false);
});

test("lê a metadata da Riot", () => {
  assert.deepEqual(separarProdutoRiot("league_of_legends.live"), { product: "league_of_legends", patchline: "live" });
  assert.equal(separarProdutoRiot("Riot Client"), null);
  const yaml = 'patching_policy: "manual"\nproduct_install_full_path: "C:/Riot Games/League of Legends"\nproduct_install_root: "C:/Riot Games"\n';
  assert.equal(pastaDoProdutoRiot(yaml), "C:/Riot Games/League of Legends");
  assert.equal(pastaDoProdutoRiot("nada: 1"), null);
  const c = clientesRiot({
    associated_client: { "C:/Riot Games/League of Legends/": RC },
    rc_default: RC,
  });
  assert.equal(c.clientePadrao, RC);
  assert.equal(c.clientePorPasta["c:\\riot games\\league of legends"], RC);
  assert.deepEqual(clientesRiot(null), { clientePadrao: null, clientePorPasta: {} });
});

test("LoL pelo LeagueClient.exe ou pelo League of Legends.exe abre pelo Riot Client", () => {
  for (const exe of [
    "C:\\Riot Games\\League of Legends\\LeagueClient.exe",
    "C:\\Riot Games\\League of Legends\\Game\\League of Legends.exe",
  ]) {
    const v = detectarRiot(exe, "", riot);
    assert.deepEqual(v, {
      kind: "riot",
      target: "C:\\Riot Games\\Riot Client\\RiotClientServices.exe",
      args: "--launch-product=league_of_legends --launch-patchline=live",
      watchDir: "C:\\Riot Games\\League of Legends",
      name: "League of Legends",
    });
  }
});

test("VALORANT e o PBE", () => {
  const v = detectarRiot("C:\\Riot Games\\VALORANT\\live\\VALORANT.exe", "", riot);
  assert.equal(v.args, "--launch-product=valorant --launch-patchline=live");
  assert.equal(v.name, "VALORANT");
  const pbe = detectarRiot("D:\\Riot Games\\League of Legends (PBE)\\LeagueClient.exe", "", riot);
  assert.equal(pbe.args, "--launch-product=league_of_legends --launch-patchline=pbe");
  assert.equal(pbe.name, "League of Legends (PBE)");
  assert.equal(nomeDoProdutoRiot("valorant", "live"), "VALORANT");
});

test("Riot Client cadastrado com --launch-product: vigia a pasta do jogo, não a do cliente", () => {
  assert.deepEqual(argumentosRiot("--launch-product=valorant --launch-patchline=live"), {
    product: "valorant",
    patchline: "live",
  });
  assert.deepEqual(argumentosRiot("--launch-product=league_of_legends"), { product: "league_of_legends", patchline: "live" });
  const v = detectarRiot(RC, "--launch-product=league_of_legends --launch-patchline=live", riot);
  assert.equal(v.watchDir, "C:\\Riot Games\\League of Legends");
  assert.equal(detectarRiot(RC, "", riot), null, "só o Riot Client abre como está");
  assert.equal(detectarRiot("D:\\Jogos\\Celeste\\Celeste.exe", "", riot), null);
  assert.equal(detectarRiot("C:\\Riot Games\\League of Legends\\LeagueClient.exe", "", { ...riot, clientePadrao: null }), null);
});

test("Epic: endereço de abrir pela loja", () => {
  const m = {
    DisplayName: "Hogwarts Legacy",
    AppName: "fa4240e57a3c46b39f169041b7811293",
    CatalogNamespace: "e97659b501af4e3981d5430dad170911",
    CatalogItemId: "864c7bc2c2394f7dbd1b534aa068ff56",
    InstallLocation: "D:\\HogwartsLegacy",
  };
  assert.equal(
    enderecoEpic(m),
    "com.epicgames.launcher://apps/e97659b501af4e3981d5430dad170911%3A864c7bc2c2394f7dbd1b534aa068ff56%3Afa4240e57a3c46b39f169041b7811293?action=launch&silent=true",
  );
  const v = detectarEpic("D:\\HogwartsLegacy\\Phoenix\\Binaries\\Win64\\HogwartsLegacy.exe", [m]);
  assert.equal(v.kind, "epic");
  assert.equal(v.watchDir, "D:\\HogwartsLegacy");
  assert.equal(v.name, "Hogwarts Legacy");
  assert.equal(abrePorEndereco(v), true);
  assert.equal(detectarEpic("D:\\HogwartsLegacyMod\\x.exe", [m]), null);
  assert.equal(detectarEpic("D:\\HogwartsLegacy\\x.exe", [{ ...m, bIsIncompleteInstall: true }]), null);
  assert.equal(detectarEpic("D:\\HogwartsLegacy\\x.exe", [{ ...m, CatalogItemId: undefined }]), null);
});

test("Steam: appmanifest e steam://rungameid", () => {
  assert.deepEqual(pastaSteam("D:\\SteamLibrary\\steamapps\\common\\Celeste\\Celeste.exe"), {
    biblioteca: "D:\\SteamLibrary",
    installdir: "Celeste",
  });
  assert.equal(pastaSteam("D:\\Jogos\\Celeste\\Celeste.exe"), null);
  const acf = '"AppState"\n{\n\t"appid"\t\t"504230"\n\t"name"\t\t"Celeste"\n\t"installdir"\t\t"Celeste"\n}\n';
  const m = lerManifestoSteam(acf);
  assert.deepEqual(m, { appid: "504230", name: "Celeste", installdir: "Celeste" });
  assert.equal(lerManifestoSteam('"AppState" { "name" "x" }'), null);
  const v = detectarSteam("D:\\SteamLibrary\\steamapps\\common\\celeste\\Celeste.exe", [m]);
  assert.equal(v.target, "steam://rungameid/504230");
  assert.equal(v.watchDir, "D:\\SteamLibrary\\steamapps\\common\\celeste");
  assert.equal(descreverLaunchVia(v), "steam://rungameid/504230");
  assert.equal(detectarSteam("D:\\SteamLibrary\\steamapps\\common\\Outro\\x.exe", [m]), null);
});

test("descrição para a tela: Riot mostra exe e argumentos", () => {
  const v = detectarRiot("C:\\Riot Games\\League of Legends\\LeagueClient.exe", "", riot);
  assert.equal(abrePorEndereco(v), false);
  assert.equal(
    descreverLaunchVia(v),
    "C:\\Riot Games\\Riot Client\\RiotClientServices.exe --launch-product=league_of_legends --launch-patchline=live",
  );
});

test("detecta no disco (pastas falsas da Riot, Epic e Steam)", () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "covil-launcher-"));
  try {
    const rc = path.join(raiz, "Riot Client", "RiotClientServices.exe");
    const lol = path.join(raiz, "Jogos", "League of Legends");
    fs.mkdirSync(path.dirname(rc), { recursive: true });
    fs.writeFileSync(rc, "");
    fs.mkdirSync(path.join(lol, "Game"), { recursive: true });
    const pd = path.join(raiz, "ProgramData");
    const meta = path.join(pd, "Riot Games", "Metadata", "league_of_legends.live");
    fs.mkdirSync(meta, { recursive: true });
    fs.writeFileSync(
      path.join(meta, "league_of_legends.live.product_settings.yaml"),
      `product_install_full_path: "${lol.replace(/\\/g, "/")}"\n`,
    );
    fs.writeFileSync(path.join(pd, "Riot Games", "RiotClientInstalls.json"), JSON.stringify({ rc_default: rc }));
    const epic = path.join(pd, "Epic");
    fs.mkdirSync(epic, { recursive: true });
    fs.writeFileSync(path.join(epic, "x.item"), JSON.stringify({
      DisplayName: "Jogo Epic", AppName: "app", CatalogNamespace: "ns", CatalogItemId: "item",
      InstallLocation: path.join(raiz, "Epic", "JogoEpic"),
    }));
    fs.writeFileSync(path.join(epic, "quebrado.item"), "{");
    const steamapps = path.join(raiz, "SteamLibrary", "steamapps");
    fs.mkdirSync(path.join(steamapps, "common", "Celeste"), { recursive: true });
    fs.writeFileSync(path.join(steamapps, "appmanifest_504230.acf"), '"AppState"\n{\n\t"appid"\t\t"504230"\n\t"name"\t\t"Celeste"\n\t"installdir"\t\t"Celeste"\n}\n');

    const raizes = { riot: path.join(pd, "Riot Games"), epic };
    const v = detectarLauncher(path.join(lol, "Game", "League of Legends.exe"), "", raizes);
    assert.equal(v.kind, "riot");
    assert.equal(v.target, rc);
    assert.equal(v.watchDir, lol);
    assert.equal(detectarLauncher(path.join(raiz, "Epic", "JogoEpic", "J.exe"), "", raizes).kind, "epic");
    assert.equal(
      detectarLauncher(path.join(steamapps, "common", "Celeste", "Celeste.exe"), "", raizes).target,
      "steam://rungameid/504230",
    );
    assert.equal(detectarLauncher(path.join(raiz, "Outro", "x.exe"), "", raizes), null);
    // Argumentos próprios: Steam e Epic abririam sem eles, então abre o .exe.
    assert.equal(detectarLauncher(path.join(steamapps, "common", "Celeste", "Celeste.exe"), "-windowed", raizes), null);
    assert.equal(detectarLauncher(path.join(lol, "LeagueClient.exe"), "-x", raizes).kind, "riot");
    // Riot Client apagado: abre o .exe como antes.
    fs.rmSync(rc);
    assert.equal(detectarLauncher(path.join(lol, "LeagueClient.exe"), "", raizes), null);
  } finally {
    fs.rmSync(raiz, { recursive: true, force: true });
  }
});

test("nomes e pastas dos jogos da Riot no escaneamento", async () => {
  const { nomeSugeridoParaExe } = await import("../src/shared/scan-rules.ts");
  const { raizDoJogo, avaliarPasta } = await import("../src/shared/full-scan-rules.ts");
  assert.equal(nomeSugeridoParaExe("C:\\Riot Games\\VALORANT\\live\\VALORANT.exe"), "VALORANT");
  assert.equal(nomeSugeridoParaExe("C:\\Riot Games\\League of Legends\\Game\\League of Legends.exe"), "League of Legends");
  assert.equal(raizDoJogo("C:\\Riot Games\\VALORANT\\live"), "C:\\Riot Games\\VALORANT");
  const rc = avaliarPasta({
    folder: "C:\\Riot Games\\Riot Client",
    exes: [{ relPath: "RiotClientServices.exe", sizeBytes: 90e6 }],
    files: [],
    dirs: [],
    sizeBytes: 1e9,
  });
  assert.ok(rc.score < 25, "o Riot Client não é sugerido como jogo");
});

// ---------- Jogo da Riot movido de pasta ----------

const LOL_C = "C:\\Riot Games\\League of Legends";
const LOL_D = "D:\\Riot Games\\League of Legends";
const lolMovido = {
  exePath: LOL_C + "\\Game\\League of Legends.exe",
  workingDir: LOL_C + "\\Game",
  uninstallerPath: null,
  launchVia: {
    kind: "riot",
    target: "C:\\Riot Games\\Riot Client\\RiotClientServices.exe",
    args: "--launch-product=league_of_legends --launch-patchline=live",
    watchDir: LOL_C,
    name: "League of Legends",
  },
};
const riotEmD = {
  produtos: [{ product: "league_of_legends", patchline: "live", installDir: "D:/Riot Games/League of Legends" }],
  clientePadrao: "C:/Riot Games/Riot Client/RiotClientServices.exe",
  clientePorPasta: {},
};
/** Só existe o que está em D: (e o Riot Client em C:). */
const soEmD = (p) => /^d:/i.test(p) || /riot client/i.test(p);

test("Riot: jogo movido de C: para D: segue para a pasta nova pelo produto", () => {
  const r = relocarRiot(lolMovido, riotEmD, soEmD);
  assert.equal(r.launchVia.watchDir, LOL_D);
  assert.equal(r.launchVia.args, lolMovido.launchVia.args);
  assert.equal(r.launchVia.target, "C:\\Riot Games\\Riot Client\\RiotClientServices.exe");
  assert.equal(r.exePath, LOL_D + "\\Game\\League of Legends.exe");
  assert.equal(r.workingDir, LOL_D + "\\Game");
  assert.equal("uninstallerPath" in r, false);
});

test("Riot: TFT, mesmo produto do LoL com outra pasta gravada, também segue", () => {
  const tft = { ...lolMovido, exePath: LOL_C + "\\LeagueClient.exe", workingDir: LOL_C };
  const r = relocarRiot(tft, riotEmD, soEmD);
  assert.equal(r.exePath, LOL_D + "\\LeagueClient.exe");
  assert.equal(r.workingDir, LOL_D);
});

test("Riot: .exe que não existe na pasta nova fica como estava, mas a pasta vigiada muda", () => {
  const r = relocarRiot(lolMovido, riotEmD, (p) => soEmD(p) && !/\.exe$/i.test(p) && !/\\game$/i.test(p));
  assert.equal(r.launchVia.watchDir, LOL_D);
  assert.equal("exePath" in r, false);
  assert.equal("workingDir" in r, false);
});

test("Riot: sem mudar nada quando a pasta existe, o produto sumiu ou a pasta nova também não existe", () => {
  assert.equal(relocarRiot(lolMovido, riotEmD, () => true), null);
  assert.equal(relocarRiot(lolMovido, { ...riotEmD, produtos: [] }, soEmD), null);
  assert.equal(relocarRiot(lolMovido, riotEmD, () => false), null);
  assert.equal(relocarRiot({ ...lolMovido, launchVia: null }, riotEmD, soEmD), null);
  const steam = { ...lolMovido, launchVia: { ...lolMovido.launchVia, kind: "steam" } };
  assert.equal(relocarRiot(steam, riotEmD, soEmD), null);
});
