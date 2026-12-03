import test from "node:test";
import assert from "node:assert/strict";
import {
  appidDoEndereco,
  arquivosDoCacheSteam,
  chaveSteamGridDbValida,
  ehArquivoDeCapaSteam,
  ehImagemDeCapaLocal,
  ehRetrato,
  escolherMelhor,
  hostDeCapaPermitido,
  limparNomeParaBusca,
  nomeBomParaBuscaAutomatica,
  ordenarPorSemelhanca,
  resultadoCerto,
  semelhanca,
  urlDaCapaSteam,
} from "../src/shared/cover-rules.ts";

test("limpa nome de repack, versão e edição antes de buscar", () => {
  const casos = [
    ["Hollow Knight", "Hollow Knight"],
    ["Hollow.Knight.v1.5.78-FitGirl", "Hollow Knight"],
    ["Elden Ring [FitGirl Repack]", "Elden Ring"],
    ["Elden Ring - Deluxe Edition v1.10 + 3 DLCs", "Elden Ring"],
    ["Cyberpunk 2077 Ultimate Edition (v2.1) [DODI Repack]", "Cyberpunk 2077"],
    ["The Witcher 3 Wild Hunt Game of the Year Edition", "The Witcher 3 Wild Hunt"],
    ["Stray-CODEX", "Stray"],
    ["Hades II Build 17351822", "Hades II"],
    ["Red Dead Redemption 2 - ElAmigos", "Red Dead Redemption 2"],
    ["Sekiro Shadows Die Twice GOTY", "Sekiro Shadows Die Twice"],
    ["Fallout 4 v1.10.163 x64 Repack", "Fallout 4"],
    ["God of War Ragnarök v1.0.668", "God of War Ragnarök"],
    ["Hogwarts Legacy Deluxe", "Hogwarts Legacy"],
    ["Mr. Prepper", "Mr. Prepper"],
    ["DOOM Eternal", "DOOM Eternal"],
    ["Half-Life 2", "Half-Life 2"],
    ["Resident Evil 4 (2023) [FitGirl Repack]", "Resident Evil 4"],
    ["Baldur's Gate 3 - Digital Deluxe Edition", "Baldur's Gate 3"],
    ["Dark_Souls_III_TENOKE", "Dark Souls III"],
    ["Terraria™", "Terraria"],
  ];
  for (const [entrada, esperado] of casos) assert.equal(limparNomeParaBusca(entrada), esperado, entrada);
});

test("nome que some inteiro na limpeza volta como veio", () => {
  assert.equal(limparNomeParaBusca("Repack"), "Repack");
  assert.equal(limparNomeParaBusca("  1.0.2 "), "1.0.2");
});

test("semelhança: igual vale 1, romano é número, pontuação não conta", () => {
  assert.equal(semelhanca("Hollow Knight", "Hollow Knight"), 1);
  assert.equal(semelhanca("Dark Souls 3", "DARK SOULS™ III"), 1);
  assert.equal(semelhanca("Baldurs Gate 3", "Baldur's Gate 3"), 1);
  assert.equal(semelhanca("Sekiro Shadows Die Twice", "Sekiro™: Shadows Die Twice - GOTY Edition"), 1);
});

test("semelhança: sequência diferente e DLC pesam", () => {
  assert.ok(semelhanca("Dark Souls 3", "Dark Souls II") < 0.8);
  assert.ok(semelhanca("Hollow Knight", "Hollow Knight: Silksong") < semelhanca("Hollow Knight", "Hollow Knight"));
  assert.ok(semelhanca("Hollow Knight", "Hollow Knight: Silksong") < 0.85);
  assert.equal(semelhanca("Stray", "Portal"), 0);
  assert.equal(semelhanca("", "Portal"), 0);
});

test("escolher o melhor: só aceita resultado parecido de verdade", () => {
  const r = [{ nome: "Hollow Knight: Silksong" }, { nome: "Hollow Knight" }, { nome: "Hollow Knight Soundtrack" }];
  assert.equal(escolherMelhor("Hollow Knight", r)?.nome, "Hollow Knight");
  assert.equal(escolherMelhor("Jogo Que Não Existe", r), null);
  assert.equal(escolherMelhor("Stray", []), null);
  assert.equal(escolherMelhor("Elden Ring", [{ nome: "ELDEN RING" }, { nome: "ELDEN RING NIGHTREIGN" }])?.nome, "ELDEN RING");
});

test("ordenar por semelhança mantém a ordem nos empates", () => {
  const r = [{ nome: "B Game" }, { nome: "Portal 2" }, { nome: "Portal" }, { nome: "A Game" }];
  assert.deepEqual(
    ordenarPorSemelhanca("Portal", r).map((x) => x.nome),
    ["Portal", "Portal 2", "B Game", "A Game"],
  );
});

test("appid do endereço da Steam", () => {
  assert.equal(appidDoEndereco("steam://rungameid/367520"), "367520");
  assert.equal(appidDoEndereco("steam://run/570"), "570");
  assert.equal(appidDoEndereco("com.epicgames.launcher://apps/x"), null);
});

test("URL da capa da Steam: caminho com hash quando há, senão o antigo", () => {
  assert.equal(
    urlDaCapaSteam("1030300", {
      asset_url_format: "steam/apps/1030300/${FILENAME}?t=1",
      library_capsule: "abc/library_capsule.jpg",
      library_capsule_2x: "abc/library_capsule_2x.jpg",
    }),
    "https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/1030300/abc/library_capsule_2x.jpg?t=1",
  );
  assert.equal(
    urlDaCapaSteam("367520", null),
    "https://cdn.cloudflare.steamstatic.com/steam/apps/367520/library_600x900_2x.jpg",
  );
  assert.equal(urlDaCapaSteam("1", { asset_url_format: "x/${FILENAME}" }), urlDaCapaSteam("1"));
});

