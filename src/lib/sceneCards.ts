// Fichas de escena: qué ficha acompaña a cada escena del guion.
import { ACT_RE, SCENE_RE, SEQ_RE, classify, extractOutline } from './parser';
import { changeRatio } from './similarity';
import type { HighlightRange, PlacedCard, SceneCards, SceneData, UnplacedCard } from '../types/guion';

const ID_RE = /^[a-z0-9-]{1,40}$/i;

export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

export const emptyCards = (): SceneCards => ({ placed: [], unplaced: [], data: {} });

export const scenesOf = (text: string) => extractOutline(text, classify(text)).filter((o) => o.type === 'SCENE');

export function cardsFromText(text: string): SceneCards {
  return { ...emptyCards(), placed: scenesOf(text).map((s) => ({ id: newId(), offset: s.offset })) };
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const listOf = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter(isRecord) : []);

const filled = (v: unknown): boolean =>
  typeof v === 'string'
    ? v.trim() !== ''
    : Array.isArray(v)
      ? v.length > 0
      : isRecord(v)
        ? Object.values(v).some(filled)
        : v !== undefined && v !== null && v !== false;

/** ¿Ha escrito algo la persona en esta ficha? */
export const hasData = (data: SceneData | undefined): boolean =>
  // Dejar un papel vacío en una escena también es haberlo escrito
  filled(data) || (isRecord(data?.roles) && Object.values(data.roles).some((r) => isRecord(r) && Object.keys(r).length > 0));

/** Lee las fichas de un archivo. Lo que esté dañado se descarta; el guion manda siempre. */
export function readCards(raw: unknown, text: string): SceneCards {
  if (!isRecord(raw)) return cardsFromText(text);
  const used = new Set<string>();
  const take = (id: unknown): id is string => {
    if (typeof id !== 'string' || !ID_RE.test(id) || used.has(id)) return false;
    used.add(id);
    return true;
  };
  const data: SceneCards['data'] = {};
  if (isRecord(raw.data)) {
    for (const [id, value] of Object.entries(raw.data)) if (ID_RE.test(id) && isRecord(value)) data[id] = value;
  }
  const scenes = new Set(scenesOf(text).map((s) => s.offset));
  const placed: PlacedCard[] = [];
  const taken = new Set<number>();
  for (const { id, offset } of listOf(raw.placed)) {
    if (typeof offset !== 'number' || !Number.isInteger(offset) || offset < 0 || offset > text.length) continue;
    // Sin escena debajo solo interesa si guarda algo de la persona
    if ((taken.has(offset) || !scenes.has(offset)) && !hasData(data[String(id)])) continue;
    if (!take(id)) continue;
    taken.add(offset);
    placed.push({ id, offset });
  }
  const unplaced: UnplacedCard[] = [];
  for (const card of listOf(raw.unplaced)) {
    if (typeof card.text !== 'string' || !take(card.id)) continue;
    const size = card.text.length;
    const ranges = listOf(card.ranges).filter(
      (r) =>
        typeof r.category === 'string' &&
        Number.isInteger(r.start) &&
        Number.isInteger(r.end) &&
        (r.start as number) >= 0 &&
        (r.end as number) <= size &&
        (r.end as number) > (r.start as number)
    ) as unknown as HighlightRange[];
    unplaced.push({
      id: card.id,
      heading: typeof card.heading === 'string' ? card.heading : card.text.split('\n')[0].trim(),
      text: card.text,
      ranges,
      origin: card.origin === 'idea' ? 'idea' : 'removed',
      ...(typeof card.from === 'string' ? { from: card.from } : {}),
    });
  }
  for (const offset of scenes) {
    if (taken.has(offset)) continue;
    const id = newId();
    used.add(id);
    placed.push({ id, offset });
  }
  placed.sort((a, b) => a.offset - b.offset);
  return { ...raw, placed, unplaced, data };
}

/** Lo que se escribe en el archivo: sin datos de fichas que ya no existen */
export function cardsForSaving(cards: SceneCards): SceneCards {
  const data: SceneCards['data'] = {};
  for (const { id } of [...cards.placed, ...cards.unplaced]) if (hasData(cards.data[id])) data[id] = { ...cards.data[id] };
  return {
    ...cards,
    placed: cards.placed.map((c) => ({ ...c })),
    unplaced: cards.unplaced.map((c) => ({ ...c, ranges: c.ranges.map((r) => ({ ...r })) })),
    data,
  };
}

/** ¿Se perdería algo de la persona si desaparecieran estas fichas? */
export const hasUserWork = (cards: SceneCards): boolean =>
  cards.unplaced.length > 0 || Object.keys((cards.trials as object | undefined) ?? {}).length > 0 || cards.placed.some((c) => hasData(cards.data[c.id]));

