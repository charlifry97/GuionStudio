import JSZip from 'jszip';
import { isTransition, mergeRanges } from './parser';
import { unblend } from './look';
import type { HighlightCategories, HighlightsPayload, ProjectMetadata } from '../types/guion';

export type DocKind = 'script' | 'story';

/** Texto resaltado dentro del archivo; `color` es el del resaltador (#RRGGBB). */
export interface Mark {
  start: number;
  end: number;
  color: string;
}

export interface ReadResult {
  text: string;
  title: string;
  metadata: Partial<ProjectMetadata>;
  /** Resaltados encontrados (Final Draft, Word, HTML y RTF). */
  marks: Mark[];
  /** Creado por GuionStudio y sin editar fuera: se puede regenerar sin perder formato. */
  own: boolean;
}

export const READABLE_EXTS = ['fdx', 'docx', 'fountain', 'txt', 'html', 'rtf', 'pdf'];
/** Formatos en los que se guardan y se leen los resaltados. */
export const MARKED_EXTS = ['fdx', 'docx', 'html', 'rtf'];

const LABELS: Record<string, keyof ProjectMetadata> = {
  título: 'titulo',
  titulo: 'titulo',
  guionista: 'guionista',
  versión: 'version',
  version: 'version',
  fecha: 'fecha',
  productora: 'productora',
  'tipo de metraje': 'tipo de metraje',
  'número de guionista': 'numero',
  contacto: 'contacto',
};

const SCENE_NUMBER = /^(\s*)\d+[A-Z]?\.\s+(?=(?:INT|EXT|I\/E|EST|INTERIOR|EXTERIOR)\b)/i;

function readPair(line: string, into: Partial<ProjectMetadata>): boolean {
  const match = /^\s*([^:]{1,20}):\s*(.+)$/.exec(line);
  const key = match && LABELS[match[1].trim().toLowerCase()];
  if (!match || !key) return false;
  into[key] = match[2].trim();
  return true;
}

// ───────────── Líneas con resaltados ─────────────

/** Una línea de texto con sus resaltados, que se mantienen al retocarla. */
class Line {
  text = '';
  marks: Mark[] = [];

  add(text: string, color: string | null = null) {
    if (!text) return this;
    if (color) {
      const last = this.marks[this.marks.length - 1];
      if (last && last.color === color && last.end === this.text.length) last.end += text.length;
      else this.marks.push({ start: this.text.length, end: this.text.length + text.length, color });
    }
    this.text += text;
    return this;
  }

  /** Quita `count` caracteres desde `at`. */
  cut(at: number, count: number) {
    if (count <= 0) return this;
    this.text = this.text.slice(0, at) + this.text.slice(at + count);
    const move = (p: number) => (p <= at ? p : Math.max(at, p - count));
    this.marks = this.marks.map((m) => ({ ...m, start: move(m.start), end: move(m.end) })).filter((m) => m.end > m.start);
    return this;
  }

  /** Inserta texto sin resaltar en `at`. */
  insert(at: number, text: string) {
    this.text = this.text.slice(0, at) + text + this.text.slice(at);
    this.marks = this.marks.map((m) => ({
      ...m,
      start: m.start >= at ? m.start + text.length : m.start,
      end: m.end > at ? m.end + text.length : m.end,
    }));
    return this;
  }

  trim() {
    const lead = this.text.length - this.text.trimStart().length;
    this.cut(0, lead);
    const kept = this.text.trimEnd().length;
    return this.cut(kept, this.text.length - kept);
  }

  upper() {
    const up = this.text.toUpperCase();
    if (up.length === this.text.length) this.text = up;
    return this;
  }
}

const line = (text = '') => new Line().add(text);

function stripNumber(l: Line) {
  const m = SCENE_NUMBER.exec(l.text);
  if (m) l.cut(m[1].length, m[0].length - m[1].length);
  return l;
}

