// Aspas dos comandos do PowerShell (jogar como administrador e desinstalar).
import test from "node:test";
import assert from "node:assert/strict";
import { aspasPS } from "../src/shared/powershell.ts";

test("aspa simples comum é escapada", () => {
  assert.equal(aspasPS("D:\Jogos\Assassin's Creed"), "'D:\Jogos\Assassin''s Creed'");
});

test("aspas tipográficas também são escapadas", () => {
  assert.equal(aspasPS("D:\Jogos\Baldur’s Gate"), "'D:\Jogos\Baldur’’s Gate'");
  assert.equal(aspasPS("‘a‚b‛"), "'‘‘a‚‚b‛‛'");
});

test("caminho sem aspas fica igual", () => {
  assert.equal(aspasPS("C:\Games\Stray\Stray.exe"), "'C:\Games\Stray\Stray.exe'");
});