// ── Seguir los cambios del guion ──

/** «replace»: se ha abierto otra versión del guion, no una edición de esta */
export type EditKind = 'edit' | 'replace';

export const cardAt = (cards: SceneCards, offset: number): PlacedCard | undefined =>
  cards.placed.find((c) => c.offset === offset);

const isHeading = (line: string) => {
  const s = line.trim();
  return ACT_RE.test(s) || SEQ_RE.test(s) || SCENE_RE.test(s);
};
const lineStart = (text: string, at: number) => (at <= 0 ? 0 : text.lastIndexOf('\n', at - 1) + 1);
const lineEnd = (text: string, at: number) => {
  const end = text.indexOf('\n', at);
  return end < 0 ? text.length : end;
};

/** before[from, to) se ha cambiado por after[from, end) */
interface Change {
  from: number;
  to: number;
  end: number;
}

/**
 * El trozo que cambia. Si solo se quita o solo se añade, puede haber varias posiciones
 * que dan el mismo texto (dos escenas que empiezan por «INT. »): se prefiere la que
 * empieza justo en una ficha, que es la que corresponde a quitar o poner escenas enteras.
 */
function findChange(before: string, after: string, cards: PlacedCard[]): Change {
  const min = Math.min(before.length, after.length);
  let from = 0;
  while (from < min && before.charCodeAt(from) === after.charCodeAt(from)) from++;
  let tail = 0;
  while (
    tail < min - from &&
    before.charCodeAt(before.length - 1 - tail) === after.charCodeAt(after.length - 1 - tail)
  )
    tail++;
  const to = before.length - tail;
  const end = after.length - tail;
  if (from !== to && from !== end) return { from, to, end };
  const [longer, stop] = from === end ? [before, to] : [after, end];
  let first = from;
  while (first > 0 && longer.charCodeAt(first - 1) === longer.charCodeAt(stop - (from - first) - 1)) first--;
  const start = cards.find((c) => c.offset >= first && c.offset <= from)?.offset ?? from;
  const back = from - start;
  return { from: start, to: to - back, end: end - back };
}

interface Block {
  offset: number;
  end: number;
  heading: string;
  text: string;
}

function blockAt(text: string, offset: number, outline: number[]): Block {
  const end = outline.find((o) => o > offset) ?? text.length;
  const body = text.slice(offset, end).trimEnd();
  return { offset, end, heading: body.split('\n', 1)[0].trim(), text: body };
}
const bodyOf = (b: Block) => b.text.slice(b.text.indexOf('\n') < 0 ? b.text.length : b.text.indexOf('\n')).trim();

/** Fracción del texto que puede cambiar en una sola edición sin dejar de ser la misma escena */
const SAME_SCENE = 0.6;

