/**
 * Búsqueda flexible de productos/textos:
 * «verde scotch» encuentra «Fibra verde con esponja scotch»
 * (todas las palabras, en cualquier orden; ignora mayúsculas y acentos).
 */

export function normalizarBusqueda(s: string | null | undefined): string {
  return (s || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .replace(/\s+/g, ' ');
}

/** Palabras del query (≥1 carácter). */
export function tokensBusqueda(query: string | null | undefined): string[] {
  const n = normalizarBusqueda(query);
  if (!n) return [];
  return n.split(' ').filter((t) => t.length > 0);
}

/**
 * true si el texto contiene todas las palabras del query (orden libre).
 * Query vacío → true (sin filtrar).
 */
export function coincideBusqueda(
  texto: string | null | undefined,
  query: string | null | undefined
): boolean {
  const tokens = tokensBusqueda(query);
  if (!tokens.length) return true;
  const hay = normalizarBusqueda(texto);
  if (!hay) return false;
  return tokens.every((t) => hay.includes(t));
}
