// Jogo sem desinstalador: o Desinstalar manda a pasta do jogo para a Lixeira.
// Isso mexe em arquivo do usuário, então aqui ficam as travas: na dúvida,
// recusa. Regras puras, testadas em tests/delete-folder.test.mjs.

import path from "node:path";
import { dentroDe, normalizarCaminho, pastaSteam } from "./launcher-rules.ts";
import { pastaDoJogo } from "./uninstall-rules.ts";

const win = path.win32;

/** Nomes de pasta que juntam várias coisas: nunca são a pasta de um jogo só. */
const PASTAS_DE_COLECAO =
  /^(jogos|meus jogos|games|my games|repacks|torrents|emuladores|emulators|roms|steam|steamlibrary|steamapps|common|epic games|riot games|gog games|xboxgames|programas|apps|users|usu[aá]rios|public|p[uú]blico|desktop|[aá]rea de trabalho|documents|documentos|downloads|pictures|imagens|music|m[uú]sicas|videos|v[ií]deos|saved games|appdata|temp|tmp|onedrive( - .*)?)$/i;

/** Pastas do Windows e de programas, em qualquer disco: nada lá dentro é apagado. */
const DO_SISTEMA = /^(windows|windows\.old|program files|program files \(x86\)|programdata|\$recycle\.bin|system volume information|recovery|boot|efi|perflogs|msocache)$/i;

export interface PedidoDeApagar {
  /** Pasta que se quer apagar. */
  pasta: string;
  exePath: string;
  /** Os outros jogos da biblioteca. */
  outrosJogos: { name: string; exePath: string }[];
  /** Jogo de loja (Steam, Riot, Epic): desinstala pela loja. */
  deLoja: boolean;
  /** Nem elas, nem nada dentro, nem pasta que as contenha (Windows, o Covil e os dados dele...). */
  intocaveis: string[];
  /** Nem elas nem pasta que as contenha; o que está dentro pode (Desktop, Documentos, Downloads...). */
  pessoais: string[];
  /** Pastas de jogos que o Covil vigia: guardam vários jogos. */
  pastasDeJogos: string[];
  /** %TEMP%: a única parte do AppData em que uma subpasta pode ser apagada. */
  temporaria: string | null;
}

export type PodeApagar = { ok: true } | { ok: false; motivo: string };

const nao = (motivo: string): PodeApagar => ({ ok: false, motivo });

/** A pasta do jogo (a mesma conta do Desinstalar, sem desinstalador). */
export function pastaParaApagar(exePath: string): string {
  return pastaDoJogo(exePath, null);
}

export function podeApagarPasta(p: PedidoDeApagar): PodeApagar {
  if (p.deLoja || pastaSteam(p.exePath)) return nao("É jogo de loja: quem desinstala é a própria loja.");
  if (!/^[a-z]:[\\/]/i.test(p.pasta) || !/^[a-z]:[\\/]/i.test(p.exePath)) {
    return nao("Só apago pasta de um disco do PC (nada de rede ou caminho incompleto).");
  }
  const pasta = win.resolve(p.pasta).replace(/\\+$/, "");
  const partes = pasta.split("\\").filter(Boolean).slice(1); // sem a letra do disco
  if (!partes.length) return nao("Isso é um disco inteiro.");
  // O Windows ignora ponto e espaço no fim do nome: "Windows." é "Windows".
  if (partes.some((s) => /[. ]$/.test(s) || s.includes("~"))) return nao("O caminho tem um nome estranho; não arrisco.");

  if (!dentroDe(win.resolve(p.exePath), pasta) || normalizarCaminho(win.resolve(p.exePath)) === normalizarCaminho(pasta)) {
    return nao("O executável do jogo não está dentro dessa pasta.");
  }
  if (DO_SISTEMA.test(partes[0]!)) return nao("É uma pasta do Windows ou de programas.");
  if (partes[0]!.toLowerCase() === "users" && partes.length <= 2) return nao("É a pasta de um usuário do Windows.");

  const nome = partes[partes.length - 1]!;
  if (PASTAS_DE_COLECAO.test(nome)) return nao(`"${nome}" é uma pasta que guarda várias coisas, não só este jogo.`);

  const naTemporaria =
    !!p.temporaria && dentroDe(pasta, p.temporaria) && normalizarCaminho(pasta) !== normalizarCaminho(p.temporaria);
  if (!naTemporaria && partes.some((s) => s.toLowerCase() === "appdata")) {
    return nao("Fica dentro do AppData, onde os programas guardam dados.");
  }

  for (const i of p.intocaveis.filter(Boolean)) {
    if (dentroDe(pasta, i) || dentroDe(i, pasta)) return nao(`Mexeria numa pasta protegida (${i}).`);
  }
  for (const pessoal of p.pessoais.filter(Boolean)) {
    if (dentroDe(pessoal, pasta)) return nao(`Levaria junto uma pasta sua (${pessoal}).`);
  }
  for (const d of p.pastasDeJogos.filter(Boolean)) {
    if (dentroDe(d, pasta)) return nao(`É (ou contém) uma pasta de jogos que o Covil vigia (${d}).`);
  }

  for (const outro of p.outrosJogos) {
    if (dentroDe(win.resolve(outro.exePath), pasta)) return nao(`${outro.name} também está nessa pasta.`);
    const dele = pastaDoJogo(outro.exePath, null);
    if (!PASTAS_DE_COLECAO.test(win.basename(dele)) && win.dirname(dele) !== dele && dentroDe(pasta, dele)) {
      return nao(`Essa pasta faz parte de ${outro.name}.`);
    }
  }
  return { ok: true };
}
