// Revisión con otras personas: el paquete que se envía, lo que se devuelve y las propuestas de
// cambio, que se aceptan o rechazan una a una. El guion nunca cambia al recibir una revisión.
import { addLoose, arrange, moveScene, orderOf, START } from './board';
import { putExtra } from './characters';
import { commentsFrom, putComments, readComments, type ScriptComment } from './comments';
import { createDocFromProject } from './documents';
import { hashOf } from './hash';
import { classify } from './parser';
import { partsOf, settled, type Part } from './merge';
import { emptyCards, newId } from './sceneCards';
import { applyScriptEdit, replaceMany } from './scriptEdits';
import type { Sealed } from './seal';
import { createEmptyStorySections, parseImportedFile, serializeProject } from './storage';
import { matches } from './textDiff';
import type { GuionProjectFile, PlacedCard, ProjectDocument, UndoEntry } from '../types/guion';

export type ReviewMode = 'comment' | 'edit';
export interface Include {
  story: boolean;
  people: boolean;
  cards: boolean;
  comments: boolean;
}
interface Common {
  application: 'GuionStudio';
  pack: 1;
  /** Identifica el envío: lo que vuelve lleva el mismo */
  id: string;
  from: string;
  mode: ReviewMode;
  at: number;
  project: GuionProjectFile;
  /** Al recibirlo: quién lo firma, ya comprobado. Nunca se lee del paquete */
  by?: Sender;
  /** Al recibirlo: se cambió después de firmarlo */
  tampered?: boolean;
}
export interface Sender {
  number: string;
  name: string;
}
export interface SendPack extends Common {
  kind: 'send';
  to: string;
  message: string;
}
export interface ReturnPack extends Common {
  kind: 'return';
  /** Quién revisa, y un identificador para reconocer sus devoluciones siguientes */
  me: string;
  reader: string;
  /** La versión exacta que se envió */
  base: GuionProjectFile;
  /** Comentarios que ya iban en el envío */
  sent: string[];
}
export type Pack = SendPack | ReturnPack;
export type Locked = { locked: 'newer' | Sealed };

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown, max = 200): string => (typeof v === 'string' ? v.slice(0, max) : '');
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
export const PACK_EXT = 'guionpack';

// ── Empaquetar y desempaquetar ──

/** Solo el guion y a qué escena pertenece cada trozo */
const bare = (p: GuionProjectFile): GuionProjectFile => ({
  version: 2,
  application: 'GuionStudio',
  title: p.title,
  metadata: p.metadata,
  content: p.content,
  story_sections: createEmptyStorySections(),
  highlights: p.highlights,
  ...(p.project_id ? { project_id: p.project_id } : {}),
  cards: { ...emptyCards(), placed: p.cards?.placed ?? [] },
});

export function makePack(
  doc: ProjectDocument,
  o: { from: string; to: string; mode: ReviewMode; message: string; include: Include }
): SendPack {
  const all = serializeProject(doc);
  const { story, people, cards, comments } = o.include;
  const data = Object.fromEntries(
    Object.entries(all.cards?.data ?? {}).map(([id, { roles, cast, ...own }]) => [
      id,
      { ...(cards ? own : {}), ...(people && roles ? { roles } : {}), ...(people && cast ? { cast } : {}) },
    ])
  );
  const project: GuionProjectFile = {
    ...bare(all),
    ...(story ? { story_sections: all.story_sections } : {}),
    ...(people && all.characters ? { characters: all.characters } : {}),
    ...(people && all.models ? { models: all.models } : {}),
    ...(comments && all.comments ? { comments: all.comments } : {}),
  };
  if (cards || people) project.cards = { ...project.cards!, data };
  return { application: 'GuionStudio', pack: 1, kind: 'send', id: newId(), from: o.from, to: o.to, mode: o.mode, message: o.message, at: Date.now(), project };
}

