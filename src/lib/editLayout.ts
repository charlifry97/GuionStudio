import { CPI, PAGE, SCRIPT_LOOK, TEXT_WIDTH, charsFor, wrapChars } from './look';
import type { ClassifiedLine } from '../types/guion';

/**
 * Maquetación del modo de escritura con el formato estándar de guion.
 *
 * El editor es un <textarea>, que no admite una sangría distinta por línea. Por eso
 * se le muestra el guion ya maquetado en monoespaciado: cada línea con los espacios
 * de su sangría (o de su centrado) delante y cortada a su ancho, exactamente como en
 * la página impresa (60 caracteres de texto, márgenes de 1,5" y 1"). Esos espacios y
 * saltos «virtuales» no son parte del guion: el texto guardado sigue siendo el mismo,
 * y aquí se traduce cada posición del texto a la pantalla y al revés.
 */

/** Columnas de la página: 15 de margen izquierdo, 60 de texto y 10 de margen derecho. */
export const PAGE_COLS = Math.round(PAGE.width * CPI);
export const LEFT_COLS = Math.round(PAGE.left * CPI);
export const RIGHT_COLS = Math.round(PAGE.right * CPI);
export const TEXT_COLS = Math.round(TEXT_WIDTH * CPI);

export interface LineLayout {
  /** Caracteres de espacio delante del texto de la línea (la sangría o el centrado). */
  pad: number;
  /** Posiciones dentro de la línea donde empieza cada fila siguiente. */
  breaks: number[];
}

export interface EditLayout {
  /** Lo que muestra el textarea. */
  display: string;
  /** Posición en pantalla de cada posición del texto (0…longitud, ambas incluidas). */
  toDisplay: Int32Array;
  /** Posición en el texto de cada posición en pantalla: cuántos caracteres reales hay antes. */
  toText: Int32Array;
  lines: LineLayout[];
}

export function buildEditLayout(text: string, classified: ClassifiedLine[]): EditLayout {
  const lines = text.split('\n');
  const parts: string[] = [];
  const toDisplay = new Int32Array(text.length + 1);
  const layouts: LineLayout[] = [];
  let dpos = 0;
  let mpos = 0;
  const spaces = (n: number) => ' '.repeat(n);

  lines.forEach((line, i) => {
    if (i > 0) {
      // El salto de línea del texto, real
      toDisplay[mpos] = dpos;
      parts.push('\n');
      dpos++;
      mpos++;
    }
    const cls = classified[i]?.cls ?? 'ACTION';
    const look = cls === 'BLANK' ? null : SCRIPT_LOOK[cls] ?? SCRIPT_LOOK.ACTION;
    const indent = look ? Math.round(look.indent * CPI) : 0;
    const col = look ? charsFor(look) : TEXT_COLS;
    const rows = line ? wrapChars(line, col) : [[0, 0] as [number, number]];
    // Cada fila llega hasta donde empieza la siguiente (los espacios del corte, al final)
    const starts = rows.map(([s]) => s);
    let pad = indent;
    if (look && rows.length === 1) {
      const len = line.trimEnd().length;
      if (look.align === 'center') pad = indent + Math.max(0, Math.floor((col - len) / 2));
      else if (look.align === 'right') pad = indent + Math.max(0, col - len);
    }
    layouts.push({ pad, breaks: starts.slice(1) });
    starts.forEach((s, r) => {
      const e = r + 1 < starts.length ? starts[r + 1] : line.length;
      if (r > 0) {
        parts.push('\n');
        dpos++;
      }
      parts.push(spaces(pad));
      dpos += pad;
      for (let k = s; k < e; k++) toDisplay[mpos + k] = dpos + (k - s);
      parts.push(line.slice(s, e));
      dpos += e - s;
    });
    mpos += line.length;
  });
  toDisplay[text.length] = dpos;

  const display = parts.join('');
  const toText = new Int32Array(display.length + 1);
  // Cada posición en pantalla equivale a cuántos caracteres reales tiene delante
  let m = 0;
  for (let d = 0; d <= display.length; d++) {
    toText[d] = m;
    if (m < text.length && toDisplay[m] === d) m++;
  }
  return { display, toDisplay, toText, lines: layouts };
}

/**
 * Traduce un cambio hecho en pantalla (el valor anterior y el nuevo del textarea) a un
 * cambio del texto. `caret` es dónde queda el cursor en pantalla tras el cambio y
 * `back`, si la última tecla fue Retroceso. Borrar solo espacios de sangría borra el
 * carácter real de al lado: al borrar al principio de una línea sangrada, se une con
 * la anterior, como en cualquier editor de guiones.
 */
export function displayEditToText(
  text: string,
  layout: EditLayout,
  next: string,
  caret: number,
  back: boolean
): { text: string; caret: number } | null {
  const prev = layout.display;
  if (next === prev) return null;
  let a = 0;
  const max = Math.min(prev.length, next.length);
  while (a < max && prev[a] === next[a]) a++;
  let suf = 0;
  while (suf < max - a && prev[prev.length - 1 - suf] === next[next.length - 1 - suf]) suf++;
  // Con letras repetidas el cambio puede situarse más adelante: nunca después del cursor
  if (caret < a) {
    suf = Math.max(0, suf - (a - caret));
    a = caret;
  }
  const inserted = next.slice(a, next.length - suf);
  let ms = layout.toText[a];
  let me = layout.toText[prev.length - suf];
  if (ms === me && !inserted) {
    if (back) ms = Math.max(0, ms - 1);
    else me = Math.min(text.length, me + 1);
  }
  return { text: text.slice(0, ms) + inserted + text.slice(me), caret: ms + inserted.length };
}
