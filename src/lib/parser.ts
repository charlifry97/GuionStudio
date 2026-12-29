import type {
  ClassifiedLine,
  EditableElementType,
  HighlightRange,
  OutlineItem,
  ScriptElementType,
  StorySectionKey,
  SearchMatch,
} from '../types/guion';

export const SCENE_RE =
  /^(?:INT\.?|EXT\.?|INT\s*\/\s*EXT\.?|I\s*\/\s*E\.?|EST\.?|INTERIOR|EXTERIOR)\s+/i;
// La palabra entera: «Actúa», «ACTOR» o «Sequía» no son encabezados, ni «Acto seguido»
const ACT_WORD = 'ACT[OE]?(?!\\p{L})(?!\\s+SEGUIDO(?!\\p{L}))';
const SEQ_WORD = '(?:SECUENCIA|S[EÉ]QUENCE|SEQU[EÊ]NCIA|SEQ)(?!\\p{L})\\.?';
export const ACT_RE = new RegExp(`^\\s*#?\\s*${ACT_WORD}\\s*\\d*\\s*[-:.]?\\s*(.*)$`, 'iu');
export const SEQ_RE = new RegExp(`^\\s*#{0,2}\\s*${SEQ_WORD}\\s*\\d*\\s*[-:.]?\\s*(.*)$`, 'iu');
const PAREN_RE = /^\(.*\)$/;
const TRANS_END_RE = /^[A-ZÁÉÍÓÚÜÑ\s]+TO:$/;
const TRANS_WORDS_RE =
  /^(FADE IN|FADE OUT|CORTE A|FUNDIDO A NEGRO|SMASH CUT TO|FUNDIDO)[:.]?$/i;
const SCENE_LOC_RE =
  /^((?:INT\.?|EXT\.?|INT\/EXT\.?|I\/E\.?|EST\.?|INTERIOR|EXTERIOR))\s+(.+?)(?:\s+-\s+.*)?$/i;