/** Lee un paquete recibido; `null` si el archivo no lo es */
export function readPack(raw: string): Pack | Locked | null {
  let p: unknown;
  try {
    p = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(p) || p.application !== 'GuionStudio' || typeof p.pack !== 'number') return null;
  if (p.pack > 1) return { locked: 'newer' };
  if (isRecord(p.sealed)) {
    const { salt, iv, rounds, data } = p.sealed;
    if (![salt, iv, data].every((s) => typeof s === 'string') || typeof rounds !== 'number') return null;
    return { locked: { salt, iv, rounds, data } as Sealed };
  }
  const project = (v: unknown) => {
    const r = isRecord(v) ? parseImportedFile(JSON.stringify(v), 'x.guion') : null;
    return r?.isProject ? r.project : null;
  };
  const main = project(p.project);
  if (!main || !str(p.id)) return null;
  const common = {
    application: 'GuionStudio' as const,
    pack: 1 as const,
    id: str(p.id),
    from: str(p.from),
    mode: p.mode === 'edit' ? ('edit' as const) : ('comment' as const),
    at: typeof p.at === 'number' ? p.at : 0,
    project: main,
  };
  if (p.kind === 'send') return { ...common, kind: 'send', to: str(p.to), message: str(p.message, 5000) };
  const base = project(p.base);
  if (p.kind !== 'return' || !base || !str(p.reader)) return null;
  return { ...common, kind: 'return', me: str(p.me), reader: str(p.reader), base, sent: strings(p.sent) };
}

/** Lo que recuerda el guion de otra persona mientras se revisa */
export interface Reviewing {
  id: string;
  from: string;
  me: string;
  reader: string;
  mode: ReviewMode;
  message: string;
  at: number;
  sent: string[];
  base: GuionProjectFile;
  /** El escritor que lo envió, si iba firmado: se le puede devolver a su número */
  by?: Sender;
}
export function reviewingOf(doc: ProjectDocument): Reviewing | null {
  const r = doc.extra.reviewing;
  if (!isRecord(r) || !isRecord(r.base) || typeof r.base.content !== 'string' || !str(r.id) || !str(r.reader)) return null;
  return {
    id: str(r.id), from: str(r.from), me: str(r.me), reader: str(r.reader), mode: r.mode === 'edit' ? 'edit' : 'comment',
    message: str(r.message, 5000), at: Number(r.at) || 0, sent: strings(r.sent), base: r.base as unknown as GuionProjectFile,
    ...(isRecord(r.by) && str(r.by.number) ? { by: { number: str(r.by.number), name: str(r.by.name) } } : {}),
  };
}
export const signReview = (doc: ProjectDocument, me: string): ProjectDocument =>
  reviewingOf(doc) ? putExtra(doc, 'reviewing', { ...reviewingOf(doc)!, me }) : doc;

/** Abre el guion de otra persona como un proyecto aparte: nunca se mezcla con los propios */
export function openPack(pack: SendPack, me: string): ProjectDocument {
  const { project_id: _p, pending: _d, last_merge: _l, same_as: _s, reviews: _r, reviewing: _g, ...project } = pack.project;
  const doc = createDocFromProject(project as GuionProjectFile);
  const reviewing: Reviewing = {
    id: pack.id, from: pack.from, me, reader: newId(), mode: pack.mode, message: pack.message, at: pack.at,
    sent: Object.keys(readComments(doc)),
    // Con las fichas ya identificadas, para que lo devuelto hable de las mismas escenas
    base: bare({ ...pack.project, cards: doc.cards }),
    ...(pack.by ? { by: pack.by } : {}),
  };
  return { ...doc, extra: { ...doc.extra, reviewing } };
}

export function makeReturn(doc: ProjectDocument): ReturnPack {
  const r = reviewingOf(doc)!;
  const comments = readComments(doc);
  return {
    application: 'GuionStudio', pack: 1, kind: 'return', id: r.id, from: r.from, me: r.me, reader: r.reader, mode: r.mode, at: Date.now(),
    base: r.base, sent: r.sent,
    project: { ...bare(serializeProject(doc)), ...(Object.keys(comments).length ? { comments } : {}) },
  };
}

