// Los personajes: los que hablan en el guion y lo que la persona escribe de cada uno.
// La lista sale siempre del guion; en el proyecto solo se guarda la ficha de quien la tiene.
import { characterName, classify } from './parser';
import { partsOf } from './merge';
import { replaceMany } from './scriptEdits';
import type { ProjectDocument, SceneData } from '../types/guion';

export interface CharacterData {
  name: string;
  /** Otras formas de escribir su nombre en el guion */
  aliases?: string[];
  wants?: string;
  needs?: string;
  notes?: string;
  [other: string]: unknown;
}

export interface CharacterInfo {
  id: string;
  name: string;
  aliases: string[];
  data: CharacterData;
  /** Tiene ficha guardada en el proyecto */
  stored: boolean;
  /** Escenas donde habla, en el orden del guion */
  speaks: string[];
  /** Escenas donde está sin hablar, apuntadas a mano */
  present: string[];
  /** Cuántas veces habla */
  lines: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
export const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
export const cleanName = (name: string): string => name.replace(/\s+/g, ' ').trim().toLocaleUpperCase('es');

/** Las fichas guardadas; las dañadas se saltan */
export function readCharacters(doc: ProjectDocument): Record<string, CharacterData> {
  const raw = doc.extra.characters;
  if (!isRecord(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).filter((e): e is [string, CharacterData] => isRecord(e[1]) && typeof e[1].name === 'string' && e[1].name.trim() !== '')
  );
}

export function putExtra(doc: ProjectDocument, key: string, value: Record<string, unknown>): ProjectDocument {
  const { [key]: _old, ...rest } = doc.extra;
  return { ...doc, extra: Object.keys(value).length ? { ...rest, [key]: value } : rest, modified: true };
}

/** Nombre → ficha, con las otras formas de escribirlo */
function idsByName(stored: Record<string, CharacterData>): Map<string, string> {
  const ids = new Map<string, string>();
  for (const [id, c] of Object.entries(stored)) if (!ids.has(cleanName(c.name))) ids.set(cleanName(c.name), id);
  for (const [id, c] of Object.entries(stored)) for (const a of strings(c.aliases)) if (!ids.has(cleanName(a))) ids.set(cleanName(a), id);
  return ids;
}

/** El identificador sale del nombre: dos equipos que abren la misma ficha hablan del mismo personaje */
function idFor(name: string, taken: Record<string, unknown>): string {
  let id = name;
  while (id in taken) id += '~';
  return id;
}

export function charactersOf(doc: ProjectDocument): CharacterInfo[] {
  const stored = readCharacters(doc);
  const ids = idsByName(stored);
  const list = new Map<string, CharacterInfo>();
  const get = (id: string, name: string): CharacterInfo => {
    let c = list.get(id);
    if (!c) {
      const data = stored[id] ?? { name };
      c = { id, name: cleanName(data.name), aliases: strings(data.aliases).map(cleanName), data, stored: id in stored, speaks: [], present: [], lines: 0 };
      list.set(id, c);
    }
    return c;
  };
  for (const part of partsOf(doc.content, doc.cards.placed)) {
    for (const row of classify(part.raw)) {
      if (row.cls !== 'CHARACTER') continue;
      const name = cleanName(characterName(part.raw.slice(row.start, row.end)));
      if (!name) continue;
      const c = get(ids.get(name) ?? idFor(name, stored), name);
      c.lines++;
      if (part.type === 'SCENE' && c.speaks[c.speaks.length - 1] !== part.key) c.speaks.push(part.key);
    }
  }
  for (const id of Object.keys(stored)) get(id, stored[id].name);
  for (const { id: scene } of doc.cards.placed)
    for (const id of strings(doc.cards.data[scene]?.cast)) {
      const c = list.get(id);
      if (c && !c.speaks.includes(scene)) c.present.push(scene);
    }
  return [...list.values()];
}

const find = (doc: ProjectDocument, id: string) => charactersOf(doc).find((c) => c.id === id);

/** Escribe en la ficha; la crea si aún no la tenía */
export function editCharacter(doc: ProjectDocument, id: string, patch: Partial<CharacterData>): ProjectDocument {
  const stored = readCharacters(doc);
  const now = stored[id] ?? { name: find(doc, id)?.name ?? '' };
  if (!now.name) return doc;
  const next = Object.fromEntries(
    Object.entries({ ...now, ...patch }).filter(([, v]) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length))
  );
  return putExtra(doc, 'characters', { ...stored, [id]: next });
}

