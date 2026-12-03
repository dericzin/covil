// Desinstalar pela loja (Steam, Riot, Epic): .vdf/.acf, escolha da loja e acompanhamento.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  desinstalarPelaLoja,
  jogoSumiu,
  lerBibliotecasSteam,
  lerVdf,
} from "../src/shared/store-uninstall-rules.ts";
import { manifestosSteam } from "../src/main/launcher-detect.ts";
import { acompanharLoja } from "../src/main/uninstaller.ts";

const B = "\\"; // uma barra invertida
const caminho = (...p) => p.join(B);

const VDF = [
  '"libraryfolders"',
  "{",
  '\t"0"',
  "\t{",
  '\t\t"path"\t\t"C:\\\\Program Files (x86)\\\\Steam"',
  '\t\t"label"\t\t""',
  '\t\t"apps"',
  "\t\t{",
  '\t\t\t"228980"\t\t"128606066"',
  "\t\t}",
  "\t}",
  '\t"1"',
  "\t{",
  '\t\t"path"\t\t"D:\\\\SteamLibrary"',
  '\t\t"totalsize"\t\t"1000097181696"',
  '\t\t"apps"',
  "\t\t{",
  '\t\t\t"507010"\t\t"3366425256"',
  '\t\t\t"1623730"\t\t"39904860007"',
  "\t\t}",
  "\t}",
  "}",
].join("\n");

test("lê as bibliotecas e os appids do libraryfolders.vdf", () => {
  assert.deepEqual(lerBibliotecasSteam(VDF), [
    { path: caminho("C:", "Program Files (x86)", "Steam"), appids: ["228980"] },
    { path: caminho("D:", "SteamLibrary"), appids: ["507010", "1623730"] },
  ]);
});

test("aceita o formato antigo do libraryfolders.vdf e ignora lixo", () => {
  const antigo = '"LibraryFolders"\n{\n\t"TimeNextStatsReport"\t\t"1"\n\t"1"\t\t"E:\\\\Jogos\\\\Steam"\n}';
  assert.deepEqual(lerBibliotecasSteam(antigo), [{ path: caminho("E:", "Jogos", "Steam"), appids: [] }]);
  assert.deepEqual(lerBibliotecasSteam(""), []);
  assert.deepEqual(lerBibliotecasSteam("isso não é vdf"), []);
});

test("lê .acf com aspas escapadas", () => {
  const acf = '"AppState"\n{\n\t"appid"\t\t"1623730"\n\t"name"\t\t"Palworld \\"Early\\""\n\t"installdir"\t\t"Palworld"\n}';
  const o = lerVdf(acf);
  assert.equal(o.AppState.appid, "1623730");
  assert.equal(o.AppState.name, 'Palworld "Early"');
});

const steamDados = (porBib) => ({ steam: { manifestosPorBiblioteca: porBib }, riot: null, epic: null });

test("jogo da Steam: appid pelo installdir da mesma biblioteca", () => {
  const exe = caminho("D:", "SteamLibrary", "steamapps", "common", "Palworld", "Palworld.exe");
  const r = desinstalarPelaLoja(
    exe,
    steamDados({
      [caminho("C:", "Program Files (x86)", "Steam")]: [{ appid: "1", name: "Outro", installdir: "Palworld" }],
      [caminho("D:", "SteamLibrary")]: [{ appid: "1623730", name: "Palworld", installdir: "palworld" }],
    }),
  );
  assert.equal(r.kind, "steam");
  assert.equal(r.target, "steam://uninstall/1623730");
  assert.equal(r.label, "Steam (appid 1623730)");
  assert.equal(r.folder, caminho("D:", "SteamLibrary", "steamapps", "common", "Palworld"));
  assert.equal(r.marker, caminho("D:", "SteamLibrary", "steamapps", "appmanifest_1623730.acf"));
  assert.deepEqual(r.args, []);
});

test("Steam sem instalação ou sem appid: não é pela loja", () => {
  const exe = caminho("D:", "SteamLibrary", "steamapps", "common", "Palworld", "Palworld.exe");
  assert.equal(desinstalarPelaLoja(exe, { steam: null, riot: null, epic: null }), null);
  assert.equal(desinstalarPelaLoja(exe, steamDados({ [caminho("D:", "SteamLibrary")]: [] })), null);
  // Fora de steamapps\common: nem olha a Steam.
  const solto = caminho("D:", "Jogos", "Palworld", "Palworld.exe");
  assert.equal(desinstalarPelaLoja(solto, steamDados({ [caminho("D:", "SteamLibrary")]: [{ appid: "1", name: "P", installdir: "Palworld" }] })), null);
});

