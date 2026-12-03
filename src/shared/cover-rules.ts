// Capas em retrato (600x900, como a biblioteca da Steam).
//
// De onde vêm, na ordem em que o Covil tenta:
// 1. Arte que já está no PC: o cache da biblioteca da Steam
//    (Steam\appcache\librarycache\<appid>\...\library_600x900.jpg) e imagens
//    em retrato que vieram na pasta do jogo (cover.jpg, poster.png...).
// 2. SteamGridDB, se o usuário colou a chave dele em Configurações.
// 3. Loja da Steam (busca pública + CDN), sem chave.
//
// Regras puras: limpar o nome, comparar com os resultados e montar endereços.
// Testadas em tests/cover-rules.test.mjs.

/** Grupos de repack e cena: nunca fazem parte do nome do jogo. */
const GRUPOS =
  "repack|repacks|fitgirl|dodi|elamigos|kaos|xatab|r\\.?g\\.? mechanics|mechanics|decepticon|chovka|codex|plaza|skidrow|reloaded|cpy|empress|tenoke|rune|flt|fairlight|razor1911|hoodlum|prophet|darksiders|tinyiso|goldberg|gog|portable|steamrip|anadius|onlinefix|online-fix";

/** Edições: "Deluxe Edition", "Game of the Year Edition", "GOTY". */
const EDICOES =
  "(?:digital\\s+)?deluxe|ultimate|gold|premium|standard|complete|definitive|enhanced|special|collector'?s|anniversary|game\\s+of\\s+the\\s+year|goty|director'?s\\s+cut|remastered|legendary|launch|platinum";

/**
 * Nome do jogo pronto para buscar capa: sem versão, grupo de repack, edição,
 * arquitetura e sobras de nome de pasta ("Hollow.Knight.v1.5-FitGirl").
 */
