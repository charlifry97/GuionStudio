// El Tablero: el guion como tarjetas que se ordenan, se retiran y se prueban en otro orden.
// Un orden es la lista de trozos del guion: la ficha de cada escena, y los actos y
// secuencias por su texto (las claves de `partsOf`). «Sin colocar» queda fuera de la lista.
import { partsOf, settled, type Part } from './merge';
import { SCENE_RE, extractCharacters, extractOutline, classify, mergeRanges, sceneSynopsis } from './parser';
import { hasData, newId, scenesOf } from './sceneCards';
import { applyScriptEdit } from './scriptEdits';
import type { HighlightRange, Piece, PlacedCard, ProjectDocument, SceneCards, SceneData, UndoEntry, UnplacedCard } from '../types/guion';

export const START = 'START';
export const isAct = (key: string) => key.startsWith('ACT:');
export const isSequence = (key: string) => key.startsWith('SEQ:');
const isScene = (key: string) => !isAct(key) && !isSequence(key);

/** El orden que tiene el guion ahora */
export const orderOf = (doc: ProjectDocument): string[] =>
  partsOf(doc.content, doc.cards.placed).filter((p) => p.key !== START).map((p) => p.key);

// ── Columnas ──

export interface BoardGroup {
  /** Secuencia; `null` si las escenas cuelgan directamente del acto */
  key: string | null;
  label: string;
  scenes: string[];
}
export interface BoardColumn {
  /** Acto; `null` para lo que va antes del primero o si no hay actos */
  key: string | null;
  label: string;
  groups: BoardGroup[];
}

export function columnsOf(doc: ProjectDocument, order: string[]): BoardColumn[] {
  const labels = new Map(partsOf(doc.content, doc.cards.placed).map((p) => [p.key, p.label]));
  const columns: BoardColumn[] = [{ key: null, label: '', groups: [{ key: null, label: '', scenes: [] }] }];
  for (const key of order) {
    const column = columns[columns.length - 1];
    if (isAct(key)) columns.push({ key, label: labels.get(key) ?? '', groups: [{ key: null, label: '', scenes: [] }] });
    else if (isSequence(key)) column.groups.push({ key, label: labels.get(key) ?? '', scenes: [] });
    else column.groups[column.groups.length - 1].scenes.push(key);
  }
  for (const c of columns) if (c.groups.length > 1 && !c.groups[0].scenes.length) c.groups.shift();
  const [first] = columns;
  return columns.length > 1 && first.groups.every((g) => g.key === null && !g.scenes.length) ? columns.slice(1) : columns;
}

// ── Mover ──

/** Pone la escena detrás de `after`: START es el principio y `null` el final */
export function moveScene(order: string[], key: string, after: string | null): string[] {
  if (key === after) return order;
  const rest = order.filter((k) => k !== key);
  const at = after === START ? 0 : after === null ? rest.length : rest.indexOf(after) + 1;
  return at === 0 && after !== START ? order : [...rest.slice(0, at), key, ...rest.slice(at)];
}

/** Lleva una secuencia, con sus escenas, delante de otra o al final del acto `act` */
export function moveSequence(order: string[], key: string, act: string | null, before: string | null): string[] {
  const from = order.indexOf(key);
  if (from < 0 || key === before) return order;
  let to = from + 1;
  while (to < order.length && isScene(order[to])) to++;
  const block = order.slice(from, to);
  const rest = [...order.slice(0, from), ...order.slice(to)];
  let at = before === null ? -1 : rest.indexOf(before);
  if (at < 0) {
    at = act === null ? 0 : rest.indexOf(act) + 1;
    while (at < rest.length && !isAct(rest[at])) at++;
  }
  return [...rest.slice(0, at), ...block, ...rest.slice(at)];
}

/** Lo que no está en `order` entra detrás de lo que lleva delante en `now` */
function complete(order: string[], now: string[], skip: (key: string) => boolean): string[] {
  const list = [...order];
  const has = new Set(order);
  now.forEach((key, i) => {
    if (has.has(key) || skip(key)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) {
      if (!has.has(now[j])) continue;
      at = list.indexOf(now[j]) + 1;
      break;
    }
    list.splice(at, 0, key);
    has.add(key);
  });
  return list;
}