// ── Propuestas de cambio ──

export interface Change {
  kind: 'edit' | 'add' | 'remove' | 'move';
  /** Escena, acto o secuencia */
  scene: string;
  label: string;
  before: string;
  after: string;
  /** edit: las líneas sin tocar que lo rodean, y a cuántas líneas en blanco va de la anterior */
  prev?: string;
  next?: string;
  gap?: number;
  /** edit: `before` estaba una sola vez en su escena */
  only?: boolean;
  /** edit: si hay otro sitio que encaja igual, la escena como estaba y la línea en que empieza */
  was?: string;
  line?: number;
  /** add y move: lo que llevaba delante, de más cerca a más lejos */
  behind?: string[];
  state?: 'yes' | 'no' | 'aside';
}
export interface Review {
  by: string;
  at: number;
  changes: Record<string, Change>;
}

const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const linesOf = (raw: string): string[] => {
  const lines = raw.split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  return lines;
};
const BEHIND = 40;

export interface LiveChange extends Change {
  /** Dónde queda en el texto de quien revisa */
  at: number;
}

/** Lo que ha cambiado `theirs` respecto a `base` */
export function changesBetween(base: GuionProjectFile, theirs: GuionProjectFile): LiveChange[] {
  const parts = (p: GuionProjectFile) => partsOf(p.content, p.cards?.placed ?? []);
  const [old, now] = [parts(base), parts(theirs)];
  const oldBy = new Map(old.map((p) => [p.key, p]));
  const nowBy = new Map(now.map((p) => [p.key, p]));
  const common = (list: Part[], other: Map<string, Part>) => list.map((p) => p.key).filter((k) => other.has(k));
  const still = settled(common(old, nowBy), common(now, oldBy));
  const out: LiveChange[] = [];
  now.forEach((p, i) => {
    const o = oldBy.get(p.key);
    const behind = now.slice(Math.max(0, i - BEHIND), i).reverse().map((x) => x.key);
    if (!o) {
      if (p.raw.trim()) out.push({ kind: 'add', scene: p.key, label: p.label, before: '', after: p.raw.trimEnd(), behind, at: p.start });
      return;
    }
    if (!still.has(p.key)) out.push({ kind: 'move', scene: p.key, label: p.label, before: '', after: '', behind, at: p.start });
    out.push(...editsIn(o, p));
  });
  for (const o of old) {
    if (nowBy.has(o.key) || !o.raw.trim()) continue;
    const before = old.slice(0, old.indexOf(o)).reverse().find((x) => nowBy.has(x.key));
    const near = before && nowBy.get(before.key)!;
    out.push({ kind: 'remove', scene: o.key, label: o.label, before: o.raw.trimEnd(), after: '', at: near ? near.start + near.raw.length : 0 });
  }
  return out;
}