const CHAR_NAME_RE = /^(\p{Lu}[\p{Lu}\p{N}\s.'’-]+)/u;
const UNSAFE_NAME_RE = /[\\/:*?"<>|\x00-\x1f]/g;
const LETTER_RE = /\p{L}/u;

export function isTransition(s: string): boolean {
  const trimmed = s.trim();
  if (trimmed.startsWith('>')) return true;
  if (TRANS_END_RE.test(trimmed)) return true;
  if (TRANS_WORDS_RE.test(trimmed)) return true;
  return false;
}

export function looksLikeCharacterCue(line: string): boolean {
  const value = line.trim();
  if (!value || value.length > 40 || /[.!?:;,]$/.test(value)) return false;
  const words = value.split(/\s+/);
  if (words.length < 1 || words.length > 4) return false;
  return words.every((word) => {
    if (!LETTER_RE.test(word)) return false;
    const first = word.slice(0, 1);
    const rest = word.slice(1);
    return first === first.toUpperCase() && rest === rest.toLowerCase();
  });
}

export function isCharacter(s: string): boolean {
  if (!s || !LETTER_RE.test(s)) return false;
  if (s.length > 50 || s.endsWith(':')) return false;
  return s === s.toUpperCase() || looksLikeCharacterCue(s);
}

export function normalizeStructuralCase(text: string): string {
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const stripped = line.trim();
    if (!stripped) continue;

    const leading = line.slice(0, line.length - line.trimStart().length);
    const trailing = line.slice(line.trimEnd().length);

    if (ACT_RE.test(stripped) || SEQ_RE.test(stripped) || SCENE_RE.test(stripped)) {
      lines[i] = leading + stripped.toUpperCase() + trailing;
      continue;
    }
    if (isTransition(stripped)) {
      lines[i] = leading + stripped.toUpperCase() + trailing;
      continue;
    }
    if ((i === 0 || !lines[i - 1].trim()) && looksLikeCharacterCue(stripped)) {
      let nextLine = '';
      for (let follow = i + 1; follow < lines.length; follow++) {
        if (lines[follow].trim()) {
          nextLine = lines[follow].trim();
          break;
        }
      }
      if (nextLine && (nextLine.startsWith('(') || !looksLikeCharacterCue(nextLine))) {
        lines[i] = leading + stripped.toUpperCase() + trailing;
      }
    }
  }
  return lines.join('\n');
}

/** Número de cada escena según su orden en el guion, por índice de línea. */
export function sceneNumbers(classes: readonly ScriptElementType[]): Array<number | undefined> {
  let n = 0;
  return classes.map((cls) => (cls === 'SCENE' ? ++n : undefined));
}

export function classify(text: string): ClassifiedLine[] {
  const lines = text.split('\n');
  const result: ClassifiedLine[] = [];
  let offset = 0;
  let inDialogue = false;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const s = line.trim();
    const prevBlank = i === 0 || lines[i - 1].trim() === '';
    let cls: ScriptElementType = 'ACTION';

    if (ACT_RE.test(s)) {
      cls = 'ACT';
      inDialogue = false;
    } else if (SEQ_RE.test(s)) {
      cls = 'SEQ';
      inDialogue = false;
    } else if (SCENE_RE.test(s)) {
      cls = 'SCENE';
      inDialogue = false;
    } else if (!s) {
      cls = 'BLANK';
      inDialogue = false;
    } else if (inDialogue) {
      cls = PAREN_RE.test(s) ? 'PARENTHETICAL' : 'DIALOGUE';
    } else if (prevBlank && isTransition(s)) {
      cls = 'TRANSITION';
    } else if (prevBlank && isCharacter(s)) {
      cls = 'CHARACTER';
      inDialogue = true;
    }

    result.push({ start: offset, end: offset + line.length, cls });
    offset += line.length + 1;
  }

  return result;
}

export function extractOutline(
  text: string,
  classified?: ClassifiedLine[]
): OutlineItem[] {
  const items: OutlineItem[] = [];
  let lineNo = 1;
  let lastOffset = 0;
  const rows = classified ?? classify(text);

  for (const row of rows) {
    if (row.cls === 'ACT' || row.cls === 'SEQ' || row.cls === 'SCENE') {
      for (let i = lastOffset; i < row.start; i++) {
        if (text.charCodeAt(i) === 10) lineNo++;
      }
      lastOffset = row.start;
      items.push({
        type: row.cls,
        offset: row.start,
        line: lineNo,
        text: text.slice(row.start, row.end).trim().replace(/^#+\s*/, ''),
      });
    }
  }
  return items;
}

/** El nombre de una línea de personaje, sin «(OFF)» ni «(CONT.)» */
export const characterName = (line: string): string => (CHAR_NAME_RE.exec(line.trim())?.[1] ?? '').trim();

export function extractCharacters(
  text: string,
  classified?: ClassifiedLine[]
): string[] {
  const chars: string[] = [];
  const seen = new Set<string>();
  for (const row of classified ?? classify(text)) {
    if (row.cls === 'CHARACTER') {
      const line = text.slice(row.start, row.end).trim();
      const match = CHAR_NAME_RE.exec(line);
      if (match) {
        const name = match[1].trim();
        if (name && !seen.has(name)) {
          seen.add(name);
          chars.push(name);
        }
      }
    }
  }
  return chars;
}

export function extractLocations(
  text: string,
  classified?: ClassifiedLine[]
): string[] {
  const locs: string[] = [];
  const seen = new Set<string>();
  for (const row of classified ?? classify(text)) {
    if (row.cls === 'SCENE') {
      const line = text.slice(row.start, row.end).trim();
      const match = SCENE_LOC_RE.exec(line);
      if (match) {
        const loc = match[2].trim();
        if (loc && !seen.has(loc)) {
          seen.add(loc);
          locs.push(loc);
        }
      }
    }
  }
  return locs;
}

export function wordCount(text: string): number {
  const matches = text.match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9_]+/g);
  return matches ? matches.length : 0;
}

export function pageEstimate(text: string): number {
  const lines = (text.match(/\n/g)?.length ?? 0) + 1;
  return Math.max(1.0, Math.round((lines / 55) * 10) / 10);
}