/** Guarda la ficha de un personaje del guion, para poder apuntar a él desde otros sitios */
export const ensureCharacter = (doc: ProjectDocument, id: string): ProjectDocument => (id in readCharacters(doc) ? doc : editCharacter(doc, id, {}));

/** Uno nuevo, o el que ya se llame así */
export function createCharacter(doc: ProjectDocument, name: string): [ProjectDocument, string] {
  const clean = cleanName(name);
  if (!clean) return [doc, ''];
  const known = charactersOf(doc).find((c) => c.name === clean || c.aliases.includes(clean));
  if (known) return [ensureCharacter(doc, known.id), known.id];
  const stored = readCharacters(doc);
  const id = idFor(clean, stored);
  return [putExtra(doc, 'characters', { ...stored, [id]: { name: clean } }), id];
}

const onScenes = (doc: ProjectDocument, change: (data: SceneData) => SceneData): ProjectDocument => ({
  ...doc,
  cards: { ...doc.cards, data: Object.fromEntries(Object.entries(doc.cards.data).map(([id, data]) => [id, change(data)])) },
});

/** Cambia un personaje por otro (o lo quita) en los modelos y en las escenas */
function replaceRefs(doc: ProjectDocument, from: string, to: string | null): ProjectDocument {
  const swap = (list: unknown, prefix = 'c:') => {
    const old = strings(list);
    if (!old.includes(prefix + from)) return list;
    return [...new Set(old.flatMap((r) => (r !== prefix + from ? [r] : to === null ? [] : [prefix + to])))];
  };
  const swapRoles = (roles: unknown) => (isRecord(roles) ? Object.fromEntries(Object.entries(roles).map(([r, v]) => [r, Array.isArray(v) ? swap(v) : v])) : roles);
  const { models } = doc.extra;
  const next = onScenes(doc, (data) => {
    const out = { ...data };
    if (Array.isArray(data.cast)) {
      const cast = strings(swap(data.cast, ''));
      if (cast.length) out.cast = cast;
      else delete out.cast;
    }
    if (isRecord(data.roles)) out.roles = Object.fromEntries(Object.entries(data.roles).map(([m, r]) => [m, swapRoles(r)])) as SceneData['roles'];
    return out;
  });
  if (!isRecord(models)) return next;
  return putExtra(next, 'models', Object.fromEntries(Object.entries(models).map(([id, m]) => [id, isRecord(m) ? { ...m, roles: swapRoles(m.roles) } : m])));
}

export function removeCharacter(doc: ProjectDocument, id: string): ProjectDocument {
  const { [id]: _gone, ...rest } = readCharacters(doc);
  return putExtra(replaceRefs(doc, id, null), 'characters', rest);
}