function editsIn(o: Part, p: Part): LiveChange[] {
  const [x, y] = [linesOf(o.raw), linesOf(p.raw)];
  if (flat(o.raw) === flat(p.raw)) return [];
  const [tx, ty] = [x, y].map((list) => list.map((l) => l.trim()));
  const pairs = [...matches(tx, ty)].filter(([i]) => tx[i]).sort((a, b) => a[0] - b[0]);
  const offsets = y.reduce<number[]>((all, l) => [...all, all[all.length - 1] + l.length + 1], [p.start]);
  const out: LiveChange[] = [];
  let [i0, j0] = [0, 0];
  for (const [i1, j1] of [...pairs, [x.length, y.length]]) {
    let [i, j, i2, j2] = [i0, j0, i1, j1];
    [i0, j0] = [i1 + 1, j1 + 1];
    if (flat(x.slice(i, i2).join(' ')) === flat(y.slice(j, j2).join(' '))) continue;
    while (i < i2 && j < j2 && !tx[i] && !ty[j]) i++, j++;
    while (i < i2 && j < j2 && !tx[i2 - 1] && !ty[j2 - 1]) i2--, j2--;
    const anchor = i > 0 ? tx.slice(0, i).reduce((at, l, n) => (l ? n : at), -1) : -1;
    const next = tx.slice(i2).find(Boolean);
    const cut = (list: string[], a: number, b: number) => list.slice(a, b).map((l) => `${l}\n`).join('');
    const before = cut(x, i, i2);
    const change: LiveChange = {
      kind: 'edit', scene: o.key, label: o.label, before, after: cut(y, j, j2),
      ...(anchor >= 0 ? { prev: tx[anchor] } : {}), ...(next ? { next } : {}), gap: i - anchor - 1,
      only: before.trim() ? runsOf(tx, linesOf(before).map((l) => l.trim())).length === 1 : false,
      at: offsets[j],
    };
    out.push(repeated(tx, change) ? { ...change, was: o.raw, line: i } : change);
  }
  return out;
}

/** Líneas en las que empieza cada aparición seguida de `run` */
const runsOf = (lines: string[], run: string[]): number[] =>
  lines.flatMap((_, i) => (run.every((l, k) => lines[i + k] === l) ? [i] : []));

/** ¿Podría confundirse de sitio? Lo que cambia, o las líneas que lo rodean, están más de una vez */
const repeated = (lines: string[], c: Change): boolean => {
  const times = (l: string | undefined) => lines.filter((x) => x === l).length;
  return c.before.trim() ? !c.only : times(c.prev) > 1 || (c.prev === undefined && times(c.next) > 1);
};

/** La línea que ocupa ahora la línea `line` de la escena como estaba; -1 si ya no está */
function lineNow(c: Change, text: string[]): number {
  const old = linesOf(c.was!).map((l) => l.trim());
  const now = matches(old, text);
  const run = linesOf(c.before).map((l) => l.trim());
  if (c.before.trim()) {
    const at = run.flatMap((l, k) => (l ? [(now.get(c.line! + k) ?? NaN) - k] : []));
    return at.every((n) => n === at[0]) && runsOf(text, run).includes(at[0]) ? at[0] : -1;
  }
  let prev = c.line! - 1;
  while (prev >= 0 && !old[prev]) prev--;
  return prev < 0 ? -1 : (now.get(prev) ?? -1);
}

export interface Place {
  /** Se puede aplicar tal cual: ese trozo sigue como estaba */
  fits: boolean;
  start: number;
  end: number;
  /** move: dónde entraría la escena */
  to?: number;
}

