// Único camino para cambiar el guion: texto, resaltados y fichas se mueven, se deshacen
// y se rehacen a la vez.
import { adjustHighlightRangesForEdit, classify, extractOutline, mergeRanges, moveOutlineSpans } from './parser';
import { followEdit, type EditKind } from './sceneCards';
import type { HighlightRange, Piece, PlacedCard, ProjectDocument, SceneCards, UndoEntry } from '../types/guion';

export const MAX_UNDO = 80;

export interface EditOptions {
  /** Resaltados ya calculados; sin ellos se ajustan al cambio */
  ranges?: HighlightRange[];
  /** El cambio es un movimiento: cada cosa va con su trozo, sin comparar textos */
  pieces?: Piece[];
  /** Fichas ya colocadas (con `ranges`); sin ellas siguen a sus escenas */
  cards?: SceneCards;
  pushUndo?: boolean;
  kind?: EditKind;
}

const push = (stack: UndoEntry[], entry: UndoEntry) => [...stack.slice(-(MAX_UNDO - 1)), entry];
const entryOf = (doc: ProjectDocument, leaves: HighlightRange[], pieces?: Piece[]): UndoEntry => ({
  ranges: doc.highlights.ranges,
  leaves,
  content: doc.content,
  placed: doc.cards.placed,
  unplaced: doc.cards.unplaced,
  ...(pieces ? { pieces } : {}),
});

/** Inicio de cada trozo en el texto nuevo */
function starts(pieces: Piece[]): number[] {
  let at = 0;
  return pieces.map((p) => {
    const start = at;
    at += p.end - p.start;
    return start;
  });
}

export function mapByPieces(ranges: HighlightRange[], pieces: Piece[]): HighlightRange[] {
  const to = starts(pieces);
  return mergeRanges(
    ranges.flatMap((r) =>
      pieces.map((p, i) => ({
        category: r.category,
        start: Math.max(r.start, p.start) - p.start + to[i],
        end: Math.min(r.end, p.end) - p.start + to[i],
      }))
    )
  );
}

export function invertPieces(pieces: Piece[]): Piece[] {
  const to = starts(pieces);
  return pieces
    .map((p, i) => ({ old: p.start, start: to[i], end: to[i] + p.end - p.start }))
    .sort((a, b) => a.old - b.old)
    .map(({ start, end }) => ({ start, end }));
}

const mapCards = (cards: PlacedCard[], pieces: Piece[]): PlacedCard[] => {
  const to = starts(pieces);
  return cards
    .map((c) => {
      const i = pieces.findIndex((p) => c.offset >= p.start && c.offset < p.end);
      return i < 0 ? c : { ...c, offset: c.offset - pieces[i].start + to[i] };
    })
    .sort((a, b) => a.offset - b.offset);
};

export function applyScriptEdit(doc: ProjectDocument, content: string, options: EditOptions = {}): ProjectDocument {
  // Mover una escena igual a otra no cambia el texto, pero sí qué ficha va en cada sitio
  if (content === doc.content && !options.pieces) return doc;
  const { pieces, pushUndo = true, kind = 'edit' } = options;
  const old = doc.highlights.ranges;
  const cards = options.cards
    ? options.cards
    : pieces
    ? { ...doc.cards, placed: mapCards(doc.cards.placed, pieces) }
    : followEdit(doc.cards, doc.content, content, old, kind);
  let ranges = options.ranges ?? (pieces ? mapByPieces(old, pieces) : adjustHighlightRangesForEdit(old, doc.content, content));
  // Una escena retirada que se vuelve a pegar trae los resaltados que tenía
  if (!options.cards && cards.unplaced !== doc.cards.unplaced) {
    const back = doc.cards.unplaced.flatMap((u) => {
      const at = cards.unplaced.includes(u) ? undefined : cards.placed.find((c) => c.id === u.id)?.offset;
      return at === undefined ? [] : u.ranges.map((r) => ({ ...r, start: r.start + at, end: r.end + at }));
    });
    if (back.length) ranges = mergeRanges([...ranges, ...back]);
  }
  return {
    ...doc,
    content,
    highlights: { ...doc.highlights, ranges },
    cards,
    modified: true,
    undoStack: pushUndo ? push(doc.undoStack, entryOf(doc, ranges, pieces && invertPieces(pieces))) : doc.undoStack,
    redoStack: pushUndo ? [] : doc.redoStack,
  };
}