test("Riot: o mesmo comando de Programas instalados", () => {
  const rc = "C:/Riot Games/Riot Client/RiotClientServices.exe";
  const r = desinstalarPelaLoja(caminho("C:", "Riot Games", "VALORANT", "live", "VALORANT.exe"), {
    steam: null,
    epic: null,
    riot: {
      produtos: [{ product: "valorant", patchline: "live", installDir: "C:/Riot Games/VALORANT/live" }],
      clientePadrao: rc,
      clientePorPasta: {},
    },
  });
  assert.equal(r.kind, "riot");
  assert.deepEqual(r.args, ["--uninstall-product=valorant", "--uninstall-patchline=live"]);
  assert.equal(r.label, "Riot Client (valorant, live)");
});

test("Epic: abre o launcher (sem endereço de desinstalar)", () => {
  const r = desinstalarPelaLoja(caminho("D:", "Epic", "Hades", "Hades.exe"), {
    steam: null,
    riot: null,
    epic: {
      launcher: "C:/Epic/EpicGamesLauncher.exe",
      manifestos: [{ DisplayName: "Hades", AppName: "Min", CatalogNamespace: "ns", CatalogItemId: "it", InstallLocation: "D:/Epic/Hades" }],
    },
  });
  assert.equal(r.kind, "epic");
  assert.equal(r.target, "C:/Epic/EpicGamesLauncher.exe");
});

test("jogo sumiu quando o .exe ou o appmanifest some", () => {
  const tem = (lista) => (p) => lista.includes(p);
  assert.equal(jogoSumiu("a.exe", "m.acf", tem(["a.exe", "m.acf"])), false);
  assert.equal(jogoSumiu("a.exe", "m.acf", tem(["a.exe"])), true);
  assert.equal(jogoSumiu("a.exe", null, tem([])), true);
  assert.equal(jogoSumiu("a.exe", null, tem(["a.exe"])), false);
});

// ---------- Com uma biblioteca da Steam falsa no disco ----------

test("acha o appid lendo os appmanifest de uma biblioteca falsa", () => {
  const bib = fs.mkdtempSync(path.join(os.tmpdir(), "covil-steam-"));
  const apps = path.join(bib, "steamapps");
  fs.mkdirSync(path.join(apps, "common", "Celeste"), { recursive: true });
  fs.writeFileSync(path.join(apps, "common", "Celeste", "Celeste.exe"), "x");
  fs.writeFileSync(path.join(apps, "appmanifest_504230.acf"), '"AppState"\n{\n\t"appid"\t\t"504230"\n\t"name"\t\t"Celeste"\n\t"installdir"\t\t"Celeste"\n}');
  fs.writeFileSync(path.join(apps, "appmanifest_1.acf"), '"AppState"\n{\n\t"appid"\t\t"1"\n\t"installdir"\t\t"Outro"\n}');
  const r = desinstalarPelaLoja(path.join(apps, "common", "Celeste", "Celeste.exe"), steamDados({ [bib]: manifestosSteam(bib) }));
  assert.equal(r.target, "steam://uninstall/504230");
  assert.equal(r.marker, path.join(apps, "appmanifest_504230.acf"));
});

// ---------- Acompanhar a loja (relógio e disco falsos) ----------

function simular({ someNa = Infinity, pararNa = Infinity, apagaPasta = true }) {
  let relogio = 0;
  let voltas = 0;
  const existentes = new Set(["jogo.exe", "manifesto.acf", "pasta"]);
  return {
    exePath: "jogo.exe",
    pasta: "pasta",
    marcador: "manifesto.acf",
    parar: () => voltas >= pararNa,
    existe: (p) => existentes.has(p),
    esperar: async (ms) => {
      relogio += ms;
      voltas++;
      if (voltas === someNa) {
        existentes.delete("manifesto.acf");
        if (apagaPasta) existentes.delete("pasta");
      }
    },
    agora: () => relogio,
  };
}

test("Steam: o appmanifest some e o jogo sai", async () => {
  assert.deepEqual(await acompanharLoja(simular({ someNa: 5 })), { status: "removido", sobrouPasta: false });
});

test("Steam: pasta com saves sobrando", async () => {
  assert.deepEqual(await acompanharLoja(simular({ someNa: 2, apagaPasta: false })), {
    status: "removido",
    sobrouPasta: true,
  });
});

test("'Cancelei na Steam': para de esperar e nada muda", async () => {
  assert.deepEqual(await acompanharLoja(simular({ pararNa: 3 })), { status: "continua", cancelouAdmin: false });
});

test("sem resposta da loja por muito tempo: desiste", async () => {
  assert.equal((await acompanharLoja(simular({}))).status, "continua");
});
