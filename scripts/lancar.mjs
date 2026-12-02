// Lança uma versão nova do Covil: testa, sobe a versão, gera o instalador e
// publica no GitHub Releases. O Covil instalado acha a versão nova sozinho.
//
//   npm run lancar                 # 0.2.0 -> 0.2.1 (correção)
//   npm run lancar -- minor        # 0.2.0 -> 0.3.0 (novidade)
//   npm run lancar -- minor "Busca mais rápida e capas maiores"
//
// Precisa do GitHub CLI (`gh`) logado na conta dona do repositório.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const raiz = path.resolve(import.meta.dirname, "..");
const [tipo = "patch", ...resto] = process.argv.slice(2);
const notas = resto.join(" ").trim();

if (!["patch", "minor", "major"].includes(tipo)) {
  console.error(`Tipo "${tipo}" não existe. Use patch, minor ou major.`);
  process.exit(1);
}

function rodar(cmd, args, { capturar = false } = {}) {
  console.log(`\n> ${cmd} ${args.join(" ")}`);
  const saida = execFileSync(cmd, args, {
    cwd: raiz,
    stdio: capturar ? ["ignore", "pipe", "inherit"] : "inherit",
    // npm é um .cmd no Windows e precisa do shell; git e gh não (e assim os
    // textos com espaço chegam inteiros). Por isso nenhum argumento do npm tem espaço.
    shell: cmd === "npm" && process.platform === "win32",
    encoding: "utf8",
  });
  return capturar ? saida.trim() : "";
}

// 1. Nada pendente: a versão lançada tem que ser exatamente o que está no git.
const pendente = rodar("git", ["status", "--porcelain"], { capturar: true });
if (pendente) {
  console.error("\nTem alteração sem commit. Faça o commit antes de lançar:\n" + pendente);
  process.exit(1);
}
rodar("gh", ["auth", "status"]);

// 2. Testes e tipos antes de mexer na versão.
rodar("npm", ["test"]);
rodar("npm", ["run", "typecheck"]);

// 3. Sobe a versão (commit + tag vX.Y.Z) e gera o instalador.
rodar("npm", ["version", tipo, "--no-git-tag-version"]);
const { version } = JSON.parse(fs.readFileSync(path.join(raiz, "package.json"), "utf8"));
rodar("git", ["add", "package.json", "package-lock.json"]);
rodar("git", ["commit", "-m", `Versão ${version}`]);
rodar("git", ["tag", "-a", `v${version}`, "-m", `Covil ${version}`]);
// Cada versão sai numa pasta própria (release/X.Y.Z): nada de apagar a
// anterior, que o Explorer ou o antivírus podem estar segurando.
const saida = `release/${version}`;
rodar("npm", ["exec", "--", "electron-vite", "build"]);
rodar("npm", ["exec", "--", "electron-builder", "--win", `--config.directories.output=${saida}`]);

const instalador = `${saida}/Covil-Setup-${version}.exe`;
const arquivos = [instalador, `${instalador}.blockmap`, `${saida}/latest.yml`];
for (const a of arquivos) {
  if (!fs.existsSync(path.join(raiz, a))) {
    console.error(`\nFaltou ${a}. O build não gerou o que o atualizador precisa.`);
    process.exit(1);
  }
}

// 4. Envia o código e publica a versão.
rodar("git", ["push", "--follow-tags"]);
const notasArgs = notas ? ["--notes", notas] : ["--generate-notes"];
rodar("gh", ["release", "create", `v${version}`, ...arquivos, "--title", `Covil ${version}`, ...notasArgs]);

console.log(`\nCovil ${version} publicado. Quem tem o Covil aberto vê o aviso em até 4 horas (ou ao abrir).`);
