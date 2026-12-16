// Textos de tempo de jogo e "jogado há". Testados em tests/format.test.mjs.

export function formatarTempoDeJogo(segundos: number): string {
  if (segundos < 60) return segundos > 0 ? "menos de 1 min" : "nunca jogado";
  const min = Math.floor(segundos / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto ? `${h} h ${resto} min` : `${h} h`;
}

/**
 * Tempo de jogo curto, para ler de relance no card: "25 min", "3,5 h", "142 h".
 * Vazio se nunca jogado.
 */
export function formatarHorasCurto(segundos: number): string {
  if (segundos <= 0) return "";
  if (segundos < 60) return "<1 min";
  const min = Math.floor(segundos / 60);
  if (min < 60) return `${min} min`;
  const h = segundos / 3600;
  if (h < 10) {
    const umaCasa = Math.floor(h * 10) / 10;
    return `${umaCasa.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`;
  }
  return `${Math.floor(h).toLocaleString("pt-BR")} h`;
}

export function formatarUltimaVez(iso: string | null, agora: Date = new Date()): string {
  if (!iso) return "Nunca jogado";
  const data = new Date(iso);
  const diffMs = agora.getTime() - data.getTime();
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return "Jogado agora";
  if (min < 60) return `Jogado há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `Jogado há ${h} h`;
  const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const dias = Math.ceil((inicioHoje.getTime() - data.getTime()) / 86400000);
  if (dias <= 1) return "Jogado ontem";
  if (dias < 30) return `Jogado há ${dias} dias`;
  return `Jogado em ${data.toLocaleDateString("pt-BR")}`;
}

/** "1,2 GB", "350 MB" */
export function formatarTamanho(bytes: number): string {
  const unidades = ["B", "KB", "MB", "GB", "TB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < unidades.length - 1) {
    v /= 1024;
    i++;
  }
  const casas = v < 10 && i >= 2 ? 1 : 0;
  return `${v.toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: casas })} ${unidades[i]}`;
}

/** "C:\" → "C:"; pasta de teste ("C:\teste\D") → o último nome ("D"). */
export function nomeDoDisco(root: string): string {
  if (/^[a-z]:\\?$/i.test(root)) return root.slice(0, 2).toUpperCase();
  return root.split(/[\\/]/).filter(Boolean).pop() ?? root;
}

/** Disco de uma pasta encontrada, entre as raízes varridas. */
export function discoDaPasta(pasta: string, raizes: string[]): string {
  const p = pasta.toLowerCase();
  const raiz = raizes
    .filter((r) => p.startsWith(r.toLowerCase().replace(/[\\/]+$/, "")))
    .sort((a, b) => b.length - a.length)[0];
  if (raiz) return nomeDoDisco(raiz);
  return /^[a-z]:/i.test(pasta) ? pasta.slice(0, 2).toUpperCase() : pasta;
}

function jogos(n: number): string {
  return n === 1 ? "1 jogo" : `${n} jogos`;
}

/**
 * Resumo da varredura no tom do Covil:
 * "Achamos 12 jogos no disco D:" · "Achamos 12 jogos: 8 no D: e 4 no E:".
 */
export function resumoDosAchados(pastas: string[], raizes: string[]): string {
  if (!pastas.length) return "Nenhum jogo novo por aqui.";
  const porDisco = new Map<string, number>();
  for (const p of pastas) {
    const d = discoDaPasta(p, raizes);
    porDisco.set(d, (porDisco.get(d) ?? 0) + 1);
  }
  const discos = [...porDisco].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  if (discos.length === 1) return `Achamos ${jogos(pastas.length)} no disco ${discos[0]![0]}`;
  const partes = discos.map(([d, n]) => `${n} no ${d}`);
  const ultima = partes.pop();
  return `Achamos ${jogos(pastas.length)}: ${partes.join(", ")} e ${ultima}`;
}