/** «ANA MARÍA» era «ANA»: una sola ficha, con lo escrito en las dos */
export function joinCharacters(doc: ProjectDocument, from: string, into: string): ProjectDocument {
  const [a, b] = [find(doc, into), find(doc, from)];
  if (!a || !b || from === into) return doc;
  const patch: Partial<CharacterData> = { aliases: [...new Set([...a.aliases, b.name, ...b.aliases])].filter((n) => n !== a.name) };
  // Lo que ya estaba escrito en las dos no se elige: lo segundo pasa a las notas
  const extra: string[] = b.data.notes ? [b.data.notes] : [];
  for (const [key, value] of Object.entries(b.data)) {
    if (key === 'name' || key === 'aliases' || key === 'notes') continue;
    if (a.data[key] === undefined) patch[key] = value;
    else if (typeof value === 'string' && value !== a.data[key]) extra.push(value);
  }
  if (extra.length) patch.notes = [a.data.notes, `— ${b.name} —`, ...extra].filter(Boolean).join('\n');
  const { [from]: _gone, ...rest } = readCharacters(ensureCharacter(doc, into));
  return editCharacter(replaceRefs(putExtra(doc, 'characters', rest), from, into), into, patch);
}

/** Vuelve a tratar esa forma del nombre como otro personaje */
export function separateAlias(doc: ProjectDocument, id: string, alias: string): ProjectDocument {
  const c = readCharacters(doc)[id];
  return c ? editCharacter(doc, id, { aliases: strings(c.aliases).filter((a) => cleanName(a) !== cleanName(alias)) }) : doc;
}

/** Apunta que está en la escena aunque no hable */
export function setPresent(doc: ProjectDocument, scene: string, id: string, on: boolean): ProjectDocument {
  const base = on ? ensureCharacter(doc, id) : doc;
  const { cast, ...data } = base.cards.data[scene] ?? {};
  const next = strings(cast).filter((x) => x !== id);
  if (on) next.push(id);
  return { ...base, cards: { ...base.cards, data: { ...base.cards.data, [scene]: next.length ? { ...data, cast: next } : data } }, modified: true };
}

// ── Cambiar el nombre ──