/** Prepara la búsqueda y dice dónde cae ahora cada propuesta */
export function placeOf(doc: ProjectDocument): (c: Change) => Place & { gone?: boolean } {
  const parts = partsOf(doc.content, doc.cards.placed);
  const by = new Map(parts.map((p) => [p.key, p]));
  const endOf = (p: Part) => p.start + p.raw.length;
  return (c) => {
    const part = by.get(c.scene);
    const near = c.behind?.map((k) => by.get(k)).find(Boolean);
    if (c.kind === 'add') {
      const at = near ? endOf(near) : 0;
      return { fits: !part, start: at, end: at };
    }
    if (!part) return { fits: false, start: doc.content.length, end: doc.content.length, gone: true };
    const whole = { start: part.start, end: part.start + part.raw.trimEnd().length };
    if (c.kind === 'move') return { fits: Boolean(near) || c.behind?.length === 0, ...whole, to: near ? endOf(near) : 0 };
    if (c.kind === 'remove') return { fits: part.type === 'SCENE' || flat(part.raw) === flat(c.before), ...whole };

    const lines = linesOf(part.raw);
    const text = lines.map((l) => l.trim());
    const at = (line: number) => Math.min(endOf(part), part.start + lines.slice(0, line).reduce((n, l) => n + l.length + 1, 0));
    const before = (i: number) => text.slice(0, i).reverse().find(Boolean);
    const after = (i: number) => text.slice(i).find(Boolean);
    if (c.before.trim()) {
      const run = linesOf(c.before).map((l) => l.trim());
      const found = runsOf(text, run);
      if (c.was !== undefined && c.line !== undefined) {
        const i = lineNow(c, text);
        return i < 0 ? { fits: false, ...whole } : { fits: true, start: at(i), end: at(i + run.length) };
      }
      const best =
        found.find((i) => before(i) === c.prev && after(i + run.length) === c.next) ??
        found.find((i) => (c.prev !== undefined && before(i) === c.prev) || (c.next !== undefined && after(i + run.length) === c.next)) ??
        (c.only && found.length === 1 ? found[0] : undefined);
      if (best !== undefined) return { fits: true, start: at(best), end: at(best + run.length) };
      return { fits: false, ...whole };
    }
    // Algo nuevo: detrás de la línea que tenía delante, o delante de la que tenía detrás
    const ends = text.flatMap((l, i) => (l && l === c.prev ? [i] : []));
    const exact = c.was !== undefined && c.line !== undefined && c.prev !== undefined;
    const line = exact ? [lineNow(c, text)].find((i) => i >= 0) : (ends.find((i) => after(i + 1) === c.next) ?? ends[0]);
    if (exact && line === undefined) return { fits: false, ...whole };
    if (line !== undefined) {
      let to = line + 1;
      while (to < text.length && !text[to] && to - line - 1 < (c.gap ?? 0)) to++;
      return { fits: true, start: at(to), end: at(to) };
    }
    const next = c.next === undefined ? -1 : text.indexOf(c.next);
    if (next >= 0) return { fits: true, start: at(next), end: at(next) };
    return { fits: false, ...whole };
  };
}

export function readReviews(doc: ProjectDocument): Record<string, Review> {
  const raw = doc.extra.reviews;
  if (!isRecord(raw)) return {};
  const fits = (c: unknown): c is Change =>
    isRecord(c) && ['edit', 'add', 'remove', 'move'].includes(String(c.kind)) && [c.scene, c.label, c.before, c.after].every((s) => typeof s === 'string') &&
    (c.was === undefined || typeof c.was === 'string') && (c.line === undefined || Number.isInteger(c.line)) &&
    (c.behind === undefined || (Array.isArray(c.behind) && c.behind.every((k) => typeof k === 'string')));
  return Object.fromEntries(
    Object.entries(raw).flatMap(([id, r]) =>
      isRecord(r) && typeof r.by === 'string' && isRecord(r.changes)
        ? [[id, { by: r.by, at: Number(r.at) || 0, changes: Object.fromEntries(Object.entries(r.changes).filter((e): e is [string, Change] => fits(e[1]))) }]]
        : []
    )
  );
}
const putReviews = (doc: ProjectDocument, all: Record<string, Review>) => putExtra(doc, 'reviews', all as unknown as Record<string, unknown>);

