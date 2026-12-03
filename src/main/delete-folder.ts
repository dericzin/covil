// Confere no disco se a pasta de um jogo sem desinstalador pode ser apagada e
// mede o tamanho dela. As travas são as de src/shared/delete-folder-rules.ts.
// Sem Electron, para os testes rodarem com pastas falsas.

import fs from "node:fs";
import path from "node:path";
import { podeApagarPasta, type PedidoDeApagar, type PodeApagar } from "../shared/delete-folder-rules.ts";

/** O caminho de verdade (sem nome curto nem junção), ou o próprio se não existe. */
function real(p: string): string {
  try {
    return fs.realpathSync.native(p);
  } catch {
    return path.resolve(p);
  }
}

/** As travas valem para o caminho escrito e para o de verdade. */
export function conferirPasta(p: PedidoDeApagar): PodeApagar {
  try {
    const st = fs.lstatSync(p.pasta);
    if (st.isSymbolicLink() || !st.isDirectory()) {
      return { ok: false, motivo: "Isso é um atalho para outra pasta, não a pasta do jogo." };
    }
    if (!fs.statSync(p.exePath).isFile()) throw new Error("sem exe");
  } catch {
    return { ok: false, motivo: "Não achei o executável do jogo nessa pasta. Confere o caminho em Editar." };
  }
  const escrito = podeApagarPasta(p);
  if (!escrito.ok) return escrito;
  const ambos = (lista: string[]) => lista.filter(Boolean).flatMap((x) => [x, real(x)]);
  return podeApagarPasta({
    ...p,
    pasta: real(p.pasta),
    exePath: real(p.exePath),
    outrosJogos: p.outrosJogos.map((g) => ({ name: g.name, exePath: real(g.exePath) })),
    intocaveis: ambos(p.intocaveis),
    pessoais: ambos(p.pessoais),
    pastasDeJogos: ambos(p.pastasDeJogos),
    temporaria: p.temporaria ? real(p.temporaria) : null,
  });
}

/** Soma dos arquivos da pasta, sem entrar em atalhos/junções. */
export async function tamanhoDaPasta(pasta: string): Promise<number> {
  let total = 0;
  const fila = [pasta];
  while (fila.length) {
    const atual = fila.pop()!;
    let itens: fs.Dirent[];
    try {
      itens = await fs.promises.readdir(atual, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of itens) {
      const p = path.join(atual, e.name);
      if (e.isDirectory()) fila.push(p);
      else if (e.isFile()) {
        try {
          total += (await fs.promises.stat(p)).size;
        } catch {
          /* sumiu no meio */
        }
      }
    }
  }
  return total;
}