export interface NameHit {
  start: number;
  end: number;
  /** El texto de alrededor, para reconocerlo */
  before: string;
  after: string;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
const wordRe = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(name)}(?![\\p{L}\\p{N}])`, 'giu');

/** Unas palabras a cada lado, enteras */
function around(line: string, from: number, to: number): { before: string; after: string } {
  const cut = from > 44 ? line.indexOf(' ', from - 44) : -1;
  const end = line.length > to + 44 ? line.lastIndexOf(' ', to + 44) : -1;
  return {
    before: cut >= 0 && cut < from ? `…${line.slice(cut + 1, from)}` : line.slice(0, from).trimStart(),
    after: end > to ? `${line.slice(to, end)}…` : line.slice(to).trimEnd(),
  };
}

/** Dónde se nombra fuera de sus diálogos: hay que confirmarlo, puede ser otra cosa */
export function nameHits(doc: ProjectDocument, id: string): NameHit[] {
  const all = charactersOf(doc);
  const me = all.find((c) => c.id === id);
  if (!me) return [];
  // «ANA MARÍA» es otra persona: su «ANA» no cuenta
  const longer = all
    .flatMap((c) => (c.id === id ? c.aliases : [c.name, ...c.aliases]))
    .filter((n) => n.length > me.name.length && wordRe(me.name).test(n))
    .map(wordRe);
  const text = doc.content;
  const hits: NameHit[] = [];
  for (const row of classify(text)) {
    if (row.cls === 'CHARACTER' || row.cls === 'BLANK') continue;
    const line = text.slice(row.start, row.end);
    const covered = longer.flatMap((re) => [...line.matchAll(re)].map((m) => [m.index, m.index + m[0].length]));
    for (const m of line.matchAll(wordRe(me.name))) {
      const [from, to] = [m.index, m.index + m[0].length];
      if (covered.some(([x, y]) => from >= x && to <= y)) continue;
      hits.push({ start: row.start + from, end: row.start + to, ...around(line, from, to) });
    }
  }
  return hits;
}

/** Otro personaje que ya se llama así */
export const nameTaken = (doc: ProjectDocument, id: string, name: string): CharacterInfo | undefined =>
  charactersOf(doc).find((c) => c.id !== id && (c.name === cleanName(name) || c.aliases.includes(cleanName(name))));

/** Cambia el nombre en la ficha, en sus diálogos y en las menciones confirmadas: un solo paso de deshacer */
export function applyRename(doc: ProjectDocument, id: string, name: string, hits: { start: number; end: number }[]): ProjectDocument {
  const next = cleanName(name);
  const me = find(doc, id);
  if (!me || !next || next === me.name || nameTaken(doc, id, next)) return doc;
  const text = doc.content;
  const title = next.toLocaleLowerCase('es').replace(/(^|[\s.'’-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toLocaleUpperCase('es'));
  const cased = (was: string) => (was === was.toLocaleUpperCase('es') ? next : was === was.toLocaleLowerCase('es') ? next.toLocaleLowerCase('es') : title);
  const edits = hits.map((h) => ({ start: h.start, end: h.end, text: cased(text.slice(h.start, h.end)) }));
  for (const row of classify(text)) {
    if (row.cls !== 'CHARACTER') continue;
    const line = text.slice(row.start, row.end);
    const said = characterName(line);
    if (cleanName(said) !== me.name) continue;
    const start = row.start + line.indexOf(said);
    edits.push({ start, end: start + said.length, text: next });
  }
  // Si estaba entre las otras formas de su nombre, deja de estarlo
  const base = editCharacter(doc, id, { name: next, aliases: me.aliases.filter((a) => a !== next) });
  return replaceMany(base, edits, { [id]: me.name });
}

// ── En el guion ──

/** La escena de esa posición del guion */
export const sceneAt = (doc: ProjectDocument, pos: number): string | undefined =>
  doc.cards.placed.reduce<string | undefined>((found, c) => (c.offset <= pos ? c.id : found), undefined);

/** El personaje que está escrito ahí; con `speaking`, también quien dice ese diálogo */
export function personAt(doc: ProjectDocument, pos: number, speaking = false): string | null {
  const all = charactersOf(doc);
  const byName = (name: string) => all.find((c) => c.name === cleanName(name) || c.aliases.includes(cleanName(name)))?.id ?? null;
  const rows = classify(doc.content);
  let at = rows.findIndex((r) => pos >= r.start && pos <= r.end);
  if (at < 0) return null;
  const lineOf = (i: number) => doc.content.slice(rows[i].start, rows[i].end);
  if (rows[at].cls === 'CHARACTER') return byName(characterName(lineOf(at)));
  const names = all.flatMap((c) => [c.name, ...c.aliases].map((name) => ({ id: c.id, name }))).sort((a, b) => b.name.length - a.name.length);
  for (const { id, name } of names)
    for (const m of lineOf(at).matchAll(wordRe(name))) if (pos >= rows[at].start + m.index && pos <= rows[at].start + m.index + m[0].length) return id;
  if (!speaking) return null;
  while (at >= 0 && (rows[at].cls === 'DIALOGUE' || rows[at].cls === 'PARENTHETICAL')) at--;
  return at >= 0 && rows[at].cls === 'CHARACTER' ? byName(characterName(lineOf(at))) : null;
}

/** Devuelve las fichas, los modelos y las presencias que había en `before`, sin tocar lo demás */
export function restorePeople(doc: ProjectDocument, before: ProjectDocument): ProjectDocument {
  const data = { ...doc.cards.data };
  for (const id of new Set([...Object.keys(data), ...Object.keys(before.cards.data)])) {
    const { cast: _cast, roles: _roles, ...rest } = data[id] ?? {};
    const was = before.cards.data[id];
    data[id] = { ...rest, ...(was?.cast ? { cast: was.cast } : {}), ...(was?.roles ? { roles: was.roles } : {}) };
  }
  let next: ProjectDocument = { ...doc, cards: { ...doc.cards, data } };
  for (const key of ['characters', 'models']) next = putExtra(next, key, isRecord(before.extra[key]) ? before.extra[key] : {});
  return next;
}