/** Lleva cada ficha con su escena cuando el guion pasa de `before` a `after` */
export function followEdit(
  cards: SceneCards,
  before: string,
  after: string,
  ranges: HighlightRange[],
  kind: EditKind = 'edit'
): SceneCards {
  if (before === after) return cards;
  const change = findChange(before, after, cards.placed);
  const { from, to, end } = change;
  const delta = end - to;
  const breaks = after.slice(from, end).includes('\n');
  /** Dónde queda una posición; dentro de lo borrado, al principio del cambio */
  const shift = (o: number) => (o < from || (o === from && !breaks) ? o : o >= to ? o + delta : from);

  // Lo normal al escribir: no se toca ningún encabezado, así que solo hay que desplazar
  if (kind === 'edit') {
    const start = lineStart(before, from);
    const touched = (text: string, stop: number) => text.slice(start, lineEnd(text, stop)).split('\n').some(isHeading);
    if (!touched(before, to) && !touched(after, end)) {
      if (!delta) return cards;
      return { ...cards, placed: cards.placed.map((c) => (shift(c.offset) === c.offset ? c : { ...c, offset: shift(c.offset) })) };
    }
  }

  const oldOutline = extractOutline(before, classify(before));
  const newOutline = extractOutline(after, classify(after));
  const oldOffsets = oldOutline.map((o) => o.offset);
  const oldScenes = new Set(oldOutline.filter((o) => o.type === 'SCENE').map((o) => o.offset));
  const newOffsets = newOutline.map((o) => o.offset);
  const olds = cards.placed.map((card) => ({ card, block: blockAt(before, card.offset, oldOffsets), scene: oldScenes.has(card.offset) }));
  const news = newOutline.filter((o) => o.type === 'SCENE').map((o) => blockAt(after, o.offset, newOffsets));

  const owner = new Map<number, string>(); // posición de la escena → ficha
  const done = new Set<string>();
  type Old = (typeof olds)[number];
  const claim = (old: Old, scene: Block) => {
    owner.set(scene.offset, old.card.id);
    done.add(old.card.id);
  };
  /** Sitios donde puede haber quedado una ficha (al insertar justo en ella, antes o después) */
  const spots = (o: number) => {
    const list: number[] = [];
    if (o >= to) list.push(o + delta);
    if (o <= from) list.push(o);
    return list;
  };
  const byPlace = (fits: (old: Old, scene: Block) => boolean) => {
    for (const old of olds) {
      if (done.has(old.card.id)) continue;
      const places = spots(old.card.offset);
      const scene = news.find((n) => places.includes(n.offset) && !owner.has(n.offset) && fits(old, n));
      if (scene) claim(old, scene);
    }
  };
  const inOrder = (same: (old: Block, scene: Block) => boolean) => {
    for (const old of olds) {
      if (done.has(old.card.id) || !old.scene) continue;
      const scene = news.find((n) => !owner.has(n.offset) && same(old.block, n));
      if (scene) claim(old, scene);
    }
  };
  /** ¿Se ha borrado la escena? Al pegar encima, el principio y el final pueden coincidir por casualidad */
  const gone = ({ block }: Old) => {
    const removed = Math.min(block.offset + block.text.length, to) - Math.max(block.offset, from);
    return removed > 0 && removed >= block.text.length * 0.8;
  };

  byPlace((old, n) => old.block.text === n.text);
  inOrder((a, b) => a.text === b.text);
  if (kind === 'edit') byPlace((old, n) => old.block.heading === n.heading);
  inOrder((a, b) => a.heading === b.heading);
  if (kind === 'edit')
    byPlace((old, n) => !gone(old) || !bodyOf(old.block) || changeRatio(old.block.text, n.text) < SAME_SCENE);
  inOrder((a, b) => bodyOf(a) !== '' && bodyOf(a) === bodyOf(b));
  // Un reemplazo que toca muchas escenas a la vez: se emparejan en orden las que se parecen
  const restOld = olds.filter((o) => o.scene && !done.has(o.card.id));
  const restNew = news.filter((n) => !owner.has(n.offset));
  if (restOld.length === restNew.length)
    restOld.forEach((old, i) => {
      if (changeRatio(old.block.text, restNew[i].text) < SAME_SCENE) claim(old, restNew[i]);
    });

  // Fichas que se quedan sin escena
  const placed: PlacedCard[] = [];
  let unplaced = cards.unplaced;
  const retire = (old: Old, text: string, start: number) => {
    const stop = start + text.length;
    const kept = ranges
      .filter((r) => r.end > start && r.start < stop)
      .map((r) => ({ category: r.category, start: Math.max(r.start, start) - start, end: Math.min(r.end, stop) - start }));
    unplaced = [...unplaced, { id: old.card.id, heading: old.block.heading, text, ranges: kept, origin: 'removed' }];
  };
  for (const old of olds) {
    if (done.has(old.card.id)) continue;
    const work = hasData(cards.data[old.card.id]);
    const { block } = old;
    if (kind === 'replace') {
      if (work) retire(old, block.text, block.offset);
      continue;
    }
    const body = bodyOf(block);
    const at = lineStart(after, shift(block.offset));
    const typing = !body && after.slice(from, end).trim() !== '' && after.slice(at, lineEnd(after, at)).trim() !== '';
    if ((!gone(old) || typing) && !newOffsets.includes(at)) {
      // El encabezado está a medio escribir, o la escena se ha unido a la anterior: la ficha espera
      placed.push({ id: old.card.id, offset: at });
    } else if (work || (old.scene && body && gone(old))) {
      const start = gone(old) ? block.offset : Math.max(block.offset, from);
      if (gone(old)) retire(old, block.text, start);
      else retire(old, before.slice(start, Math.max(start, Math.min(block.offset + block.text.length, to))), start);
    }
  }

  // Escenas sin ficha: vuelve la de una escena retirada con el mismo texto, o estrenan una
  for (const n of news) {
    let id = owner.get(n.offset);
    if (!id) {
      const back = unplaced.find((u) => u.origin === 'removed' && u.text.trimEnd() === n.text);
      if (back) unplaced = unplaced.filter((u) => u !== back);
      id = back?.id ?? newId();
    }
    placed.push({ id, offset: n.offset });
  }
  placed.sort((a, b) => a.offset - b.offset);
  return { ...cards, placed, unplaced };
}