export function paragraphCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\n\s*\n/).filter((b) => b.trim()).length;
}

export const LEVELS: Record<'ACT' | 'SEQ' | 'SCENE', number> = {
  ACT: 0,
  SEQ: 1,
  SCENE: 2,
};

export function outlineParents(outline: OutlineItem[]): Array<string | null> {
  const parents: Array<string | null> = [];
  const stack: Array<{ level: number; type: 'ACT' | 'SEQ' | 'SCENE'; index: number }> = [];

  for (let i = 0; i < outline.length; i++) {
    const kind = outline[i].type;
    const level = LEVELS[kind];
    while (stack.length && stack[stack.length - 1].level >= level) {
      stack.pop();
    }
    let parent: string | null = null;
    if (kind === 'SEQ') {
      const act = [...stack].reverse().find((s) => s.type === 'ACT');
      parent = act ? `${act.type}:${act.index}` : null;
    } else if (kind === 'SCENE') {
      const seq = [...stack].reverse().find((s) => s.type === 'SEQ');
      const act = [...stack].reverse().find((s) => s.type === 'ACT');
      parent = seq ? `${seq.type}:${seq.index}` : act ? `${act.type}:${act.index}` : null;
    }
    parents.push(parent);
    stack.push({ level, type: kind, index: i });
  }
  return parents;
}

export function outlineMoveFlags(outline: OutlineItem[]): Array<[boolean, boolean]> {
  const parents = outlineParents(outline);
  const groups = new Map<string, number[]>();
  outline.forEach((item, i) => {
    const key = `${item.type}|${parents[i] ?? 'ROOT'}`;
    const list = groups.get(key) ?? [];
    list.push(i);
    groups.set(key, list);
  });

  const flags: Array<[boolean, boolean]> = outline.map(() => [false, false]);
  for (const members of groups.values()) {
    members.forEach((itemIdx, pos) => {
      flags[itemIdx] = [pos > 0, pos < members.length - 1];
    });
  }
  return flags;
}

export type BlockSpans = [number, number, number, number];

export function moveOutlineSpans(
  text: string,
  outline: OutlineItem[],
  itemIndex: number,
  direction: -1 | 1
): BlockSpans | null {
  if (itemIndex < 0 || itemIndex >= outline.length) return null;
  const parents = outlineParents(outline);
  const current = outline[itemIndex];
  const siblings = outline
    .map((item, idx) => ({ item, idx }))
    .filter((entry) => entry.item.type === current.type && parents[entry.idx] === parents[itemIndex])
    .map((entry) => entry.idx);

  const targetPos = siblings.indexOf(itemIndex) + direction;
  if (targetPos < 0 || targetPos >= siblings.length) return null;

  const otherIndex = siblings[targetPos];
  const [firstIndex, secondIndex] = [itemIndex, otherIndex].sort((a, b) => a - b);

  const blockEnd = (idx: number) => {
    const level = LEVELS[outline[idx].type];
    for (let j = idx + 1; j < outline.length; j++) {
      if (LEVELS[outline[j].type] <= level) return outline[j].offset;
    }
    return text.length;
  };

  const firstStart = outline[firstIndex].offset;
  const secondStart = outline[secondIndex].offset;
  const firstEnd = blockEnd(firstIndex);
  const secondEnd = blockEnd(secondIndex);
  if (firstEnd !== secondStart || secondEnd < secondStart) return null;
  return [firstStart, firstEnd, secondStart, secondEnd];
}

export function stripStructuralPrefix(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith('##') || trimmed.startsWith('#')) {
    return trimmed.replace(/^#+/, '').trim();
  }
  if (trimmed.startsWith('>')) {
    return trimmed.replace(/^>+/, '').trim();
  }
  return trimmed.replace(/^(INT\.|EXT\.|INT\/EXT\.|I\/E\.|EST\.)\s+/i, '').trim();
}

