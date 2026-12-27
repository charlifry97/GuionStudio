import { classify, sceneNumbers } from './parser';
import { SCRIPT_COLORS } from './constants';
import type { HighlightsPayload } from '../types/guion';

/**
 * Aspecto de cada elemento del guion tal y como lo dibuja la vista de impresión
 * del editor (ScriptEditor, modo «printPreview»). Todos los formatos de archivo
 * parten de aquí para que lo guardado se vea igual que en pantalla.
 * Sangrías en pulgadas desde el margen izquierdo del texto; espacios en puntos.
 */
export type Align = 'left' | 'center' | 'right';

export interface Look {
  indent: number;
  right: number;
  align: Align;
  bold: boolean;
  italic: boolean;
  upper: boolean;
  scale: number;
  before: number;
  after: number;
  color: string | null;
  rule: boolean;
}

const plain: Look = {
  indent: 0,
  right: 0,
  align: 'left',
  bold: false,
  italic: false,
  upper: false,
  scale: 1,
  before: 0,
  after: 0,
  color: null,
  rule: false,
};

export const SCRIPT_LOOK: Record<string, Look> = {
  ACT: { ...plain, align: 'center', bold: true, scale: 1.25, before: 24, after: 12, rule: true, color: SCRIPT_COLORS.ACT },
  SEQ: { ...plain, align: 'center', bold: true, scale: 1.08, before: 18, after: 9, color: SCRIPT_COLORS.SEQ },
  SCENE: { ...plain, bold: true, upper: true, before: 18, after: 6, color: SCRIPT_COLORS.SCENE },
  CHARACTER: { ...plain, bold: true, upper: true, indent: 2.0, before: 12, color: SCRIPT_COLORS.CHARACTER },
  PARENTHETICAL: { ...plain, italic: true, indent: 1.45, right: 0.9, color: SCRIPT_COLORS.PARENTHETICAL },
  DIALOGUE: { ...plain, indent: 0.95, right: 0.9, color: SCRIPT_COLORS.DIALOGUE },
  TRANSITION: { ...plain, align: 'right', bold: true, upper: true, before: 12, after: 6, color: SCRIPT_COLORS.TRANSITION },
  ACTION: { ...plain, before: 3, after: 3 },
};

export const TEXT_COLOR = '1F1F1F';
export const SCRIPT_PT = 12;
export const SCRIPT_LINE = 1.32;
/** Página carta como la vista de impresión: 1,5" a la izquierda, 1" a la derecha. */
export const PAGE = { width: 8.5, height: 11, left: 1.5, right: 1, top: 0.85, bottom: 0.85 };

/** Hoja de los apartados de la historia (Sinopsis, Argumento…). */
export const STORY = {
  font: 'Plus Jakarta Sans',
  css: "'Plus Jakarta Sans', system-ui, sans-serif",
  pt: 12,
  line: 1.625,
  heading: 'Fraunces',
  headingCss: "'Fraunces', Georgia, serif",
  headingPt: 18,
};

/** Los resaltados se pintan al 50 % sobre el papel, igual que en el editor. */
export function blend(hex: string, alpha = 0.5): string {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.replace(/./g, '$&$&') : h.slice(0, 6);
  return [0, 2, 4]
    .map((i) => Math.round(parseInt(full.slice(i, i + 2), 16) * alpha + 255 * (1 - alpha)))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

/** Color original de un resaltado a partir del que se ve en el archivo. */
export function unblend(hex: string, alpha = 0.5): string {
  const h = hex.replace('#', '').slice(0, 6);
  return [0, 2, 4]
    .map((i) => Math.max(0, Math.min(255, Math.round((parseInt(h.slice(i, i + 2), 16) - 255 * (1 - alpha)) / alpha))))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export const hexOf = (color: string | null) => (color ?? `#${TEXT_COLOR}`).replace('#', '').toUpperCase();

export function cleanExportLine(line: string, cls: string): string {
  if (cls === 'ACT' || cls === 'SEQ') return line.replace(/^\s*#+\s*/, '');
  if (cls === 'TRANSITION') return line.replace(/^\s*>+\s*/, '');
  return line;
}

/** Trozo de línea con su resaltado ya mezclado con el papel (RRGGBB) o sin él. */
export interface Seg {
  text: string;
  bg: string | null;
}

export interface ScriptLine {
  cls: string;
  look: Look;
  number?: number;
  text: string;
  segs: Seg[];
}

/** Trocea [from, to) del texto según los resaltados que lo cubren. */
export function segments(
  text: string,
  from: number,
  to: number,
  highlights?: HighlightsPayload,
  upper = false
): Seg[] {
  const cut = (s: number, e: number) => {
    const t = text.slice(s, e);
    return upper ? t.toUpperCase() : t;
  };
  const ranges = (highlights?.ranges ?? []).filter((r) => r.end > from && r.start < to);
  if (!ranges.length) return to > from ? [{ text: cut(from, to), bg: null }] : [];
  const points = new Set<number>([from, to]);
  for (const r of ranges) {
    points.add(Math.max(r.start, from));
    points.add(Math.min(r.end, to));
  }
  const sorted = Array.from(points).sort((a, b) => a - b);
  const out: Seg[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const [s, e] = [sorted[i], sorted[i + 1]];
    if (e <= s) continue;
    const covering = ranges.filter((r) => r.start <= s && r.end >= e);
    const top = covering[covering.length - 1];
    const bg = top ? blend(highlights!.categories[top.category] ?? '#FFF1A8') : null;
    const prev = out[out.length - 1];
    if (prev && prev.bg === bg) prev.text += cut(s, e);
    else out.push({ text: cut(s, e), bg });
  }
  return out;
}

/** Cada línea del guion con su aspecto, número de escena y resaltados. */
export function scriptLines(text: string, highlights?: HighlightsPayload): ScriptLine[] {
  const classified = classify(text);
  const numbers = sceneNumbers(classified.map((c) => c.cls));
  const lines = text.split('\n');
  return lines.map((raw, i) => {
    const cls = classified[i]?.cls ?? 'ACTION';
    const start = classified[i]?.start ?? 0;
    const cleaned = cleanExportLine(raw, cls);
    const visible = cleaned.trim();
    if (cls === 'BLANK' || !visible) return { cls: 'BLANK', look: plain, text: '', segs: [] };
    const look = SCRIPT_LOOK[cls] ?? SCRIPT_LOOK.ACTION;
    const from = start + (raw.length - cleaned.length) + (cleaned.length - cleaned.trimStart().length);
    const segs = segments(text, from, from + visible.length, highlights, look.upper);
    return {
      cls,
      look,
      number: numbers[i],
      text: segs.map((s) => s.text).join(''),
      segs,
    };
  });
}

/** Párrafos de un apartado de la historia, tal cual se escribieron. */
export function storyLines(text: string, highlights?: HighlightsPayload): Seg[][] {
  let offset = 0;
  return text.split('\n').map((line) => {
    const segs = segments(text, offset, offset + line.length, highlights);
    offset += line.length + 1;
    return segs;
  });
}
