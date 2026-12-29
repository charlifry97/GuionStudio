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
    modified: true,
  };
}

/** El paso contrario a `entry` */
const reverse = (doc: ProjectDocument, back: ProjectDocument, entry: UndoEntry): UndoEntry => ({
  ...entryOf(doc, back.highlights.ranges, entry.pieces && invertPieces(entry.pieces)),
  ...(entry.pending ? { pending: doc.pending } : {}),
});

export function undoScript(doc: ProjectDocument): ProjectDocument {
  const entry = doc.undoStack[doc.undoStack.length - 1];
  if (!entry) return doc;
  const back = restore(doc, entry);
  return {
    ...back,
    undoStack: doc.undoStack.slice(0, -1),
    redoStack: push(doc.redoStack, reverse(doc, back, entry)),
  };
}

export function redoScript(doc: ProjectDocument): ProjectDocument {
  const entry = doc.redoStack[doc.redoStack.length - 1];
  if (!entry) return doc;
  const back = restore(doc, entry);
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