export function detectLineType(line: string): EditableElementType {
  const text = line.trim();
  if (!text) return 'ACTION';
  if (SEQ_RE.test(text)) return 'SEQ';
  if (ACT_RE.test(text)) return 'ACT';
  if (/^(INT\.|EXT\.|INT\/EXT\.|I\/E\.|EST\.)\s/i.test(text)) return 'SCENE';
  if (text.startsWith('(') && text.endsWith(')')) return 'PARENTHETICAL';
  if (isTransition(text)) return 'TRANSITION';
  if (text === text.toUpperCase() && LETTER_RE.test(text[0]) && text.length < 50) {
    return 'CHARACTER';
  }
  return 'ACTION';
}

export function safeFileStem(title: string, limit = 80): string {
  return (title || '')
    .replace(UNSAFE_NAME_RE, '')
    .replace(/\s+/g, ' ')
    .replace(/^[ .]+|[ .]+$/g, '')
    .slice(0, limit)
    .replace(/[ .]+$/g, '');
}

export function findOccurrence(
  text: string,
  needle: string,
  start = 0
): [number, number] | null {
  const clean = needle.trim();
  if (!clean) return null;
  const escaped = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?<![A-Za-zÀ-ÖØ-öø-ÿ0-9_])${escaped}(?![A-Za-zÀ-ÖØ-öø-ÿ0-9_])`, 'gi');
  const from = Math.max(0, start);
  re.lastIndex = from;
  let match = re.exec(text);
  if (!match && from > 0) {
    re.lastIndex = 0;
    match = re.exec(text);
  }
  return match ? [match.index, match[0].length] : null;
}

export function foldForSearch(text: string): string {
  let out = '';
  for (const ch of text) {
    if (ch === 'ñ' || ch === 'Ñ') {
      out += 'ñ';
    } else {
      out += ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()[0] ?? ch.toLowerCase();
    }
  }
  return out;
}

export function sentenceAt(text: string, start: number, end: number): string {
  const stops = '.!?…\n';
  let left = 0;
  for (const s of stops) {
    const idx = text.lastIndexOf(s, Math.max(0, start - 1));
    if (idx + 1 > left) left = idx + 1;
  }
  let right = text.length;
  for (const s of stops) {
    const idx = text.indexOf(s, end);
    if (idx >= 0 && idx + 1 < right) right = idx + 1;
  }
  const first = Math.max(left, start - 220);
  const last = Math.min(right, end + 220);
  const sentence = text.slice(first, last).trim();
  return `${first > left ? '…' : ''}${sentence}${last < right ? '…' : ''}`;
}

export function scriptPosition(text: string, offset: number): string {
  const place: Partial<Record<'ACT' | 'SEQ' | 'SCENE', string>> = {};
  for (const item of extractOutline(text)) {
    if (item.offset > offset) break;
    if (item.type === 'ACT') {
      delete place.SEQ;
      delete place.SCENE;
    } else if (item.type === 'SEQ') {
      delete place.SCENE;
    }
    place[item.type] = item.text.replace(/^#+\s*/, '');
  }
  const parts: string[] = [];
  if (place.ACT) parts.push(`Acto: ${place.ACT}`);
  if (place.SEQ) parts.push(`Secuencia: ${place.SEQ}`);
  if (place.SCENE) parts.push(`Escena: ${place.SCENE}`);
  const line = text.slice(0, offset).split('\n').length;
  parts.push(`Línea ${line}`);
  return parts.join('\n');
}

export function findProjectMatches(
  sources: Array<{ name: 'Guion' | StorySectionKey; text: string }>,
  query: string,
  limit = 100
): SearchMatch[] {
  const needle = foldForSearch(query.trim());
  if (!needle) return [];
  const found: SearchMatch[] = [];
  for (const { name, text } of sources) {
    const haystack = foldForSearch(text);
    let idx = haystack.indexOf(needle);
    while (idx >= 0 && found.length < limit) {
      const end = idx + needle.length;
      const context = text
        .slice(Math.max(0, idx - 30), end + 30)
        .replace(/\s+/g, ' ')
        .trim();
      found.push({
        source: name,
        start: idx,
        end,
        context,
        sentence: sentenceAt(text, idx, end),
        location: name === 'Guion' ? scriptPosition(text, idx) : `Apartado: ${name}`,
      });
      idx = haystack.indexOf(needle, end);
    }
    if (found.length >= limit) break;
  }
  return found;
}

export function sceneSynopsis(text: string, outline: OutlineItem[], scene: OutlineItem): string {
  const lineEnd = text.indexOf('\n', scene.offset);
  const start = lineEnd < 0 ? text.length : lineEnd + 1;
  const following = outline.find((it) => it.offset > scene.offset)?.offset ?? text.length;
  const body = text.slice(start, following);
  // Primer párrafo de la escena. Si el texto viene partido en líneas cortas
  // (copiado de un PDF), se juntan hasta una línea en blanco o hasta un nombre
  // de personaje o transición (línea corta, toda en mayúsculas).
  const parts: string[] = [];
  for (const raw of body.split('\n')) {
    const line = raw.trim();
    if (!line) {
      if (parts.length) break;
      continue;
    }
    const cue = line.length <= 40 && line === line.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(line);
    if (cue && parts.length) break;
    if (cue) continue;
    const prev = parts[parts.length - 1];
    if (prev && /\w-$/.test(prev) && /^[a-záéíóúñ]/.test(line)) parts[parts.length - 1] = prev.slice(0, -1) + line;
    else parts.push(line);
    if (parts.join(' ').length > 480) break;
  }
  let synopsis = parts.join(' ').replace(/\s+/g, ' ');
  if (synopsis.length > 480) synopsis = `${synopsis.slice(0, synopsis.lastIndexOf(' ', 470))}…`;
  return synopsis || 'Sin acción descrita todavía.';
}

export function adjustHighlightRangesForEdit(
  ranges: HighlightRange[],
  oldText: string,
  newText: string
): HighlightRange[] {
  if (oldText === newText || ranges.length === 0) return ranges;
  let prefix = 0;
  const minLen = Math.min(oldText.length, newText.length);
  while (prefix < minLen && oldText.charCodeAt(prefix) === newText.charCodeAt(prefix)) {
    prefix++;
  }
  let suffix = 0;
  while (
    suffix < minLen - prefix &&
    oldText.charCodeAt(oldText.length - 1 - suffix) ===
      newText.charCodeAt(newText.length - 1 - suffix)
  ) {
    suffix++;
  }
  const oldEnd = oldText.length - suffix;
  const newEnd = newText.length - suffix;
  const delta = newEnd - oldEnd;

  const updated: HighlightRange[] = [];
  for (const r of ranges) {
    if (r.end <= prefix) {
      updated.push(r);
    } else if (r.start >= oldEnd) {
      updated.push({
        category: r.category,
        start: Math.max(0, r.start + delta),
        end: Math.max(0, r.end + delta),
      });
    } else {
      const coversEdit = r.start <= prefix && r.end >= oldEnd;
      if (coversEdit) {
        const nextEnd = Math.max(r.start, r.end + delta);
        if (nextEnd > r.start) {
          updated.push({ category: r.category, start: r.start, end: nextEnd });
        }
      } else {
        const nextStart = r.start < prefix ? r.start : Math.min(newEnd, r.start);
        const nextEnd = r.end > oldEnd ? r.end + delta : Math.min(newEnd, Math.max(prefix, r.end));
        if (nextEnd > nextStart) {
          updated.push({ category: r.category, start: nextStart, end: nextEnd });
        }
      }
    }
  }
  return updated;
}

export function replaceRangePreservingHighlights(
  text: string,
  ranges: HighlightRange[],
  start: number,
  end: number,
  replacement: string
): { text: string; ranges: HighlightRange[] } {
  const lo = Math.min(start, end);
  const hi = Math.max(start, end);
  const inheritedCategories = new Set<string>();
  if (hi > lo) {
    for (const r of ranges) {
      if (r.start <= lo && r.end >= hi) inheritedCategories.add(r.category);
    }
  }
  const delta = replacement.length - (hi - lo);
  const nextText = text.slice(0, lo) + replacement + text.slice(hi);
  const nextRanges: HighlightRange[] = [];

  for (const r of ranges) {
    if (r.end <= lo) {
      nextRanges.push(r);
    } else if (r.start >= hi) {
      nextRanges.push({ category: r.category, start: r.start + delta, end: r.end + delta });
    } else {
      if (r.start < lo) {
        nextRanges.push({ category: r.category, start: r.start, end: lo });
      }
      if (r.end > hi) {
        nextRanges.push({ category: r.category, start: hi + delta, end: r.end + delta });
      }
    }
  }

  if (replacement.length > 0) {
    for (const category of inheritedCategories) {
      nextRanges.push({ category, start: lo, end: lo + replacement.length });
    }
  }

  return { text: nextText, ranges: mergeRanges(nextRanges) };
}

export function mergeRanges(ranges: HighlightRange[]): HighlightRange[] {
  const byCat = new Map<string, Array<[number, number]>>();
  for (const r of ranges) {
    if (r.end <= r.start) continue;
    const list = byCat.get(r.category) ?? [];
    list.push([r.start, r.end]);
    byCat.set(r.category, list);
  }
  const out: HighlightRange[] = [];
  for (const [category, intervals] of byCat.entries()) {
    intervals.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let [curS, curE] = intervals[0];
    for (let i = 1; i < intervals.length; i++) {
      const [s, e] = intervals[i];
      if (s <= curE) {
        curE = Math.max(curE, e);
      } else {
        out.push({ category, start: curS, end: curE });
        curS = s;
        curE = e;
      }
    }
    out.push({ category, start: curS, end: curE });
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}

export interface TextEdit {
  start: number;
  end: number;
  text: string;
}

/**
 * Numera de nuevo actos y secuencias según el orden en que aparecen
 * (ACTO 1, 2…; SECUENCIA 1, 2… a lo largo de todo el guion). Las escenas se
 * numeran solas al dibujar el guion. Devuelve solo los cambios necesarios.
 */
/** ¿Hay actos o secuencias con un número que ya no es el de su orden? */
export const staleNumbers = (text: string): boolean =>
  renumberEdits(text, extractOutline(text, classify(text))).some((e) => /^[^\p{L}]*\p{L}+\.?\s*\d/u.test(text.slice(e.start, e.end)));

export function renumberEdits(text: string, outline: OutlineItem[]): TextEdit[] {
  const edits: TextEdit[] = [];
  const count = { ACT: 0, SEQ: 0 };
  const patterns = {
    ACT: new RegExp(`^(\\s*#?\\s*)(${ACT_WORD})(\\s*)(\\d*)(\\s*[-:.]?\\s*)(.*)$`, 'iu'),
    SEQ: new RegExp(`^(\\s*#{0,2}\\s*)(${SEQ_WORD})(\\s*)(\\d*)(\\s*[-:.]?\\s*)(.*)$`, 'iu'),
  };
  for (const item of outline) {
    if (item.type === 'SCENE') continue;
    const n = ++count[item.type];
    const lineEnd = text.indexOf('\n', item.offset);
    const end = lineEnd === -1 ? text.length : lineEnd;
    const line = text.slice(item.offset, end);
    const m = patterns[item.type].exec(line);
    if (!m) continue;
    const [, lead, word, gap, digits, sep, rest] = m;
    // Con números romanos la numeración es de la persona
    if (!digits && !sep.trim() && /^[IVX]+(?![\p{L}])/u.test(rest)) continue;
    let next: string;
    if (digits) {
      if (Number(digits) === n) continue;
      next = `${lead}${word}${gap}${n}${sep}${rest}`;
    } else {
      // Sin número: «ACTO: Título» → «ACTO 1: Título»
      // Se conserva el separador que hubiera (: . -), con sus espacios normales
      const mark = sep.trim();
      const join = mark ? (mark === '-' ? ' - ' : `${mark} `) : rest ? ': ' : '';
      next = `${lead}${word} ${n}${join}${rest}`;
    }
    edits.push({ start: item.offset, end, text: next });
  }
  return edits;
}
