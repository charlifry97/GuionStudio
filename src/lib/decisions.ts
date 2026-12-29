// Las decisiones que quedan al juntar dos versiones: leerlas, resolverlas y deshacerlas.
import { addLoose } from './board';
import { createDocFromProject } from './documents';
import { mergeRanges } from './parser';
import { mergeLines, partsOf, sameText } from './merge';
import { hashOf } from './hash';
import { applyScriptEdit, markUndone, MAX_UNDO } from './scriptEdits';
import type { Decision, DecisionVersion, GuionProjectFile, HighlightRange, Piece, ProjectDocument, StorySectionKey } from '../types/guion';

export { readPending } from './pending';

export type Choice = 'a' | 'b' | 'both';

/** Ctrl+Z tras una decisión devuelve también la pregunta */
const remember = (doc: ProjectDocument, next: ProjectDocument, joined = false): ProjectDocument => {
  if (next.undoStack === doc.undoStack) return next;
  const last = next.undoStack[next.undoStack.length - 1];
  return { ...next, undoStack: [...next.undoStack.slice(0, -1), { ...last, pending: doc.pending, ...(joined ? { joined } : {}) }] };
};

const signed = (v: DecisionVersion) => `— ${v.from} —`;
const both = (a: DecisionVersion, b: DecisionVersion) => `${a.text.trimEnd()}\n\n${signed(b)}\n${b.text}`;

/** Deja la versión `v` como tarjeta en «Sin colocar» */
function keepAside(doc: ProjectDocument, d: Decision, v: DecisionVersion): ProjectDocument {
  if (!v.text.trim()) return doc;
  const id = `v-${hashOf(d.id + v.text)}`.slice(0, 40);
  if (doc.cards.unplaced.some((u) => u.id === id)) return doc;
  const heading = v.text.split('\n', 1)[0].trim();
  return addLoose(doc, { id, heading, text: v.text, ranges: v.ranges ?? [], origin: 'removed', from: v.from });
}

function useScene(doc: ProjectDocument, d: Decision, v: DecisionVersion): ProjectDocument {
  const part = partsOf(doc.content, doc.cards.placed).find((p) => p.key === d.key);
  // Ya no está en el guion: la otra versión se guarda aparte
  if (!part) return keepAside(doc, d, v);
  const { content } = doc;
  const end = part.start + part.raw.length;
  if (v.gone) return applyScriptEdit(doc, content.slice(0, part.start) + content.slice(end));
  const tail = part.raw.slice(part.raw.trimEnd().length);
  const raw = v.text + (tail || (end < content.length ? '\n\n' : ''));
  const delta = raw.length - part.raw.length;
  const ranges: HighlightRange[] = [
    ...doc.highlights.ranges.flatMap((r) => [
      { ...r, end: Math.min(r.end, part.start) },
      { ...r, start: Math.max(r.start, end) + delta, end: r.end + delta },
    ]),
    ...(v.ranges ?? []).map((r) => ({ ...r, start: r.start + part.start, end: r.end + part.start })),
  ];
  const next = applyScriptEdit(doc, content.slice(0, part.start) + raw + content.slice(end), { ranges: mergeRanges(ranges) });
  // Es la misma escena aunque no se parezca en nada: conserva su ficha
  const placed = doc.cards.placed
    .filter((c) => c.offset <= part.start || c.offset >= end)
    .map((c) => (c.offset >= end ? { ...c, offset: c.offset + delta } : c));
  const has = new Set(placed.map((c) => c.offset));
  return {
    ...next,
    cards: {
      ...next.cards,
      placed: [...placed, ...next.cards.placed.filter((c) => !has.has(c.offset) && !placed.some((p) => p.id === c.id))].sort((x, y) => x.offset - y.offset),
      unplaced: doc.cards.unplaced,
    },
  };
}

function useOrder(doc: ProjectDocument, v: DecisionVersion): ProjectDocument {
  const whole = doc.content.endsWith('\n') ? doc.content : `${doc.content}\n\n`;
  const parts = partsOf(whole, doc.cards.placed);
  const rank = new Map((v.order ?? []).map((o, i) => [o.key, i]));
  // Lo que no estaba al preguntar (escenas nuevas) sigue detrás de la que lleva delante
  const groups: { rank: number; parts: typeof parts }[] = [];
  for (const p of parts) {
    const r = p.type === 'START' ? -1 : rank.get(p.key);
    if (r === undefined && groups.length) groups[groups.length - 1].parts.push(p);
    else groups.push({ rank: r ?? -1, parts: [p] });
  }
  const pieces: Piece[] = groups
    .sort((a, b) => a.rank - b.rank)
    .flatMap((g) => g.parts)
    .map((p) => ({ start: p.start, end: p.start + p.raw.length }));
  if (pieces.every((p, i) => !i || p.start === pieces[i - 1].end)) return doc;
  return applyScriptEdit(doc, pieces.map((p) => whole.slice(p.start, p.end)).join(''), { pieces });
}

