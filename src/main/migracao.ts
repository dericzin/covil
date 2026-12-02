import fs from "node:fs";
import path from "node:path";

// O app se chamava "Biblioteca" e guardava tudo em %APPDATA%\Biblioteca.
// Agora é "Covil" (%APPDATA%\Covil). Na primeira abertura, copia a biblioteca
// antiga para a pasta nova. A pasta antiga fica intacta, como backup.

/** Arquivos e pastas do app. O resto (cache do Chromium etc.) não precisa vir. */
const ITENS = ["library.json", "recusados.json", "covers"];

export type ResultadoDaMigracao = "migrado" | "ja-tem-dados" | "nada-para-migrar";

export function migrarPastaAntiga(antiga: string, nova: string): ResultadoDaMigracao {
  if (path.resolve(antiga).toLowerCase() === path.resolve(nova).toLowerCase()) return "nada-para-migrar";
  if (fs.existsSync(path.join(nova, "library.json"))) return "ja-tem-dados";
  if (!fs.existsSync(path.join(antiga, "library.json"))) return "nada-para-migrar";

  fs.mkdirSync(nova, { recursive: true });
  // library.json por último: se a cópia parar no meio, a próxima abertura tenta de novo.
  for (const item of [...ITENS.filter((i) => i !== "library.json"), "library.json"]) {
    const origem = path.join(antiga, item);
    if (!fs.existsSync(origem)) continue;
    fs.cpSync(origem, path.join(nova, item), { recursive: true, force: false, errorOnExist: false });
  }
  fs.writeFileSync(
    path.join(antiga, "LEIA-ME - mudou para Covil.txt"),
    `Este app agora se chama Covil. A biblioteca foi copiada para:\r\n${nova}\r\n\r\n` +
      "Esta pasta ficou como backup e pode ser apagada quando quiser.\r\n",
    "utf8",
  );
  return "migrado";
}
