// Cuánto ha cambiado un texto, para decidir si un cambio actualiza el archivo de la
// Carpeta madre o merece una versión nueva.
//
// Se cuentan los caracteres de las palabras quitadas y añadidas (sin mayúsculas ni
// puntuación; cambiar una palabra por otra cuenta una vez, y mover párrafos no cuenta).
// El porcentaje se calcula sobre:
//  - el texto entero, si tiene hasta 2 páginas;
//  - una sola página, si es más largo: así, en un guion de 90 páginas, reescribir media
//    página ya es un cambio grande aunque sea poco respecto al total.

/** Caracteres de una página estándar (cuartilla) */
export const PAGE_CHARS = 1800;
/** Por encima de este porcentaje de cambio, se considera una versión nueva */
export const NEW_VERSION_CHANGE = 0.05;
/** Tiempo de una sesión de trabajo sobre un elemento */
export const VERSION_WINDOW_MS = 60 * 60 * 1000;

const words = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** Caracteres cambiados entre dos textos (lo mayor entre lo quitado y lo añadido) */
export function changedChars(before: string, after: string): number {
  if (before === after) return 0;
  const counts = new Map<string, number>();
  for (const w of words(before)) counts.set(w, (counts.get(w) ?? 0) + 1);
  let added = 0;
  for (const w of words(after)) {
    const n = counts.get(w);
    if (n) counts.set(w, n - 1);
    else added += w.length;
  }
  let removed = 0;
  for (const [w, n] of counts) removed += w.length * n;
  // Solo espacios o puntuación: se cuenta como un cambio mínimo
  if (!added && !removed) return before.trim() === after.trim() ? 0 : 1;
  return Math.max(added, removed);
}

/** Fracción cambiada (0 = igual), medida sobre el texto o sobre una página */
export function changeRatio(before: string, after: string): number {
  const changed = changedChars(before, after);
  if (!changed) return 0;
  const length = Math.max(before.trim().length, after.trim().length, 1);
  const base = length > 2 * PAGE_CHARS ? PAGE_CHARS : length;
  return changed / base;
}

export const isSmallChange = (before: string, after: string) =>
  changeRatio(before, after) <= NEW_VERSION_CHANGE;
