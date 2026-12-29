import { classify, sceneNumbers } from './parser';
import { SCRIPT_COLORS } from './constants';
import type { HighlightsPayload } from '../types/guion';

/**
 * Formato estándar de guion (el de la industria: Final Draft, Hollywood y las
 * escuelas de cine), tal y como lo dibuja la vista impresa del editor. Todos los
 * formatos de archivo parten de aquí para que lo exportado se vea igual que en pantalla.
 *
 * - Página carta (8,5" × 11"), Courier 12 pt, interlineado sencillo: 6 líneas por
 *   pulgada, 54 por página; 1,5" a la izquierda (encuadernación) y 1" en los demás bordes.
 * - Sangrías en pulgadas desde el margen izquierdo del texto (que mide 6"): `indent`
 *   a la izquierda y `right` desde el margen derecho.
 * - `gap`: líneas en blanco que como mínimo van antes del elemento. Si el guionista
 *   ya dejó líneas en blanco, cuentan; solo se añade lo que falte, como espacio
 *   (nunca como líneas nuevas, para que el archivo vuelva a abrirse igual).
 * - Nombres de personaje centrados; diálogo a 1" (3,5" de ancho); acotación a 1,5"
 *   (2,5" de ancho); transiciones a la derecha. Sin cursivas: el formato estándar no
 *   las usa en acotaciones.
 */
export type Align = 'left' | 'center' | 'right';

export interface Look {
  indent: number;
  right: number;
  align: Align;
  bold: boolean;
  italic: boolean;
  upper: boolean;
  gap: number;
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
  gap: 0,
  color: null,
  rule: false,
};

export const SCRIPT_LOOK: Record<string, Look> = {
  ACT: { ...plain, align: 'center', bold: true, upper: true, gap: 2, rule: true, color: SCRIPT_COLORS.ACT },
  SEQ: { ...plain, align: 'center', bold: true, upper: true, gap: 2, color: SCRIPT_COLORS.SEQ },
  SCENE: { ...plain, bold: true, upper: true, gap: 1, color: SCRIPT_COLORS.SCENE },
  ACTION: { ...plain, gap: 1 },
  CHARACTER: { ...plain, align: 'center', upper: true, gap: 1, color: SCRIPT_COLORS.CHARACTER },
  PARENTHETICAL: { ...plain, indent: 1.5, right: 2.0, color: SCRIPT_COLORS.PARENTHETICAL },
  DIALOGUE: { ...plain, indent: 1.0, right: 1.5, color: SCRIPT_COLORS.DIALOGUE },
  TRANSITION: { ...plain, align: 'right', upper: true, gap: 1, color: SCRIPT_COLORS.TRANSITION },
};

export const TEXT_COLOR = '1F1F1F';
export const SCRIPT_PT = 12;
/** Interlineado sencillo exacto: una línea de Courier 12 ocupa 12 pt (1/6"). */
export const LINE_PT = 12;
/** Courier 12: 10 caracteres por pulgada. */
export const CPI = 10;
/** Página carta: 1,5" a la izquierda, 1" en los demás bordes; número de página a 0,5" del borde superior. */
export const PAGE = { width: 8.5, height: 11, left: 1.5, right: 1, top: 1, bottom: 1, number: 0.5 };
export const TEXT_WIDTH = PAGE.width - PAGE.left - PAGE.right;
export const LINES_PER_PAGE = Math.round(((PAGE.height - PAGE.top - PAGE.bottom) * 72) / LINE_PT);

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
  /** Líneas en blanco que hay que añadir antes (lo que falte hasta `look.gap`). */
  space: number;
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