export function limparNomeParaBusca(nome: string): string {
  let s = ` ${nome} `;
  s = s.replace(/\[[^\]]*\]|\([^)]*\)|\{[^}]*\}/g, " "); // [FitGirl Repack], (2023), {build}
  s = s.replace(/[™®©]/g, " ");
  // Versões antes de trocar os pontos: v1.2.3, 1.0.4a, v12, Build 12345, Update 3.
  s = s.replace(/(^|[\s._-])v\s?\d+(?:\.\d+)*[a-z]?(?=$|[\s._-])/gi, " ");
  s = s.replace(/(^|[\s._-])\d+(?:\.\d+){1,}[a-z]?(?=$|[\s._-])/gi, " ");
  s = s.replace(/\b(?:build|update|patch|hotfix|rev)\s*[#.]?\s*\d[\w.]*/gi, " ");
  // Pontos e sublinhados de nome de cena viram espaço ("Hollow.Knight"), mas não "Mr. X".
  s = s.replace(/_+/g, " ").replace(/\.(?=[A-Za-z0-9])/g, " ");
  // "Jogo-CODEX", "Jogo - FitGirl"
  s = s.replace(new RegExp(`\\s*[-–]\\s*(?:${GRUPOS})\\b`, "gi"), " ");
  s = s.replace(new RegExp(`\\b(?:${GRUPOS})\\b`, "gi"), " ");
  // "Deluxe Edition", "Game of the Year Edition", "GOTY", "Ultimate" no fim.
  s = s.replace(new RegExp(`\\b(?:${EDICOES})\\s+(?:edition|edição|bundle|pack)\\b`, "gi"), " ");
  s = s.replace(/\bgoty\b/gi, " ");
  s = s.replace(/\b(?:deluxe|ultimate|premium|gold|complete)\s*$/gi, " ");
  s = s.replace(/(?:\+\s*)?\b(?:\d+|all)\s+dlcs?\b/gi, " ");
  s = s.replace(/\b(?:x64|x86|win64|win32|64[\s-]?bit|32[\s-]?bit|multi\d*|dlcs?|incl(?:uding)?|ptbr|pt-br)\b/gi, " ");
  // Sobras: separadores no fim e espaços.
  s = s.replace(/\s+/g, " ").trim();
  s = s.replace(/(?:\s*[-–+&:,]\s*)+$/g, "").replace(/^(?:\s*[-–+&:,]\s*)+/g, "").trim();
  return s || nome.trim();
}

/** Texto comparável: minúsculas, sem acento, só letras e números separados por espaço. */
export function normalizarParaComparar(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, " and ")
    .replace(/[''`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const ROMANOS: Record<string, string> = { ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9", x: "10" };
const PALAVRAS_VAZIAS = new Set(["the", "a", "of", "and", "o", "de", "do", "da"]);

function palavras(s: string): string[] {
  return normalizarParaComparar(s)
    .split(" ")
    .filter(Boolean)
    .map((p) => ROMANOS[p] ?? p);
}

/**
 * Quanto o nome achado parece o procurado, de 0 a 1. Igual (sem pontuação,
 * romanos como números) vale 1. Palavras a mais no achado pesam (DLC,
 * trilha sonora), palavras que faltam pesam mais.
 */
export function semelhanca(procurado: string, achado: string): number {
  const a = palavras(procurado);
  const b = palavras(limparNomeParaBusca(achado));
  if (!a.length || !b.length) return 0;
  if (a.join("") === b.join("")) return 1;
  const sa = a.filter((p) => !PALAVRAS_VAZIAS.has(p));
  const sb = new Set(b.filter((p) => !PALAVRAS_VAZIAS.has(p)));
  const base = sa.length ? sa : a;
  const conj = sa.length ? sb : new Set(b);
  const comuns = base.filter((p) => conj.has(p)).length;
  if (!comuns) return 0;
  const cobertura = comuns / base.length; // do procurado, quanto apareceu
  const precisao = comuns / Math.max(conj.size, 1); // do achado, quanto é o procurado
  let nota = cobertura * 0.4 + precisao * 0.6;
  // Número de sequência diferente ("Dark Souls 3" x "Dark Souls 2") não é o mesmo jogo.
  const numA = base.filter((p) => /^\d+$/.test(p));
  const numB = [...conj].filter((p) => /^\d+$/.test(p));
  if (numA.join() !== numB.join() && (numA.length || numB.length)) nota *= 0.6;
  return Math.round(nota * 1000) / 1000;
}

/** Abaixo disso, a busca automática não arrisca: o jogo fica sem capa. */
export const NOTA_MINIMA_AUTOMATICA = 0.85;

/** Resultado mais parecido com o nome, se passar da nota mínima. */
export function escolherMelhor<T extends { nome: string }>(
  procurado: string,
  resultados: T[],
  notaMinima: number = NOTA_MINIMA_AUTOMATICA,
): T | null {
  let melhor: T | null = null;
  let nota = -1;
  for (const r of resultados) {
    const n = semelhanca(procurado, r.nome);
    if (n > nota) {
      melhor = r;
      nota = n;
    }
  }
  return melhor && nota >= notaMinima ? melhor : null;
}

/** Nomes que não dizem qual é o jogo (sobra de nome de .exe ou de pasta). */
const NOMES_GENERICOS = new Set([
  "game", "games", "jogo", "jogos", "x64", "x86", "win32", "launcher", "launch", "client", "start", "play", "setup", "bin", "win64",
  "binaries", "app", "main", "shipping", "release", "demo", "test", "teste", "new", "novo",
]);

/** O nome limpo dá para buscar sozinho? Curto demais ou genérico, não. */
export function nomeBomParaBuscaAutomatica(nome: string): boolean {
  const n = normalizarParaComparar(limparNomeParaBusca(nome));
  if (n.replace(/ /g, "").length < 3) return false;
  if (/^\d+( \d+)*$/.test(n)) return false;
  return !NOMES_GENERICOS.has(n);
}

/**
 * Resultado certo para aplicar a capa sem perguntar (ao adicionar um jogo):
 * o nome limpo tem de ser igual ao do resultado depois de normalizar
 * (pontuação, ™, romanos, edição) e esse tem de ser o único igual. Dois
 * iguais ("DOOM" de 1993 e de 2016) é dúvida: não aplica nada.
 */
export function resultadoCerto<T extends { nome: string }>(procurado: string, resultados: T[]): T | null {
  if (!nomeBomParaBuscaAutomatica(procurado)) return null;
  const termo = limparNomeParaBusca(procurado);
  const iguais = resultados.filter((r) => semelhanca(termo, r.nome) === 1);
  return iguais.length === 1 ? iguais[0]! : null;
}

/** Ordena resultados do mais parecido para o menos (estável para empates). */
export function ordenarPorSemelhanca<T extends { nome: string }>(procurado: string, resultados: T[]): T[] {
  return resultados
    .map((r, i) => ({ r, i, n: semelhanca(procurado, r.nome) }))
    .sort((x, y) => y.n - x.n || x.i - y.i)
    .map((x) => x.r);
}

// ---------- Steam ----------

/** appid de um endereço steam://rungameid/<appid>. */
export function appidDoEndereco(target: string): string | null {
  const m = /^steam:\/\/(?:rungameid|run|launch)\/(\d+)/i.exec(target.trim());
  return m ? m[1]! : null;
}

export const CDN_STEAM = "https://shared.cloudflare.steamstatic.com/store_item_assets/";

/**
 * Capa em retrato de um app da Steam. Com os assets do IStoreBrowseService
 * (que trazem o caminho com hash dos jogos novos), usa a library_capsule;
 * sem eles, o endereço antigo, que ainda vale para a maioria.
 */
export function urlDaCapaSteam(
  appid: string,
  assets?: { asset_url_format?: string; library_capsule?: string; library_capsule_2x?: string } | null,
): string {
  const arquivo = assets?.library_capsule_2x || assets?.library_capsule;
  if (assets?.asset_url_format && arquivo) {
    return CDN_STEAM + assets.asset_url_format.replace("${FILENAME}", arquivo);
  }
  return `https://cdn.cloudflare.steamstatic.com/steam/apps/${appid}/library_600x900_2x.jpg`;
}

/**
 * Onde o cliente da Steam guarda a capa já baixada, relativo a
 * Steam\appcache\librarycache. O layout mudou em 2024: antes era um arquivo
 * solto com o appid no nome; hoje é uma pasta por appid, às vezes com uma
 * subpasta de hash (essa é procurada no disco).
 */
export function arquivosDoCacheSteam(appid: string): string[] {
  return [
    `${appid}\\library_600x900_2x.jpg`,
    `${appid}\\library_600x900.jpg`,
    `${appid}\\library_capsule.jpg`,
    `${appid}_library_600x900_2x.jpg`,
    `${appid}_library_600x900.jpg`,
  ];
}

/** Nome de arquivo de capa dentro da subpasta de hash do cache da Steam. */
export function ehArquivoDeCapaSteam(arquivo: string): boolean {
  return /^library_(?:600x900|capsule)(?:_2x)?\.(?:jpg|png)$/i.test(arquivo);
}

// ---------- Imagens na pasta do jogo ----------

/** Imagens que costumam ser a capa quando vêm junto com o jogo. */
export function ehImagemDeCapaLocal(arquivo: string): boolean {
  return /^(?:cover|capa|poster|boxart|box[_ -]?art|box|folder|grid|library_600x900|library_capsule|portrait|keyart|key[_ -]?art)(?:[_ -]?\w{0,8})?\.(?:jpe?g|png|webp)$/i.test(
    arquivo,
  );
}

/** Retrato de verdade: bem mais alta que larga, e não minúscula. */
export function ehRetrato(largura: number, altura: number): boolean {
  return largura >= 200 && altura >= 280 && altura / largura >= 1.25 && altura / largura <= 1.75;
}

// ---------- SteamGridDB ----------

export const LINK_CHAVE_STEAMGRIDDB = "https://www.steamgriddb.com/profile/preferences/api";

/** Chave da SteamGridDB: 32 caracteres hexadecimais. */
export function chaveSteamGridDbValida(chave: string): boolean {
  return /^[0-9a-f]{32}$/i.test(chave.trim());
}

/** Endereços que o Covil aceita baixar como capa (nada de URL arbitrária vinda da tela). */
export function hostDeCapaPermitido(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      (/(^|\.)steamstatic\.com$/i.test(u.hostname) || /(^|\.)steamgriddb\.com$/i.test(u.hostname))
    );
  } catch {
    return false;
  }
}
