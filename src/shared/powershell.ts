/**
 * Texto entre aspas simples para um comando do PowerShell.
 *
 * O PowerShell aceita como aspa simples não só ' mas também as tipográficas
 * ‘ ’ ‚ ‛ (U+2018 a U+201B). Uma pasta como "Baldur’s Gate" fechava a aspa no
 * meio do caminho. Cada uma delas é escapada repetindo o próprio caractere.
 */
export function aspasPS(s: string): string {
  return `'${s.replace(/['\u2018\u2019\u201A\u201B]/g, "$&$&")}'`;
}
