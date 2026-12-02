// Textos de tempo de jogo e "jogado há". Testados em tests/format.test.mjs.

export function formatarTempoDeJogo(segundos: number): string {
  if (segundos < 60) return segundos > 0 ? "menos de 1 min" : "nunca jogado";
  const min = Math.floor(segundos / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const resto = min % 60;
  return resto ? `${h} h ${resto} min` : `${h} h`;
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