/** Incorpora una devolución: comentarios y propuestas. `null` si es de otro proyecto */
export function importReturn(doc: ProjectDocument, pack: Pack): { doc: ProjectDocument; review: string; comments: number; changes: number } | null {
  if (pack.kind !== 'return') return null;
  const of = pack.base.project_id;
  if (!of || (of !== doc.projectId && !strings(doc.extra.same_as).includes(of))) return null;

  const mine = readComments(doc);
  const all: Record<string, ScriptComment> = { ...mine };
  const sent = new Set(pack.sent);
  let comments = 0;
  for (const [id, c] of Object.entries(commentsFrom(pack.project.comments))) {
    const signed = Object.fromEntries(Object.entries(c.replies ?? {}).map(([r, v]) => [r, { ...v, by: pack.me }]));
    if (mine[id]) {
      const fresh = Object.entries(signed).filter(([r]) => !mine[id].replies?.[r]);
      if (!fresh.length) continue;
      comments += fresh.length;
      all[id] = { ...mine[id], replies: { ...mine[id].replies, ...Object.fromEntries(fresh) } };
    } else if (!sent.has(id)) {
      comments++;
      all[id] = { ...c, by: pack.me, ...(c.replies ? { replies: signed } : {}) };
    }
  }

  const review = hashOf(`${pack.id}:${pack.reader}`);
  const reviews = readReviews(doc);
  const known = reviews[review]?.changes ?? {};
  const changes: Record<string, Change> = Object.fromEntries(Object.entries(known).filter(([, c]) => c.state));
  let added = 0;
  if (pack.mode === 'edit') {
    const seen = new Map<string, number>();
    for (const { at: _at, ...c } of changesBetween(pack.base, pack.project)) {
      const key = hashOf(JSON.stringify([c.kind, c.scene, c.before, c.after, c.prev ?? '']));
      const n = seen.get(key) ?? 0;
      seen.set(key, n + 1);
      const id = n ? `${key}-${n}` : key;
      if (changes[id]) continue;
      if (!known[id]) added++;
      changes[id] = c;
    }
  }
  let next = comments ? putComments(doc, all) : doc;
  if (added || Object.keys(changes).length !== Object.keys(known).length)
    next = putReviews(next, { ...reviews, [review]: { by: pack.me, at: pack.at, changes } });
  return { doc: next, review, comments, changes: added };
}

/** El proyecto elegido a mano para una devolución: desde ahora se reconoce solo */
export function adoptReturn(doc: ProjectDocument, pack: ReturnPack): ProjectDocument {
  const of = pack.base.project_id;
  const known = strings(doc.extra.same_as);
  return !of || of === doc.projectId || known.includes(of) ? doc : { ...doc, extra: { ...doc.extra, same_as: [...known, of] } };
}

export interface ReturnPlace {
  key: string;
  /** Archivo y fecha, para distinguir dos con el mismo título */
  detail: string;
  doc: ProjectDocument;
}
/**
 * Dónde puede ir una devolución. Un proyecto anterior a la 4.0 no guarda su identificador hasta
 * que se guarda: al reabrirlo es otro, y solo queda compararlo por contenido y título.
 */
export function placesFor(all: ReturnPlace[], pack: ReturnPack): { places: ReturnPlace[]; pick: string; sure: boolean; /** Un solo proyecto con su mismo título y contenido */ twin: boolean } {
  const own = all.filter((p) => !reviewingOf(p.doc));
  const exact = own.find((p) => importReturn(p.doc, pack));
  if (exact) return { places: [exact], pick: exact.key, sure: true, twin: false };
  // Al abrir un guion sus títulos pasan a mayúsculas: no cuenta como otro texto
  const plain = (t: string) => t.replace(/\s+/g, ' ').trim().toLocaleLowerCase();
  const [title, text] = [plain(pack.base.title), plain(pack.base.content)];
  const like = ({ doc }: ReturnPlace) =>
    (plain(doc.projectTitle) === title ? 1 : 0) + (text && plain(doc.content) === text ? 2 : 0);
  const score = new Map(own.map((p) => [p, like(p)]));
  const places = [...own].sort((a, b) => score.get(b)! - score.get(a)!);
  return { places, pick: places[0] && score.get(places[0]) ? places[0].key : '', sure: false, twin: places.filter((p) => score.get(p) === 3).length === 1 };
}

type Mark = NonNullable<UndoEntry['marks']>[number];
/** Pone el estado de una propuesta; sin estado vuelve a estar por decidir */
export function markChange(doc: ProjectDocument, { review, change, state }: Mark): ProjectDocument {
  const all = readReviews(doc);
  const old = all[review]?.changes[change];
  if (!old) return doc;
  const { state: _old, ...rest } = old;
  const changes = { ...all[review].changes, [change]: state ? { ...rest, state } : rest };
  return putReviews(doc, { ...all, [review]: { ...all[review], changes } });
}
export const reject = (doc: ProjectDocument, review: string, change: string): ProjectDocument => markChange(doc, { review, change, state: 'no' });