/** Trozos con color → líneas (los saltos de línea parten los trozos). */
function piecesToLines(pieces: Array<{ text: string; color: string | null }>): Line[] {
  const lines: Line[] = [new Line()];
  for (const { text, color } of pieces) {
    text.split('\n').forEach((part, i) => {
      if (i) lines.push(new Line());
      lines[lines.length - 1].add(part, color);
    });
  }
  return lines;
}

function joinLines(lines: Line[]): { text: string; marks: Mark[] } {
  const marks: Mark[] = [];
  let offset = 0;
  for (const l of lines) {
    for (const m of l.marks) marks.push({ ...m, start: m.start + offset, end: m.end + offset });
    offset += l.text.length + 1;
  }
  return { text: lines.map((l) => l.text).join('\n'), marks };
}

/** Normaliza un color de fondo; el blanco y «auto» no son resaltados. */
function markColor(raw: string | null | undefined, own: boolean): string | null {
  const hex = (raw ?? '').replace('#', '').trim().toUpperCase();
  let rgb = '';
  if (/^[0-9A-F]{12}$/.test(hex)) rgb = hex[0] + hex[1] + hex[4] + hex[5] + hex[8] + hex[9];
  else if (/^[0-9A-F]{6}$/.test(hex)) rgb = hex;
  else if (/^[0-9A-F]{3}$/.test(hex)) rgb = hex.replace(/./g, '$&$&');
  if (!rgb || rgb === 'FFFFFF') return null;
  return `#${own ? unblend(rgb) : rgb}`;
}

// Colores con nombre del resaltador de Word
const WORD_HIGHLIGHT: Record<string, string> = {
  yellow: 'FFFF00', green: '00FF00', cyan: '00FFFF', magenta: 'FF00FF', blue: '0000FF', red: 'FF0000',
  darkBlue: '000080', darkCyan: '008080', darkGreen: '008000', darkMagenta: '800080', darkRed: '800000',
  darkYellow: '808000', lightGray: 'C0C0C0', darkGray: '808080',
};