const same = (a: string[], b: string[]) => a.length === b.length && a.every((k, i) => k === b[i]);

/** Una tarjeta suelta, lista para entrar en el guion */
function textToPlace(card: UnplacedCard, heading: string): { text: string; ranges: HighlightRange[] } {
  const text = card.text.trimEnd();
  if (SCENE_RE.test(text.split('\n', 1)[0].trim())) return { text, ranges: card.ranges };
  const head = `${heading}${text ? '\n\n' : ''}`;
  return { text: head + text, ranges: card.ranges.map((r) => ({ ...r, start: r.start + head.length, end: r.end + head.length })) };
}

/**
 * Deja el guion en el orden `order`, en un solo paso de deshacer. Las escenas que falten van a
 * «Sin colocar» con su texto y sus resaltados; las tarjetas sueltas que aparezcan entran en el
 * guion (con `heading` si no tienen encabezado). Actos y secuencias no se quitan nunca.
 */
export function arrange(doc: ProjectDocument, order: string[], heading: string): ProjectDocument {
  const { content } = doc;
  const now = orderOf(doc);
  const loose = new Map(doc.cards.unplaced.map((u) => [u.id, u]));
  const inScript = new Set(now);
  const target = complete([...new Set(order)].filter((k) => inScript.has(k) || loose.has(k)), now, isScene);
  if (same(target, now)) return doc;

  // Una línea en blanco al final, para que la última escena no se pegue a la siguiente
  const whole = content.trim() ? content + '\n\n'.slice(Math.min(2, content.length - content.replace(/\n+$/, '').length)) : content;
  const parts = new Map(partsOf(whole, doc.cards.placed).map((p) => [p.key, p]));
  const keys = parts.has(START) ? [START, ...target] : target;
  const kept = keys.map((k) => parts.get(k)).filter((p): p is Part => Boolean(p));
  if (kept.length === parts.size && kept.length === keys.length) {
    const pieces: Piece[] = kept.map((p) => ({ start: p.start, end: p.start + p.raw.length }));
    return applyScriptEdit(doc, kept.map((p) => p.raw).join(''), { pieces });
  }

  let text = '';
  const ranges: HighlightRange[] = [];
  const placed: PlacedCard[] = [];
  const within = (p: Part, size: number) =>
    doc.highlights.ranges
      .filter((r) => r.end > p.start && r.start < p.start + size)
      .map((r) => ({ category: r.category, start: Math.max(r.start - p.start, 0), end: Math.min(r.end - p.start, size) }));
  const cardsIn = (p: Part) => doc.cards.placed.filter((c) => c.offset >= p.start && c.offset < p.start + p.raw.length);
  const put = (list: HighlightRange[]) => ranges.push(...list.map((r) => ({ ...r, start: r.start + text.length, end: r.end + text.length })));
  for (const key of keys) {
    const part = parts.get(key);
    if (part) {
      put(within(part, part.raw.length));
      placed.push(...cardsIn(part).map((c) => ({ ...c, offset: c.offset - part.start + text.length })));
      text += part.raw;
    } else {
      const card = textToPlace(loose.get(key)!, heading);
      put(card.ranges);
      placed.push({ id: key, offset: text.length });
      text += `${card.text}\n\n`;
    }
  }
  const unplaced = doc.cards.unplaced.filter((u) => !target.includes(u.id));
  for (const [key, part] of parts) {
    if (keys.includes(key)) continue;
    const body = part.raw.trimEnd();
    unplaced.push({ id: key, heading: part.label, text: body, ranges: within(part, body.length), origin: 'removed' });
    // Fichas en espera de su encabezado: si guardan algo, no se pierden con la escena
    for (const c of cardsIn(part))
      if (c.id !== key && hasData(doc.cards.data[c.id])) unplaced.push({ id: c.id, heading: '', text: '', ranges: [], origin: 'removed' });
  }
  // El texto de una idea puede traer más escenas: cada una estrena ficha
  const has = new Set(placed.map((c) => c.offset));
  for (const { offset } of scenesOf(text)) if (!has.has(offset)) placed.push({ id: newId(), offset });
  placed.sort((a, b) => a.offset - b.offset);
  return applyScriptEdit(doc, text, { ranges: mergeRanges(ranges), cards: { ...doc.cards, placed, unplaced } });
}

