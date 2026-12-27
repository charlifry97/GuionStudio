// Cuánto ha cambiado un texto, para decidir si un cambio actualiza el archivo de la
// Carpeta madre o merece una versión nueva.
//
// Se cuentan los caracteres de las palabras quitadas y añadidas (sin mayúsculas ni
// puntuación; cambiar una palabra por otra cuenta una vez, y mover párrafos no cuenta).
// Se compara siempre con el archivo del que se parte (el abierto, o la última versión
// nueva). Es una versión nueva solo si cambia más de un 30 % o más de 300 caracteres.

/** Una versión nueva solo se plantea si cambia más de este porcentaje del archivo de partida… */
export const NEW_VERSION_RATIO = 0.3;
/** …o más de estos caracteres */
export const NEW_VERSION_CHARS = 300;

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
    else added += w.length + 1; // la palabra y su espacio, como se teclea
  }
  let removed = 0;
  for (const [w, n] of counts) removed += (w.length + 1) * n;
  // Solo espacios o puntuación: se cuenta como un cambio mínimo
  if (!added && !removed) return before.trim() === after.trim() ? 0 : 1;
  return Math.max(added, removed);
}

/** Fracción cambiada respecto al texto de partida (0 = igual) */
export function changeRatio(before: string, after: string): number {
  const changed = changedChars(before, after);
  if (!changed) return 0;
  return changed / Math.max(before.trim().length, after.trim().length, 1);
}

/** Cambio grande: más de un 30 % del texto o más de 300 caracteres */
export function isBigChange(before: string, after: string): boolean {
  const changed = changedChars(before, after);
  if (!changed) return false;
  return changed > NEW_VERSION_CHARS || changed / Math.max(before.trim().length, after.trim().length, 1) > NEW_VERSION_RATIO;
}

export const isSmallChange = (before: string, after: string) => !isBigChange(before, after);
