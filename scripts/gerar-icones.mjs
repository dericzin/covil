// Gera os ícones do Covil a partir dos SVGs em build/:
//   build/icon.ico (16, 24, 32, 48, 64, 128, 256), build/icon.png (512),
//   build/icons/<n>x<n>.png e src/renderer/src/assets/logo.svg (cópia para a interface).
// Uso: npm run icones
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const build = path.join(raiz, "build");
const grande = fs.readFileSync(path.join(build, "logo.svg"), "utf8");
const pequeno = fs.readFileSync(path.join(build, "logo-pequeno.svg"), "utf8");

/** Até 24 px usa o desenho simplificado. */
function png(tamanho) {
  const svg = tamanho <= 24 ? pequeno : grande;
  return new Resvg(svg, { fitTo: { mode: "width", value: tamanho } }).render().asPng();
}

/** .ico com as imagens em PNG (aceito pelo Windows desde o Vista e pelo electron-builder). */
function ico(imagens) {
  const cabecalho = Buffer.alloc(6);
  cabecalho.writeUInt16LE(0, 0);
  cabecalho.writeUInt16LE(1, 2);
  cabecalho.writeUInt16LE(imagens.length, 4);
  const entradas = [];
  let offset = 6 + 16 * imagens.length;
  for (const { tamanho, dados } of imagens) {
    const e = Buffer.alloc(16);
    e.writeUInt8(tamanho >= 256 ? 0 : tamanho, 0);
    e.writeUInt8(tamanho >= 256 ? 0 : tamanho, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(dados.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += dados.length;
    entradas.push(e);
  }
  return Buffer.concat([cabecalho, ...entradas, ...imagens.map((i) => i.dados)]);
}

const pastaPngs = path.join(build, "icons");
fs.mkdirSync(pastaPngs, { recursive: true });
const imagens = [];
for (const tamanho of [16, 24, 32, 48, 64, 128, 256]) {
  const dados = png(tamanho);
  fs.writeFileSync(path.join(pastaPngs, `${tamanho}x${tamanho}.png`), dados);
  imagens.push({ tamanho, dados });
}
fs.writeFileSync(path.join(pastaPngs, "512x512.png"), png(512));
fs.writeFileSync(path.join(build, "icon.png"), png(512));
fs.writeFileSync(path.join(build, "icon.ico"), ico(imagens));
console.log(`Ícones gerados em ${path.relative(raiz, build)}`);