function useField(doc: ProjectDocument, d: Decision, value: unknown): ProjectDocument {
  const [group, key, ...inner] = JSON.parse(d.key) as string[];
  const put = <T extends object>(record: T, k: string): T => {
    const { [k]: _old, ...rest } = record as Record<string, unknown>;
    return (value === undefined ? rest : { ...rest, [k]: value }) as T;
  };
  /** Pone el valor al final del camino, sin tocar lo demás */
  const deep = (record: Record<string, unknown>, [k, ...more]: string[]): Record<string, unknown> =>
    more.length ? { ...record, [k]: deep((record[k] ?? {}) as Record<string, unknown>, more) } : put(record, k);
  if (group === 'title') return { ...doc, projectTitle: String(value ?? '') };
  if (group === 'metadata') return { ...doc, metadata: { ...doc.metadata, [key]: value ?? '' } };
  if (group === 'categories') return { ...doc, highlights: { ...doc.highlights, categories: put(doc.highlights.categories, key) } };
  if (group === 'extra') return { ...doc, extra: put(doc.extra, key) };
  if (group === 'cards-extra') return { ...doc, cards: put(doc.cards, key) };
  if (group === 'cards') return { ...doc, cards: { ...doc.cards, data: { ...doc.cards.data, [key]: deep(doc.cards.data[key] ?? {}, inner) } } };
  if (['characters', 'models', 'comments', 'reviews'].includes(group)) return { ...doc, extra: deep(doc.extra, [group, key, ...inner]) };
  return doc;
}

/** Lo que hay ahora en el campo de una decisión */
function fieldNow(doc: ProjectDocument, d: Decision): unknown {
  const [group, ...path] = JSON.parse(d.key) as string[];
  const from: Record<string, unknown> = {
    ...doc.extra, title: doc.projectTitle, metadata: doc.metadata, categories: doc.highlights.categories, extra: doc.extra, cards: doc.cards.data, 'cards-extra': doc.cards,
  };
  return path.reduce<unknown>((v, k) => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined), from[group]);
}
/** Notas y textos largos: lo que se siga escribiendo en ellos no se puede perder */
const isLong = (d: Decision) => d.kind === 'field' && /"(notes|summary|wants|needs)"\]$/.test(d.key);

/** ¿Tiene sentido quedarse con las dos? */
export const canKeepBoth = (d: Decision): boolean =>
  d.kind === 'file' ||
  d.kind === 'story' ||
  (d.kind === 'scene' && !d.b.gone && !/^(ACT|SEQ|START)/.test(d.key)) ||
  (isLong(d) && Boolean(d.a.text && d.b.text));

/** La decisión con la versión `a` tal como está ahora: se ha podido seguir escribiendo */
export function current(doc: ProjectDocument, d: Decision): Decision {
  if (d.kind === 'story') return { ...d, a: { ...d.a, text: doc.storySections[d.key as StorySectionKey] ?? '' } };
  if (d.kind === 'field') {
    const value = fieldNow(doc, d);
    const text = value === undefined || value === null ? '' : typeof value === 'string' ? value : JSON.stringify(value);
    return text === d.a.text ? d : { ...d, a: { ...d.a, text, value } };
  }
  if (d.kind !== 'scene') return d;
  const part = partsOf(doc.content, doc.cards.placed).find((p) => p.key === d.key);
  if (!part) return d;
  const text = part.raw.trimEnd();
  if (sameText(text, d.a.text)) return d;
  const ranges = doc.highlights.ranges
    .filter((r) => r.end > part.start && r.start < part.start + text.length)
    .map((r) => ({ ...r, start: Math.max(0, r.start - part.start), end: Math.min(r.end - part.start, text.length) }));
  return { ...d, a: { ...d.a, gone: undefined, text, ranges } };
}

/** El texto elegido, con lo que se haya escrito después de la pregunta */
function withLater(d: Decision, now: string): string {
  if (sameText(now, d.a.text)) return d.b.text;
  const m = mergeLines(d.a.text, now, d.b.text);
  return m.conflict ? both(d.b, { ...d.a, text: now }) : m.a;
}