test("cache da Steam: layout novo (pasta) e antigo (arquivo solto)", () => {
  const a = arquivosDoCacheSteam("570");
  assert.ok(a.includes("570\\library_600x900.jpg"));
  assert.ok(a.includes("570_library_600x900.jpg"));
  assert.ok(ehArquivoDeCapaSteam("library_600x900.jpg"));
  assert.ok(ehArquivoDeCapaSteam("library_capsule_2x.jpg"));
  assert.ok(!ehArquivoDeCapaSteam("header.jpg"));
  assert.ok(!ehArquivoDeCapaSteam("library_hero.jpg"));
});

test("imagens de capa que vêm na pasta do jogo", () => {
  for (const ok of ["cover.jpg", "Cover.PNG", "poster.webp", "boxart.png", "box_art.jpg", "folder.jpg", "capa.jpg", "cover_600x900.jpg"]) {
    assert.ok(ehImagemDeCapaLocal(ok), ok);
  }
  for (const nao of ["icon.png", "logo.png", "screenshot1.jpg", "header.jpg", "cover.exe", "background.jpg"]) {
    assert.ok(!ehImagemDeCapaLocal(nao), nao);
  }
});

test("retrato: 600x900 sim, paisagem e ícone não", () => {
  assert.ok(ehRetrato(600, 900));
  assert.ok(ehRetrato(300, 400));
  assert.ok(!ehRetrato(460, 215));
  assert.ok(!ehRetrato(256, 256));
  assert.ok(!ehRetrato(32, 48));
  assert.ok(!ehRetrato(300, 900));
});

test("chave da SteamGridDB e hosts permitidos", () => {
  assert.ok(chaveSteamGridDbValida("0123456789abcdef0123456789ABCDEF"));
  assert.ok(chaveSteamGridDbValida("  0123456789abcdef0123456789abcdef  "));
  assert.ok(!chaveSteamGridDbValida("curta"));
  assert.ok(hostDeCapaPermitido("https://cdn2.steamgriddb.com/grid/abc.png"));
  assert.ok(hostDeCapaPermitido("https://shared.cloudflare.steamstatic.com/store_item_assets/x.jpg"));
  assert.ok(!hostDeCapaPermitido("http://cdn2.steamgriddb.com/grid/abc.png"));
  assert.ok(!hostDeCapaPermitido("https://steamgriddb.com.evil.net/x.png"));
  assert.ok(!hostDeCapaPermitido("file:///C:/Windows/x.png"));
  assert.ok(!hostDeCapaPermitido("lixo"));
});

test("capa certa ao adicionar: aplica quando o nome é igual e único", () => {
  const r = (...nomes) => nomes.map((nome) => ({ nome }));
  const casos = [
    ["Hollow.Knight.v1.5.78-FitGirl", r("Hollow Knight: Silksong", "Hollow Knight", "Hollow Knight - Official Soundtrack"), "Hollow Knight"],
    ["Elden Ring [FitGirl Repack]", r("ELDEN RING", "ELDEN RING NIGHTREIGN"), "ELDEN RING"],
    ["Dark Souls 3", r("DARK SOULS™ III", "DARK SOULS™ II"), "DARK SOULS™ III"],
    ["The Witcher 3 Wild Hunt GOTY", r("The Witcher® 3: Wild Hunt", "The Witcher 2"), "The Witcher® 3: Wild Hunt"],
    ["Stray-CODEX", r("Stray", "Stray Souls"), "Stray"],
    ["Baldurs Gate 3", r("Baldur's Gate 3"), "Baldur's Gate 3"],
  ];
  for (const [nome, resultados, esperado] of casos) {
    assert.equal(resultadoCerto(nome, resultados)?.nome, esperado, nome);
  }
});

test("capa certa ao adicionar: na dúvida, não aplica", () => {
  const r = (...nomes) => nomes.map((nome) => ({ nome }));
  const casos = [
    // Parecido não basta.
    ["Hollow Knight", r("Hollow Knight: Silksong")],
    ["Cyberpunk", r("Cyberpunk 2077")],
    ["Resident Evil", r("Resident Evil 4", "Resident Evil Village")],
    ["Dark Souls 3", r("DARK SOULS™ II")],
    // Dois iguais: qual dos dois?
    ["DOOM", r("DOOM", "Doom", "DOOM Eternal")],
    // Nome genérico de pasta ou de .exe.
    ["Game", r("Game")],
    ["Launcher", r("Launcher")],
    ["x64", r("x64")],
    ["2077", r("2077")],
    // Nada achado.
    ["Jogo Que Não Existe", r()],
  ];
  for (const [nome, resultados] of casos) assert.equal(resultadoCerto(nome, resultados), null, nome);
});

test("nome bom para busca automática", () => {
  assert.ok(nomeBomParaBuscaAutomatica("Hollow Knight"));
  assert.ok(nomeBomParaBuscaAutomatica("Hades II Build 123"));
  assert.ok(!nomeBomParaBuscaAutomatica("Game"));
  assert.ok(!nomeBomParaBuscaAutomatica("bin"));
  assert.ok(!nomeBomParaBuscaAutomatica("GO"));
  assert.ok(!nomeBomParaBuscaAutomatica("1.0.2"));
});
