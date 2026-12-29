// Fichas de escena: qué ficha acompaña a cada escena del guion.
import { classify, extractOutline } from './parser';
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
export const hasData = (data: SceneData | undefined): boolean => filled(data);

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
  cards.unplaced.length > 0 || cards.placed.some((c) => hasData(cards.data[c.id]));