// ── «Sin colocar» ──
// Lo que se hace con las tarjetas sueltas no es un paso del guion: se apunta también en los
// pasos guardados, para que deshacer el guion no se lo lleve.

function onLoose(doc: ProjectDocument, change: (list: UnplacedCard[], placed: PlacedCard[]) => UnplacedCard[]): ProjectDocument {
  const on = (e: UndoEntry): UndoEntry => ({ ...e, unplaced: change(e.unplaced, e.placed) });
  return {
    ...doc,
    cards: { ...doc.cards, unplaced: change(doc.cards.unplaced, doc.cards.placed) },
    undoStack: doc.undoStack.map(on),
    redoStack: doc.redoStack.map(on),
    modified: true,
  };
}

export const addLoose = (doc: ProjectDocument, card: UnplacedCard): ProjectDocument =>
  onLoose(doc, (list, placed) => (list.some((u) => u.id === card.id) || placed.some((c) => c.id === card.id) ? list : [...list, card]));

export const addIdea = (doc: ProjectDocument, id: string, text: string): ProjectDocument =>
  addLoose(doc, { id, heading: '', text, ranges: [], origin: 'idea' });

export const editLoose = (doc: ProjectDocument, id: string, patch: Partial<UnplacedCard>): ProjectDocument =>
  onLoose(doc, (list) => list.map((u) => (u.id === id ? { ...u, ...patch } : u)));

export const removeLoose = (doc: ProjectDocument, id: string): ProjectDocument =>
  onLoose(doc, (list) => list.filter((u) => u.id !== id));

/** Lo que la persona apunta en la ficha; un campo vacío se quita */
export function editData(doc: ProjectDocument, id: string, patch: Partial<SceneData>): ProjectDocument {
  const data = Object.fromEntries(Object.entries({ ...doc.cards.data[id], ...patch }).filter(([, v]) => v !== undefined && v !== ''));
  return { ...doc, cards: { ...doc.cards, data: { ...doc.cards.data, [id]: data } }, modified: true };
}

// ── Probar otro orden ──

export interface Trial {
  name: string;
  order: string[];
  /** Escenas del guion retiradas en la prueba */
  out: string[];
  /** Tarjetas sueltas colocadas en la prueba */
  loose: string[];
}

const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** Las pruebas guardadas en el proyecto; las dañadas se descartan */
export function readTrials(cards: SceneCards): Record<string, Trial> {
  const raw = cards.trials;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw as Record<string, Trial | null>).filter(
      ([, t]) => t && typeof t === 'object' && typeof t.name === 'string' && strings(t.order) && strings(t.out) && strings(t.loose)
    )
  ) as Record<string, Trial>;
}

function putTrial(doc: ProjectDocument, id: string, trial: Trial | undefined): ProjectDocument {
  const { [id]: _old, ...others } = readTrials(doc.cards);
  const { trials: _t, ...cards } = doc.cards;
  const trials = trial ? { ...others, [id]: trial } : others;
  return { ...doc, cards: { ...cards, ...(Object.keys(trials).length ? { trials } : {}) } as SceneCards, modified: true };
}

/** Una prueba nueva, que empieza como `from` (el orden actual si no se dice) */
export function createTrial(doc: ProjectDocument, id: string, name: string, from?: Trial): ProjectDocument {
  return putTrial(doc, id, from ? { ...from, name } : { name, order: orderOf(doc), out: [], loose: [] });
}
export const removeTrial = (doc: ProjectDocument, id: string): ProjectDocument => putTrial(doc, id, undefined);
export function renameTrial(doc: ProjectDocument, id: string, name: string): ProjectDocument {
  const trial = readTrials(doc.cards)[id];
  return trial ? putTrial(doc, id, { ...trial, name }) : doc;
}