/** La propuesta pasa a «Sin colocar», firmada, para usarla a mano */
export function keepChange(doc: ProjectDocument, review: string, change: string): ProjectDocument {
  const r = readReviews(doc)[review];
  const c = r?.changes[change];
  if (!c?.after.trim()) return doc;
  const id = `r-${hashOf(review + change)}`.slice(0, 40);
  const kept = doc.cards.unplaced.some((u) => u.id === id)
    ? doc
    : addLoose(doc, { id, heading: c.label, text: c.after.trim(), ranges: [], origin: 'removed', from: r.by });
  return markChange(kept, { review, change, state: 'aside' });
}

/** Aplica una propuesta, en un solo paso de deshacer. `null` si ese trozo ya no está como estaba */
export function accept(doc: ProjectDocument, review: string, change: string): ProjectDocument | null {
  const c = readReviews(doc)[review]?.changes[change];
  if (!c) return null;
  const place = placeOf(doc)(c);
  if (!place.fits) return null;
  let next = doc;
  if (c.kind === 'edit') next = replaceMany(doc, [{ start: place.start, end: place.end, text: glue(doc.content, place.start, c.after) }]);
  else if (c.kind === 'add') next = insertPart(doc, c, place.start);
  else if (c.kind === 'move') {
    const order = orderOf(doc);
    const has = new Set([START, ...order]);
    next = arrange(doc, moveScene(order, c.scene, c.behind!.find((k) => has.has(k)) ?? START), '');
  } else if (/^(ACT|SEQ|START)/.test(c.scene)) next = replaceMany(doc, [{ start: place.start, end: place.end, text: '' }]);
  else next = arrange(doc, orderOf(doc).filter((k) => k !== c.scene), '');
  const marked = markChange(next, { review, change, state: 'yes' });
  if (next.undoStack === doc.undoStack) return marked;
  const last = next.undoStack[next.undoStack.length - 1];
  return { ...marked, undoStack: [...next.undoStack.slice(0, -1), { ...last, marks: [{ review, change, ...(c.state ? { state: c.state } : {}) }] }] };
}

/** Lo que se añade tras una última línea sin salto no puede quedar pegado a ella */
const glue = (content: string, at: number, text: string) => (at > 0 && text && content[at - 1] !== '\n' ? `\n${text}` : text);

function insertPart(doc: ProjectDocument, c: Change, at: number): ProjectDocument {
  const { content } = doc;
  const lead = at === 0 ? '' : '\n\n'.slice(Math.min(2, content.slice(0, at).length - content.slice(0, at).replace(/\n+$/, '').length));
  const text = `${lead}${c.after.trimEnd()}\n${at < content.length ? '\n' : ''}`;
  const shift = <T extends { offset: number }>(p: T): T => (p.offset >= at ? { ...p, offset: p.offset + text.length } : p);
  let placed: PlacedCard[] = doc.cards.placed.map(shift);
  if (!/^(ACT|SEQ|START)/.test(c.scene)) {
    const used = [...doc.cards.placed, ...doc.cards.unplaced].some((x) => x.id === c.scene);
    const card = { id: used || !/^[a-z0-9-]{1,40}$/i.test(c.scene) ? newId() : c.scene, offset: at + lead.length };
    placed = [...placed, card].sort((a, b) => a.offset - b.offset);
  }
  const ranges = doc.highlights.ranges.flatMap((r) =>
    r.start >= at
      ? [{ ...r, start: r.start + text.length, end: r.end + text.length }]
      : r.end <= at
        ? [r]
        : [{ ...r, end: at }, { ...r, start: at + text.length, end: r.end + text.length }]
  );
  return applyScriptEdit(doc, content.slice(0, at) + text + content.slice(at), { ranges, cards: { ...doc.cards, placed } });
}