type Marks = NonNullable<UndoEntry['marks']>;
type Reviews = Record<string, { changes: Record<string, { state?: Marks[number]['state'] }> } | undefined>;
/** Cómo estaba marcada cada propuesta, tras deshacer o rehacer que se aceptó */
function withMarks(extra: Record<string, unknown>, marks: Marks | undefined): Record<string, unknown> {
  let all = extra.reviews as Reviews | undefined;
  for (const m of marks ?? []) {
    const old = all?.[m.review]?.changes?.[m.change];
    if (!all || !old) continue;
    const { state: _old, ...rest } = old;
    all = { ...all, [m.review]: { ...all[m.review], changes: { ...all[m.review]!.changes, [m.change]: m.state ? { ...rest, state: m.state } : rest } } };
  }
  return all ? { ...extra, reviews: all } : extra;
}
const marksNow = (doc: ProjectDocument, marks: Marks): Marks =>
  marks.map(({ review, change }) => {
    const state = (doc.extra.reviews as Reviews | undefined)?.[review]?.changes?.[change]?.state;
    return { review, change, ...(state ? { state } : {}) };
  });

/** Nombre de la ficha de cada personaje, tras deshacer o rehacer un cambio de nombre */
function withNames(doc: ProjectDocument, names: Record<string, string> | undefined): Record<string, unknown> {
  const all = doc.extra.characters as Record<string, { name: string }> | undefined;
  if (!names || !all) return doc.extra;
  return { ...doc.extra, characters: Object.fromEntries(Object.entries(all).map(([id, c]) => [id, id in names ? { ...c, name: names[id] } : c])) };
}
const namesNow = (doc: ProjectDocument, names: Record<string, string>) => {
  const all = (doc.extra.characters ?? {}) as Record<string, { name: string } | undefined>;
  return Object.fromEntries(Object.keys(names).flatMap((id) => (all[id] ? [[id, all[id].name]] : [])));
};

/** Varios cambios pequeños a la vez: resaltados y fichas se mueven con su texto. Un solo paso de deshacer */
export function replaceMany(doc: ProjectDocument, edits: { start: number; end: number; text: string }[], names?: Record<string, string>): ProjectDocument {
  let { content } = doc;
  let ranges = doc.highlights.ranges;
  let { placed } = doc.cards;
  // De atrás hacia delante, para que las posiciones anteriores no cambien
  for (const e of [...edits].sort((a, b) => b.start - a.start)) {
    content = content.slice(0, e.start) + e.text + content.slice(e.end);
    const delta = e.text.length - (e.end - e.start);
    ranges = ranges.map((r) => ({
      ...r,
      start: r.start >= e.end ? r.start + delta : r.start,
      end: r.end >= e.end ? r.end + delta : r.end > e.start ? Math.min(r.end, e.start + e.text.length) : r.end,
    }));
    placed = placed.map((c) => (c.offset >= e.end ? { ...c, offset: c.offset + delta } : c));
  }
  const next = applyScriptEdit(doc, content, { ranges, cards: { ...doc.cards, placed } });
  if (!names || next === doc) return next;
  const last = next.undoStack[next.undoStack.length - 1];
  return { ...next, undoStack: [...next.undoStack.slice(0, -1), { ...last, names }] };
}

/** Los resaltados de `entry` en el trozo de texto que vuelve al deshacer */
function returning(entry: UndoEntry, now: string): HighlightRange[] {
  const old = entry.content;
  const min = Math.min(old.length, now.length);
  let from = 0;
  while (from < min && old.charCodeAt(from) === now.charCodeAt(from)) from++;
  let tail = 0;
  while (tail < min - from && old.charCodeAt(old.length - 1 - tail) === now.charCodeAt(now.length - 1 - tail)) tail++;
  const to = old.length - tail;
  return entry.ranges.map((r) => ({ ...r, start: Math.max(r.start, from), end: Math.min(r.end, to) }));
}