function xml(source: string): Document {
  const doc = new DOMParser().parseFromString(source, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('El archivo está dañado');
  return doc;
}

const result = (lines: Line[], title: string, metadata: Partial<ProjectMetadata>, own: boolean): ReadResult => ({
  ...joinLines(lines),
  title,
  metadata,
  own,
});

// ───────────── Final Draft ─────────────

export function readFdx(source: string, kind: DocKind = 'script'): ReadResult {
  const root = xml(source).documentElement;
  if (root.tagName !== 'FinalDraft') throw new Error('No es un archivo de Final Draft');
  const own = source.includes('<!--GuionStudio-->');
  const child = (el: Element, tag: string) => Array.from(el.children).find((c) => c.tagName === tag);
  const lineOf = (p: Element) => {
    const l = new Line();
    for (const t of Array.from(p.children).filter((c) => c.tagName === 'Text')) {
      l.add((t.textContent ?? '').replace(/\r?\n/g, ' '), markColor(t.getAttribute('Background'), own));
    }
    return l;
  };

  const out: Line[] = [];
  const walk = (parent: Element) => {
    for (const p of Array.from(parent.children).filter((c) => c.tagName === 'Paragraph')) {
      const dual = child(p, 'DualDialogue');
      if (dual) {
        walk(dual);
        continue;
      }
      const l = lineOf(p);
      if (kind === 'story') {
        out.push(l);
        continue;
      }
      const type = p.getAttribute('Type') ?? 'Action';
      if (!l.text.trim()) continue;
      l.trim();
      if (type === 'Scene Heading' || type === 'Character') l.upper();
      if (type === 'Parenthetical' && !l.text.startsWith('(')) l.insert(0, '(').insert(l.text.length, ')');
      if (type === 'Transition') {
        l.upper();
        if (!isTransition(l.text)) l.insert(0, '> ');
      }
      const attached = type === 'Dialogue' || type === 'Parenthetical';
      if (!attached && out.length) out.push(line());
      out.push(l);
    }
  };
  const content = child(root, 'Content');
  if (content) walk(content);

  const metadata: Partial<ProjectMetadata> = {};
  let title = '';
  const titlePage = child(root, 'TitlePage');
  for (const p of Array.from(titlePage?.getElementsByTagName('Paragraph') ?? [])) {
    const text = lineOf(p).text.trim();
    if (text && !readPair(text, metadata) && !title) title = text;
  }
  return result(out, title, metadata, own);
}

// ───────────── Word ─────────────

async function readDocx(bytes: Uint8Array, kind: DocKind): Promise<ReadResult> {
  const zip = await JSZip.loadAsync(bytes);
  const main = await zip.file('word/document.xml')?.async('string');
  if (!main) throw new Error('No es un documento de Word válido');
  const app = (await zip.file('docProps/app.xml')?.async('string')) ?? '';
  const own = app.includes('<Application>GuionStudio</Application>');

  const paragraphs = Array.from(xml(main).getElementsByTagName('w:p')).map((p) => {
    const pieces: Array<{ text: string; color: string | null }> = [];
    let pageBreak = false;
    for (const run of Array.from(p.getElementsByTagName('w:r'))) {
      const rpr = Array.from(run.children).find((c) => c.tagName === 'w:rPr');
      const shd = rpr && Array.from(rpr.children).find((c) => c.tagName === 'w:shd');
      const hl = rpr && Array.from(rpr.children).find((c) => c.tagName === 'w:highlight');
      const color =
        markColor(shd?.getAttribute('w:fill'), own) ??
        (hl && WORD_HIGHLIGHT[hl.getAttribute('w:val') ?? ''] ? `#${WORD_HIGHLIGHT[hl.getAttribute('w:val')!]}` : null);
      for (const el of Array.from(run.children)) {
        if (el.tagName === 'w:t') pieces.push({ text: el.textContent ?? '', color });
        else if (el.tagName === 'w:tab') pieces.push({ text: '\t', color });
        else if (el.tagName === 'w:br') {
          if (el.getAttribute('w:type') === 'page') pageBreak = true;
          else pieces.push({ text: '\n', color: null });
        }
      }
    }
    const style = p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') ?? '';
    // Un salto de sección (el final de la portada desde la 3.3.19) también cambia de página
    if (p.getElementsByTagName('w:sectPr').length) pageBreak = true;
    // Un salto de línea dentro del párrafo de Word también es un salto en el editor
    return { lines: piecesToLines(pieces), style, pageBreak };
  });
  const textOf = (p: (typeof paragraphs)[number]) => p.lines.map((l) => l.text).join('\n');

  const metadata: Partial<ProjectMetadata> = {};
  let title = '';
  let body = paragraphs;
  if (own) {
    const scripted = paragraphs.some((p) => p.style.startsWith('Script'));
    const cut = paragraphs.findIndex((p) => p.pageBreak);
    const head = scripted ? paragraphs.slice(0, cut + 1) : paragraphs.filter((p) => ['Title', 'Subtitle'].includes(p.style));
    for (const p of head) {
      if (p.style === 'Title') title = textOf(p);
      else textOf(p).split(' · ').forEach((part) => readPair(part, metadata));
    }
    body = scripted
      ? paragraphs.slice(cut + 1)
      : paragraphs.filter((p) => !['Title', 'Subtitle', 'Heading1'].includes(p.style));
  }
  const lines = body.flatMap((p) => {
    if (p.style === 'ScriptTransition' && !isTransition(textOf(p))) p.lines[0].insert(0, '> ');
    return p.lines;
  });
  if (kind === 'script') lines.forEach(stripNumber);
  return result(lines, title, metadata, own);
}

// ───────────── HTML, RTF, texto y PDF ─────────────

function readHtml(source: string): ReadResult {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  const own = Boolean(doc.querySelector('meta[name="generator"][content="GuionStudio"]'));
  const metadata: Partial<ProjectMetadata> = {};
  let title = doc.title;
  let lines: Line[];
  const divs = Array.from(doc.body.children).filter((el) => el.tagName === 'DIV');
  if (own || doc.querySelector('body > div.action, body > div.scene')) {
    doc.querySelectorAll('meta[name]').forEach((m) => {
      const key = LABELS[m.getAttribute('name') ?? ''];
      if (key) metadata[key] = m.getAttribute('content') ?? '';
    });
    title = metadata.titulo ?? title;
    lines = divs.map((div) => {
      const l = new Line();
      const walk = (node: Node, color: string | null) => {
        if (node.nodeType === Node.TEXT_NODE) l.add(node.textContent ?? '', color);
        else if (node instanceof HTMLElement && node.tagName !== 'BR') {
          const bg = node.tagName === 'MARK' ? markColor(node.style.backgroundColor ? toHex(node.style.backgroundColor) : 'FFF1A8', own) : null;
          node.childNodes.forEach((c) => walk(c, bg ?? color));
        }
      };
      div.childNodes.forEach((c) => walk(c, null));
      if (div.className === 'transition' && !isTransition(l.text)) l.insert(0, '> ');
      return l;
    });
  } else {
    doc.querySelectorAll('script, style').forEach((el) => el.remove());
    doc.querySelectorAll('br').forEach((el) => el.replaceWith('\n'));
    doc.querySelectorAll('p, div, h1, h2, h3, h4, li').forEach((el) => el.append('\n'));
    lines = (doc.body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim().split('\n').map((t) => line(t));
  }
  // Estos formatos numeraban las escenas dentro del texto
  lines.forEach(stripNumber);
  return result(lines, title, metadata, own);
}

/** «rgb(255, 241, 168)» → «FFF1A8». */
function toHex(css: string): string {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css);
  if (!m) return css.replace('#', '');
  return [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
}

function readRtf(source: string): ReadResult {
  const own = source.includes('{\\*\\generator GuionStudio}');
  const cp1252 = new TextDecoder('windows-1252');
  const table = /\{\\colortbl;?([^}]*)\}/.exec(source)?.[1] ?? '';
  const colors = table.split(';').map((entry) => {
    const [r, g, b] = ['red', 'green', 'blue'].map((c) => Number(new RegExp(`\\\\${c}(\\d+)`).exec(entry)?.[1] ?? 0));
    return [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('');
  });
  const token = /\\u(-?\d+) ?\??|\\'([0-9a-fA-F]{2})|\\([a-zA-Z]+)(-?\d+)? ?|\\(.)|([{}])|[\r\n]+|([^\\{}\r\n]+)/g;
  type State = { hidden: boolean; bg: string | null; heading: boolean };
  const stack: State[] = [{ hidden: false, bg: null, heading: false }];
  const pieces: Array<{ text: string; color: string | null }> = [];
  let match: RegExpExecArray | null;
  while ((match = token.exec(source))) {
    const [, unicode, hex, word, num, symbol, brace, plain] = match;
    const top = stack[stack.length - 1];
    const emit = (text: string) => !top.heading && pieces.push({ text, color: top.bg });
    if (brace === '{') stack.push({ ...top });
    else if (brace === '}') stack.length > 1 && stack.pop();
    // Las cabeceras y pies (número de página) no son parte del texto
    else if (word && ['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'header', 'headerl', 'headerr', 'headerf', 'footer', 'footerl', 'footerr', 'footerf'].includes(word))
      top.hidden = true;
    else if (symbol === '*') top.hidden = true;
    else if (top.hidden) continue;
    else if (word === 'plain') top.bg = null;
    else if ((word === 'chcbpat' || word === 'cb' || word === 'highlight') && num !== undefined) {
      top.bg = Number(num) > 0 ? markColor(colors[Number(num) - 1], own) : null;
    } else if (word === 's' && num === '1' && own) top.heading = true; // encabezado de una ficha
    else if (word === 'pard') top.heading = false;
    else if (unicode) emit(String.fromCharCode((Number(unicode) + 65536) % 65536));
    else if (hex) emit(cp1252.decode(new Uint8Array([parseInt(hex, 16)])));
    else if (word === 'par' || word === 'line') {
      if (!top.heading) pieces.push({ text: '\n', color: null });
    } else if (word === 'tab') emit('\t');
    else if (symbol) emit(symbol);
    else if (plain) emit(plain);
  }
  const metadata: Partial<ProjectMetadata> = {};
  const subject = /\{\\subject ([^}]*)\}/.exec(source)?.[1] ?? '';
  subject
    .replace(/\\u(-?\d+)\?/g, (_, n) => String.fromCharCode((Number(n) + 65536) % 65536))
    .split(' | ')
    .forEach((part) => readPair(part, metadata));
  const lines = piecesToLines(pieces);
  while (lines.length > 1 && !lines[lines.length - 1].text) lines.pop();
  lines.forEach(stripNumber);
  return result(lines, metadata.titulo ?? '', metadata, own);
}

/** Quita la cabecera «Título: …» que añaden las exportaciones. */
function readPlain(source: string): ReadResult {
  const lines = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n').split('\n');
  const metadata: Partial<ProjectMetadata> = {};
  let i = 0;
  if (/^Título:\s/.test(lines[0] ?? '')) {
    while (i < lines.length && readPair(lines[i], metadata)) i++;
    if (lines[i]?.trim() === '') i++;
  }
  return result(lines.slice(i).map((t) => line(t)), metadata.titulo ?? '', metadata, Boolean(metadata.titulo));
}

function readPdfText(source: string): ReadResult {
  const metadata: Partial<ProjectMetadata> = {};
  const lines = source
    .replace(/\f/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => !/^\d+\.?$/.test(l));
  let start = 0;
  let title = '';
  // Portada: el título y los datos van antes que el texto
  const firstLabel = lines.findIndex((l) => readPair(l, {}));
  if (firstLabel >= 0 && firstLabel < 8) {
    title = lines.slice(0, firstLabel).find((l) => l) ?? '';
    start = firstLabel;
    while (start < lines.length && (lines[start] === '' || readPair(lines[start], metadata))) start++;
  }
  const text = lines.slice(start).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return result(text.split('\n').map((t) => stripNumber(line(t))), title, metadata, false);
}

export async function readDocument(
  bytes: Uint8Array,
  name: string,
  kind: DocKind,
  pdfText = ''
): Promise<ReadResult> {
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'docx') return readDocx(bytes, kind);
  if (ext === 'pdf') return readPdfText(pdfText);
  const source = new TextDecoder('utf-8').decode(bytes);
  if (ext === 'fdx') return readFdx(source, kind);
  if (ext === 'html') return readHtml(source);
  if (ext === 'rtf') return readRtf(source);
  return readPlain(source);
}

/**
 * Convierte los resaltados leídos en categorías del proyecto: cada color se
 * asigna a la categoría que ya lo usa; los colores nuevos crean una categoría.
 */
export function marksToHighlights(marks: Mark[], categories: HighlightCategories): HighlightsPayload {
  const cats: HighlightCategories = { ...categories };
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const near = (a: string, b: string) => {
    const [x, y] = [channels(a.toUpperCase()), channels(b.toUpperCase())];
    return x.every((v, i) => Math.abs(v - y[i]) <= 3);
  };
  const categoryFor = (color: string) => {
    const found = Object.entries(cats).find(([, c]) => near(c, color));
    if (found) return found[0];
    let n = 1;
    while (cats[`Resaltado ${n}`]) n++;
    cats[`Resaltado ${n}`] = color.toUpperCase();
    return `Resaltado ${n}`;
  };
  const ranges = mergeRanges(marks.map((m) => ({ category: categoryFor(m.color), start: m.start, end: m.end })));
  return { categories: cats, ranges };
}