/** Cada línea del guion con su aspecto, número de escena, resaltados y espacio previo. */
export function scriptLines(text: string, highlights?: HighlightsPayload): ScriptLine[] {
  const classified = classify(text);
  const numbers = sceneNumbers(classified.map((c) => c.cls));
  const lines = text.split('\n');
  let blanks = 0;
  let prev: string | null = null;
  return lines.map((raw, i) => {
    const cls = classified[i]?.cls ?? 'ACTION';
    const start = classified[i]?.start ?? 0;
    const cleaned = cleanExportLine(raw, cls);
    const visible = cleaned.trim();
    if (cls === 'BLANK' || !visible) {
      blanks++;
      return { cls: 'BLANK', look: plain, text: '', segs: [], space: 0 };
    }
    const look = SCRIPT_LOOK[cls] ?? SCRIPT_LOOK.ACTION;
    const from = start + (raw.length - cleaned.length) + (cleaned.length - cleaned.trimStart().length);
    const segs = segments(text, from, from + visible.length, highlights, look.upper);
    // Al principio no hace falta espacio, ni entre líneas seguidas del mismo párrafo
    const space = prev === null || (prev === cls && blanks === 0) ? 0 : Math.max(0, look.gap - blanks);
    blanks = 0;
    prev = cls;
    return {
      cls,
      look,
      number: numbers[i],
      text: segs.map((s) => s.text).join(''),
      segs,
      space,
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

// ═════════════════════════════ Páginas ═════════════════════════════

/** Fila de una página: una línea ya cortada a su ancho, o una línea en blanco. */
export interface PageRow {
  cls: string;
  look: Look;
  segs: Seg[];
  text: string;
  /** Número de escena, en el margen izquierdo de la primera fila del encabezado. */
  scene?: number;
}

export interface ScriptPage {
  /** Número de página (el de la primera página no se imprime, como manda el formato). */
  number: number;
  rows: PageRow[];
}

const BLANK_ROW: PageRow = { cls: 'BLANK', look: plain, segs: [], text: '' };

/** Trozo [from, to) de una línea troceada por resaltados. */
export function sliceSegs(segs: Seg[], from: number, to: number): Seg[] {
  const out: Seg[] = [];
  let pos = 0;
  for (const seg of segs) {
    const s = Math.max(from, pos);
    const e = Math.min(to, pos + seg.text.length);
    if (e > s) out.push({ text: seg.text.slice(s - pos, e - pos), bg: seg.bg });
    pos += seg.text.length;
  }
  return out;
}

/** Corta un texto en monoespaciado por palabras: posiciones [inicio, fin) de cada línea. */
export function wrapChars(text: string, max: number): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + max);
    if (end < text.length) {
      const space = text.lastIndexOf(' ', end);
      if (space > start) end = space;
    }
    out.push([start, end]);
    start = end;
    while (text[start] === ' ') start++;
  }
  return out.length ? out : [[0, 0]];
}

/** Caracteres que caben en una línea con ese aspecto. */
export const charsFor = (look: Look) => Math.round((TEXT_WIDTH - look.indent - look.right) * CPI);

/** «(MÁS)» al pie y «(CONT.)» tras el nombre cuando un diálogo sigue en la página siguiente. */
export function dialogueBreakText(): { more: string; cont: string } {
  const lang = (typeof document !== 'undefined' ? document.documentElement.lang : 'es').slice(0, 2);
  if (lang === 'en') return { more: "(MORE)", cont: "(CONT'D)" };
  if (lang === 'fr') return { more: '(SUITE)', cont: '(SUITE)' };
  if (lang === 'pt') return { more: '(MAIS)', cont: '(CONT.)' };
  return { more: '(MÁS)', cont: '(CONT.)' };
}

interface Block {
  lead: number;
  rows: PageRow[];
  kind: 'dialogue' | 'action' | 'keep' | 'single';
  /** Filas del nombre del personaje al principio de un bloque de diálogo. */
  head: number;
  name: string;
}

/**
 * Reparte el guion en páginas de 54 líneas con las reglas del formato estándar:
 * un encabezado de escena, acto o secuencia nunca queda solo al pie; el nombre del
 * personaje y la acotación van con su diálogo; un diálogo partido lleva «(MÁS)» al pie
 * y el nombre con «(CONT.)» arriba de la página siguiente; un párrafo de acción solo
 * se parte si quedan al menos dos líneas a cada lado. La vista impresa y el PDF salen de aquí.
 */
export function paginate(text: string, highlights?: HighlightsPayload): ScriptPage[] {
  const labels = dialogueBreakText();
  const blocks: Block[] = [];
  let blanks = 0;
  const rowsOf = (line: ScriptLine): PageRow[] =>
    wrapChars(line.text, charsFor(line.look)).map(([s, e], i) => ({
      cls: line.cls,
      look: line.look,
      segs: sliceSegs(line.segs, s, e),
      text: line.text.slice(s, e),
      scene: i === 0 ? line.number : undefined,
    }));
  for (const line of scriptLines(text.replace(/\t/g, '    '), highlights)) {
    if (line.cls === 'BLANK') {
      blanks++;
      continue;
    }
    const lead = blanks + line.space;
    blanks = 0;
    const last = blocks[blocks.length - 1];
    // Acotación y diálogo se suman al bloque de su personaje
    if ((line.cls === 'DIALOGUE' || line.cls === 'PARENTHETICAL') && lead === 0 && last?.kind === 'dialogue') {
      last.rows.push(...rowsOf(line));
      continue;
    }
    const rows = rowsOf(line);
    const kind: Block['kind'] =
      line.cls === 'CHARACTER' ? 'dialogue' : line.cls === 'ACTION' ? 'action' : ['SCENE', 'ACT', 'SEQ'].includes(line.cls) ? 'keep' : 'single';
    blocks.push({ lead, rows, kind, head: line.cls === 'CHARACTER' ? rows.length : 0, name: line.text });
  }

  const L = LINES_PER_PAGE;
  const pages: ScriptPage[] = [{ number: 1, rows: [] }];
  let page = pages[0];
  const used = () => page.rows.length;
  const newPage = () => {
    page = { number: pages.length + 1, rows: [] };
    pages.push(page);
  };
  const leadOf = (b: Block) => (used() === 0 ? 0 : b.lead);
  const put = (b: Block, rows: PageRow[]) => {
    for (let i = 0; i < leadOf(b); i++) page.rows.push(BLANK_ROW);
    page.rows.push(...rows);
  };

  const place = (b: Block, i: number): void => {
    const free = L - used() - leadOf(b);
    const rows = b.rows;
    // Un encabezado (escena, acto, secuencia) necesita sitio para sí y dos líneas de lo que sigue
    const next = blocks[i + 1];
    const extra = b.kind === 'keep' && next ? next.lead + Math.min(2, next.rows.length) : 0;
    if (rows.length + extra <= free) return put(b, rows);
    if (b.kind !== 'keep' && rows.length <= free) return put(b, rows);
    if (b.kind === 'action' && free >= 2 && rows.length - free >= 2) {
      put(b, rows.slice(0, free));
      newPage();
      return place({ ...b, lead: 0, rows: rows.slice(free) }, i);
    }
    if (b.kind === 'dialogue') {
      // Hueco para «(MÁS)»; ni una acotación sola al pie ni menos de dos líneas a cada lado
      let k = free - 1;
      while (k > b.head && rows[k - 1]?.cls === 'PARENTHETICAL') k--;
      if (k - b.head >= 2 && rows.length - k >= 2) {
        const more: PageRow = { cls: 'MORE', look: SCRIPT_LOOK.CHARACTER, segs: [{ text: labels.more, bg: null }], text: labels.more };
        put(b, [...rows.slice(0, k), more]);
        newPage();
        const name = `${b.name} ${labels.cont}`;
        const cont: PageRow = { cls: 'CHARACTER', look: SCRIPT_LOOK.CHARACTER, segs: [{ text: name, bg: null }], text: name };
        return place({ ...b, lead: 0, head: 1, rows: [cont, ...rows.slice(k)] }, i);
      }
    }
    if (used() > 0) {
      newPage();
      return place(b, i);
    }
    // Más larga que una página entera: se corta donde toque
    put(b, rows.slice(0, L));
    if (rows.length > L) {
      newPage();
      place({ ...b, lead: 0, rows: rows.slice(L) }, i);
    }
  };
  blocks.forEach((b, i) => place(b, i));
  if (pages.length > 1 && !page.rows.length) pages.pop();
  return pages;
}

/** Páginas del guion con el formato estándar (la última, en fracción): 1 página ≈ 1 minuto. */
export function pageCount(text: string): number {
  const pages = paginate(text);
  const last = pages[pages.length - 1].rows.length / LINES_PER_PAGE;
  return Math.max(1, Math.round((pages.length - 1 + last) * 10) / 10);
}