// ── Escribir desde la vista de revisión, línea a línea ──

/** Lo que ha cambiado quien revisa, en el texto que tiene delante */
export const ownChanges = (doc: ProjectDocument): LiveChange[] => {
  const r = reviewingOf(doc);
  return r?.mode === 'edit' ? changesBetween(r.base, serializeProject(doc)) : [];
};
/** Quita un cambio propio y deja lo demás. Solo textos cambiados y escenas añadidas */
export function revertChange(doc: ProjectDocument, c: LiveChange): ProjectDocument {
  if (c.kind === 'edit') return replaceMany(doc, [{ start: c.at, end: Math.min(doc.content.length, c.at + c.after.length), text: c.before }]);
  const part = c.kind === 'add' && partsOf(doc.content, doc.cards.placed).find((p) => p.start === c.at);
  return part ? replaceMany(doc, [{ start: part.start, end: part.start + part.raw.length, text: '' }]) : doc;
}

const lineAt = (content: string, at: number) => {
  const end = content.indexOf('\n', at);
  return { start: at, end: end < 0 ? content.length : end };
};
/** Cambia la línea que empieza en `at`; vacía, la quita */
export function changeLine(doc: ProjectDocument, at: number, text: string): ProjectDocument {
  const { content } = doc;
  const { start, end } = lineAt(content, at);
  const next = text.trimEnd();
  if (next === content.slice(start, end)) return doc;
  if (next.trim()) return replaceMany(doc, [{ start, end, text: next }]);
  // Entre dos líneas en blanco sobra una de ellas
  const alone = (start === 0 || content.slice(0, start).endsWith('\n\n')) && content[end + 1] === '\n';
  return replaceMany(doc, [{ start, end: Math.min(content.length, end + (alone ? 2 : 1)), text: '' }]);
}
/** Añade texto tras la línea que empieza en `at`: aparte, salvo tras un personaje o una acotación */
export function addBelow(doc: ProjectDocument, at: number, text: string): ProjectDocument {
  if (!text.trim()) return doc;
  const { start, end } = lineAt(doc.content, at);
  const cls = classify(doc.content).find((l) => l.start === start)?.cls;
  const gap = cls === 'CHARACTER' || cls === 'PARENTHETICAL' ? '\n' : '\n\n';
  return replaceMany(doc, [{ start: end, end, text: gap + text.trim() }]);
}

/** Lo que han mandado otras personas y está sin responder; `mark` cambia cuando cambia algo de eso */
export function waitingOf(doc: ProjectDocument, me: string): { who: string; comments: number; changes: number; mark: string } | null {
  const comments = Object.entries(readComments(doc)).filter(([, c]) => !c.done && c.by !== me);
  const changes = Object.entries(readReviews(doc)).flatMap(([rid, r]) => Object.entries(r.changes).filter(([, c]) => !c.state).map(([id]) => ({ id: rid + id, by: r.by })));
  if (!comments.length && !changes.length) return null;
  const who = [...new Set([...comments.map(([, c]) => c.by), ...changes.map((c) => c.by)])].filter(Boolean).join(', ');
  return { who, comments: comments.length, changes: changes.length, mark: hashOf([...comments.map(([id]) => id), ...changes.map((c) => c.id)].sort().join()) };
}

// ── De quién es un proyecto ──

export type ProjectRole = 'own' | 'tutor' | 'collab';
/** `reviewing` tal como está en el archivo: solo lo lleva el guion de otra persona */
export function roleIn(reviewing: unknown): { kind: ProjectRole; from: string } {
  if (!isRecord(reviewing) || !str(reviewing.id)) return { kind: 'own', from: '' };
  return { kind: reviewing.mode === 'edit' ? 'collab' : 'tutor', from: str(reviewing.from) };
}