/** Resuelve una decisión. En el proyecto está puesta la versión `a` */
export function decide(doc: ProjectDocument, id: string, choice: Choice): ProjectDocument {
  const d = doc.pending.find((p) => p.id === id);
  if (!d) return doc;
  let next = doc;
  let from = doc;
  if (choice === 'b') {
    if (d.kind === 'scene') {
      // Lo escrito después de la pregunta no está en ninguna versión: se guarda aparte
      const live = current(doc, d);
      if (live !== d) from = keepAside(doc, d, live.a);
      next = useScene(from, d, d.b);
    }
    else if (d.kind === 'order') next = useOrder(doc, d.b);
    else if (d.kind === 'field') next = useField(doc, d, isLong(d) ? withLater(d, current(doc, d).a.text) || undefined : d.b.value);
  }
  if (choice === 'both') {
    if (d.kind === 'scene') next = keepAside(doc, d, d.b);
    else if (d.kind === 'field') next = useField(doc, d, both(current(doc, d).a, d.b));
  }
  const [section] = d.kind === 'file' ? (JSON.parse(d.key) as string[]) : [];
  if (section === 'Guion' && choice === 'b') next = applyScriptEdit(doc, d.b.text, { kind: 'replace' });
  else if ((section && choice === 'b') || (d.kind === 'story' && choice !== 'a')) {
    const key = (section ?? d.key) as StorySectionKey;
    const now = doc.storySections[key] ?? '';
    next = {
      ...doc,
      storySections: { ...doc.storySections, [key]: choice === 'b' ? (d.kind === 'story' ? withLater(d, now) : d.b.text) : both({ ...d.a, text: now }, d.b) },
      storyUndo: { ...doc.storyUndo, [key]: [...(doc.storyUndo[key] ?? []).slice(-(MAX_UNDO - 1)), now] },
      storyRedo: { ...doc.storyRedo, [key]: [] },
    };
  }
  return remember(from, { ...next, pending: doc.pending.filter((p) => p !== d), modified: true });
}

/** Lo que viene de `from`, para todo lo que falta */
export const decideAll = (doc: ProjectDocument, from: string): ProjectDocument =>
  doc.pending.reduce((d, p) => (p.b.from === from ? decide(d, p.id, 'b') : p.a.from === from ? decide(d, p.id, 'a') : d), doc);

/** Pone en el documento abierto el contenido de `project`, en un solo paso de deshacer */
export function adopt(doc: ProjectDocument, project: GuionProjectFile): ProjectDocument {
  const fresh = createDocFromProject(project);
  const storyUndo = { ...doc.storyUndo };
  for (const key of Object.keys(fresh.storySections) as StorySectionKey[])
    if (fresh.storySections[key] !== doc.storySections[key])
      storyUndo[key] = [...(storyUndo[key] ?? []).slice(-(MAX_UNDO - 1)), doc.storySections[key]];
  const next = applyScriptEdit(doc, fresh.content, { ranges: fresh.highlights.ranges, kind: 'replace' });
  return {
    ...remember(doc, next, true),
    projectTitle: fresh.projectTitle,
    metadata: fresh.metadata,
    storySections: fresh.storySections,
    storyUndo,
    joinedStory: fresh.storySections,
    highlights: fresh.highlights,
    cards: fresh.cards,
    extra: fresh.extra,
    pending: fresh.pending,
    projectId: fresh.projectId,
    unidentified: false,
    modified: true,
  };
}

/** Vuelve a lo de antes de juntar, sin que la próxima mezcla lo tome por borrado */
export const undoMerge = (doc: ProjectDocument, before: GuionProjectFile): ProjectDocument => markUndone(adopt(doc, before), true);

const step = (doc: ProjectDocument, key: StorySectionKey, from: 'storyUndo' | 'storyRedo', to: 'storyUndo' | 'storyRedo'): ProjectDocument => {
  const stack = doc[from][key];
  if (!stack.length) return doc;
  const now = doc.storySections[key];
  const text = stack[stack.length - 1];
  const next: ProjectDocument = {
    ...doc,
    storySections: { ...doc.storySections, [key]: text },
    [from]: { ...doc[from], [key]: stack.slice(0, -1) },
    [to]: { ...doc[to], [key]: [...doc[to][key].slice(-(MAX_UNDO - 1)), now] },
    modified: true,
  };
  const joined = doc.joinedStory?.[key];
  if (joined === undefined || now === text) return next;
  return from === 'storyUndo' && now === joined ? markUndone(next, true) : from === 'storyRedo' && text === joined ? markUndone(next, false) : next;
};
/** Deshacer y rehacer en un texto de la historia */
export const undoStory = (doc: ProjectDocument, key: StorySectionKey) => step(doc, key, 'storyUndo', 'storyRedo');
export const redoStory = (doc: ProjectDocument, key: StorySectionKey) => step(doc, key, 'storyRedo', 'storyUndo');