/** Cambia el orden de una prueba; el guion no se toca */
export function setTrialOrder(doc: ProjectDocument, id: string, order: string[]): ProjectDocument {
  const trial = readTrials(doc.cards)[id];
  if (!trial) return doc;
  const has = new Set(order);
  return putTrial(doc, id, {
    ...trial,
    order,
    out: orderOf(doc).filter((k) => isScene(k) && !has.has(k)),
    loose: doc.cards.unplaced.filter((u) => has.has(u.id)).map((u) => u.id),
  });
}

/** El orden de la prueba con el guion de ahora: lo nuevo entra en su sitio y lo borrado sale */
export function resolveTrial(doc: ProjectDocument, trial: Trial): string[] {
  const now = orderOf(doc);
  const inScript = new Set(now);
  const known = new Set(trial.order);
  // Un acto o secuencia con otro nombre es el mismo si faltan tantos como han aparecido
  const renamed = new Map<string, string>();
  for (const kind of [isAct, isSequence]) {
    const gone = trial.order.filter((k) => kind(k) && !inScript.has(k));
    const fresh = now.filter((k) => kind(k) && !known.has(k));
    if (gone.length === fresh.length) gone.forEach((k, i) => renamed.set(k, fresh[i]));
  }
  const loose = new Set(doc.cards.unplaced.filter((u) => trial.loose.includes(u.id)).map((u) => u.id));
  const order = trial.order.map((k) => renamed.get(k) ?? k).filter((k) => inScript.has(k) || loose.has(k));
  return complete(order, now, (k) => trial.out.includes(k));
}

/** Cuántas escenas cambian al aplicar la prueba */
export function diffTrial(doc: ProjectDocument, trial: Trial): { moved: number; removed: number; added: number } {
  const now = orderOf(doc);
  const next = resolveTrial(doc, trial);
  const [inNow, inNext] = [new Set(now), new Set(next)];
  const common = next.filter((k) => inNow.has(k));
  const still = settled(now.filter((k) => inNext.has(k)), common);
  return {
    moved: common.filter((k) => isScene(k) && !still.has(k)).length,
    removed: now.filter((k) => !inNext.has(k)).length,
    added: next.length - common.length,
  };
}

export function applyTrial(doc: ProjectDocument, id: string, heading: string): ProjectDocument {
  const trial = readTrials(doc.cards)[id];
  return trial ? arrange(doc, resolveTrial(doc, trial), heading) : doc;
}

// ── Lo que enseña cada tarjeta ──

export interface BoardCard {
  id: string;
  heading: string;
  /** Número en el guion; las sueltas no tienen */
  number?: number;
  summary: string;
  ownSummary: boolean;
  characters: string[];
  pages: number;
  data: SceneData;
  loose?: UnplacedCard;
}

export function boardOf(doc: ProjectDocument): Map<string, BoardCard> {
  const cards = new Map<string, BoardCard>();
  const add = (id: string, heading: string, raw: string, number?: number, loose?: UnplacedCard) => {
    const rows = classify(raw);
    const [first] = extractOutline(raw, rows);
    const data = doc.cards.data[id] ?? {};
    const own = typeof data.summary === 'string' && data.summary.trim() !== '';
    const auto = first?.type === 'SCENE' ? sceneSynopsis(raw, [first], first) : raw.trim();
    cards.set(id, {
      id,
      heading,
      number,
      summary: own ? data.summary! : auto,
      ownSummary: own,
      characters: extractCharacters(raw, rows),
      pages: Math.max(0.1, Math.round(((raw.trimEnd().split('\n').length + 1) / 55) * 10) / 10),
      data,
      ...(loose ? { loose } : {}),
    });
  };
  let n = 0;
  for (const p of partsOf(doc.content, doc.cards.placed)) if (p.type === 'SCENE') add(p.key, p.label, p.raw, ++n);
  for (const u of doc.cards.unplaced) add(u.id, u.heading, u.text, undefined, u);
  return cards;
}