function restore(doc: ProjectDocument, entry: UndoEntry): ProjectDocument {
  const size = entry.pieces?.reduce((n, p) => n + p.end - p.start, 0) ?? -1;
  // Al mover la última escena se añade un salto final: el texto sin él es algo más corto
  const fits = entry.pieces && Math.abs(size - doc.content.length) <= END_GAP.length;
  const ranges = doc.highlights.ranges === entry.leaves
    ? entry.ranges
    : fits
    ? mapByPieces(doc.highlights.ranges, entry.pieces!)
        .map((r) => ({ ...r, end: Math.min(r.end, entry.content.length) }))
        .filter((r) => r.end > r.start)
    : mergeRanges([
        ...adjustHighlightRangesForEdit(doc.highlights.ranges, doc.content, entry.content),
        ...returning(entry, doc.content),
      ]);
  return {
    ...doc,
    content: entry.content,
    highlights: { ...doc.highlights, ranges },
    cards: { ...doc.cards, placed: entry.placed, unplaced: entry.unplaced },
    pending: entry.pending ?? doc.pending,
    extra: withMarks(withNames(doc, entry.names), entry.marks),
    modified: true,
  };
}

/** El paso contrario a `entry` */
const reverse = (doc: ProjectDocument, back: ProjectDocument, entry: UndoEntry): UndoEntry => ({
  ...entryOf(doc, back.highlights.ranges, entry.pieces && invertPieces(entry.pieces)),
  ...(entry.pending ? { pending: doc.pending } : {}),
  ...(entry.names ? { names: namesNow(doc, entry.names) } : {}),
  ...(entry.marks ? { marks: marksNow(doc, entry.marks) } : {}),
  ...(entry.joined ? { joined: true } : {}),
});

/** Apunta que lo de la última mezcla se ha quitado a mano (o que se ha vuelto a poner) */
export function markUndone(doc: ProjectDocument, undone: boolean): ProjectDocument {
  const { undone_merge: _u, ...extra } = doc.extra;
  return { ...doc, extra: undone ? { ...extra, undone_merge: Date.now() } : extra };
}

export function undoScript(doc: ProjectDocument): ProjectDocument {
  const entry = doc.undoStack[doc.undoStack.length - 1];
  if (!entry) return doc;
  const back = entry.joined ? markUndone(restore(doc, entry), true) : restore(doc, entry);
  return {
    ...back,
    undoStack: doc.undoStack.slice(0, -1),
    redoStack: push(doc.redoStack, reverse(doc, back, entry)),
  };
}

export function redoScript(doc: ProjectDocument): ProjectDocument {
  const entry = doc.redoStack[doc.redoStack.length - 1];
  if (!entry) return doc;
  const back = entry.joined ? markUndone(restore(doc, entry), false) : restore(doc, entry);
  return {
    ...back,
    redoStack: doc.redoStack.slice(0, -1),
    undoStack: push(doc.undoStack, reverse(doc, back, entry)),
  };
}

/** Separación que se añade si el guion no acaba en salto de línea, para que dos escenas no se peguen */
const END_GAP = '\n\n';

/** Trozos que ocupan [from, to) una vez colocados */
function slicePieces(pieces: Piece[], from: number, to: number): Piece[] {
  const at = starts(pieces);
  return pieces
    .map((p, i) => ({ start: p.start + Math.max(0, from - at[i]), end: Math.min(p.end, p.start + to - at[i]) }))
    .filter((p) => p.end > p.start);
}

/** Mueve un acto, secuencia o escena varias posiciones entre sus hermanos: un solo paso de deshacer */
export function reorderScene(doc: ProjectDocument, index: number, steps: number): ProjectDocument {
  if (!steps) return doc;
  const outlineOf = (text: string) => extractOutline(text, classify(text));
  const dir = steps < 0 ? -1 : 1;
  const whole = doc.content.endsWith('\n') ? doc.content : doc.content + END_GAP;
  let content = whole;
  let pieces: Piece[] = [{ start: 0, end: whole.length }];
  let idx = index;
  let moved = false;
  for (let k = 0; k < Math.abs(steps); k++) {
    const spans = moveOutlineSpans(content, outlineOf(content), idx, dir);
    if (!spans) break;
    moved = true;
    const [a0, a1, b0, b1] = spans;
    const order: [number, number][] = [[0, a0], [b0, b1], [a0, a1], [b1, content.length]];
    pieces = order.flatMap(([from, to]) => slicePieces(pieces, from, to));
    content = order.map(([from, to]) => content.slice(from, to)).join('');
    const start = dir < 0 ? a0 : a0 + (b1 - b0);
    idx = outlineOf(content).findIndex((o) => o.offset === start);
    if (idx < 0) break;
  }
  return moved ? applyScriptEdit(doc, content, { pieces }) : doc;
}
