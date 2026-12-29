// Junta dos versiones del mismo proyecto comparándolas con la última que compartieron.
// Trabaja escena por escena, reconociéndolas por su ficha. Lo que ha cambiado en un solo
// lado se junta solo; lo que ha cambiado en los dos queda como una decisión pendiente,
// con las dos versiones dentro del proyecto. Nada se elige por la fecha.
import { readPending } from './pending';
import { adjustHighlightRangesForEdit, classify, extractOutline, mergeRanges } from './parser';
import { hashOf } from './hash';
import { matches } from './textDiff';
import { cardsForSaving, followEdit, hasData, newId, readCards } from './sceneCards';
import type {
  Decision,
  DecisionVersion,
  GuionProjectFile,
  HighlightRange,
  PlacedCard,
  SceneCards,
  SceneData,
  StorySections,
  UnplacedCard,
} from '../types/guion';

/** De quién es una versión y de cuándo */
export interface Side {
  from: string;
  at: number;
}

export interface MergeResult {
  project: GuionProjectFile;
  /** Decisiones nuevas de esta mezcla (las anteriores siguen en `project.pending`) */
  decisions: Decision[];
  /** Cuántas escenas y datos aporta cada lado */
  fromA: number;
  fromB: number;
}

type Kind = 'START' | 'ACT' | 'SEQ' | 'SCENE';

/** Un trozo del guion: lo que va antes del primer encabezado, un acto, una secuencia o una escena */
export interface Part {
  key: string;
  type: Kind;
  label: string;
  start: number;
  /** Tal cual está en el guion, con las líneas en blanco que lo separan del siguiente */
  raw: string;
}

export const sameText = (a: string, b: string) => a === b || flat(a) === flat(b);
const flat = (s: string) => s.replace(/\s+/g, ' ').trim();
const json = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) =>
    x && typeof x === 'object' && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1)))
      : x
  ) ?? '';
const same = (a: unknown, b: unknown) =>
  typeof a === 'string' && typeof b === 'string' ? sameText(a, b) : json(a) === json(b);

/** Divide el guion. Las escenas se llaman como su ficha; los actos y secuencias, por su texto */
export function partsOf(content: string, placed: PlacedCard[]): Part[] {
  const outline = extractOutline(content, classify(content));
  const ids = new Map(placed.map((c) => [c.offset, c.id]));
  const seen = new Map<string, number>();
  const parts: Part[] = [];
  if ((outline[0]?.offset ?? content.length) > 0)
    parts.push({ key: 'START', type: 'START', label: '', start: 0, raw: content.slice(0, outline[0]?.offset) });
  outline.forEach((item, i) => {
    const raw = content.slice(item.offset, outline[i + 1]?.offset ?? content.length);
    let key = item.type === 'SCENE' ? ids.get(item.offset) : undefined;
    if (!key) {
      const name = `${item.type}:${flat(item.text).toLowerCase()}`;
      const n = seen.get(name) ?? 0;
      seen.set(name, n + 1);
      key = `${name}#${n}`;
    }
    parts.push({ key, type: item.type, label: item.text, start: item.offset, raw });
  });
  return parts;
}

interface Model {
  project: GuionProjectFile;
  cards: SceneCards;
  parts: Part[];
}

function modelOf(project: GuionProjectFile, lender?: Model): Model {
  // Guardado por la 3.3, sin fichas: se le ponen las del otro, cada una con su escena
  const cards =
    !project.cards && lender
      ? followEdit(lender.cards, lender.project.content, project.content, lender.project.highlights.ranges, 'replace')
      : readCards(project.cards, project.content);
  return { project, cards, parts: partsOf(project.content, cards.placed) };
}

/** Da a cada trozo de `side` el nombre que tiene en `ref`, si es el mismo */
function rename(ref: Model, side: Model): Model {
  const taken = new Set(side.parts.map((p) => p.key));
  const free = (list: Part[], other: Set<string>, type: Kind) => list.filter((p) => p.type === type && !other.has(p.key));
  const refKeys = new Set(ref.parts.map((p) => p.key));
  const to = new Map<string, string>();
  const scenes = side.parts.filter((p) => p.type === 'SCENE');
  // Si no comparten ninguna ficha, cada equipo se las inventó: vale con el encabezado
  const strangers = !scenes.some((p) => refKeys.has(p.key));
  for (const type of ['SCENE', 'SEQ', 'ACT'] as const) {
    let mine = free(side.parts, refKeys, type);
    let theirs = free(ref.parts, taken, type);
    const pair = (fits: (a: Part, b: Part) => boolean) => {
      for (const p of mine) {
        const match = theirs.find((q) => fits(p, q));
        if (!match) continue;
        to.set(p.key, match.key);
        theirs = theirs.filter((q) => q !== match);
      }
      mine = mine.filter((p) => !to.has(p.key));
    };
    pair((p, q) => sameText(p.raw, q.raw));
    if (type !== 'SCENE' || strangers) pair((p, q) => sameText(p.label, q.label));
    if (type !== 'SCENE' && mine.length === theirs.length) mine.forEach((p, i) => to.set(p.key, theirs[i].key));
  }
  if (!to.size) return side;
  const name = (id: string) => to.get(id) ?? id;
  return {
    ...side,
    parts: side.parts.map((p) => ({ ...p, key: name(p.key) })),
    cards: {
      ...side.cards,
      placed: side.cards.placed.map((c) => ({ ...c, id: name(c.id) })),
      unplaced: side.cards.unplaced.filter((u) => ![...to.values()].includes(u.id)),
      data: Object.fromEntries(Object.entries(side.cards.data).map(([id, d]) => [name(id), d])),
    },
  };
}

// ── Orden ──

/** Los que no se han movido: la serie más larga que sigue en el mismo orden */
export function settled(before: string[], after: string[]): Set<string> {
  const at = new Map(before.map((k, i) => [k, i]));
  const seq = after.map((k) => at.get(k)!);
  const best = seq.map(() => 1);
  const prev = seq.map(() => -1);
  let last = seq.length ? 0 : -1;
  for (let i = 0; i < seq.length; i++) {
    for (let j = 0; j < i; j++) if (seq[j] < seq[i] && best[j] + 1 > best[i]) [best[i], prev[i]] = [best[j] + 1, j];
    if (best[i] > best[last]) last = i;
  }
  const out = new Set<string>();
  for (let i = last; i >= 0; i = prev[i]) out.add(after[i]);
  return out;
}

/** Pone en `list` lo que falta de `other`, detrás de lo que lleva delante allí; `moved` se recoloca */
function weave(list: string[], other: string[], moved = new Set<string>()): string[] {
  const out = [...list];
  const theirs = new Set(other);
  other.forEach((key, i) => {
    const at = out.indexOf(key);
    if (at >= 0 && !moved.has(key)) return;
    if (at >= 0) out.splice(at, 1);
    let to = 0;
    for (let j = i - 1; j >= 0; j--) {
      const before = out.indexOf(other[j]);
      if (before < 0) continue;
      to = before + 1;
      break;
    }
    // Lo que solo está en la lista de partida va primero, para no partir lo de cada uno
    while (to < out.length && !theirs.has(out[to])) to++;
    out.splice(to, 0, key);
  });
  return out;
}

function mergeOrder(base: string[] | null, a: string[], b: string[]): { order: string[]; other: string[] | null } {
  const inA = new Set(a);
  const inB = new Set(b);
  const inBase = base && new Set(base);
  const common = (list: string[]) => list.filter((k) => inA.has(k) && inB.has(k) && (!inBase || inBase.has(k)));
  const [ca, cb] = [common(a), common(b)];
  const asA = weave(a, b);
  const ask = { order: asA, other: weave(b, a) };
  if (ca.join('\n') === cb.join('\n')) return { order: asA, other: null };
  if (!base) return ask;
  const cBase = common(base);
  const stillB = settled(cBase, cb);
  const stillA = settled(cBase, ca);
  const order = weave(a, b, new Set(cb.filter((k) => !stillB.has(k))));
  const pos = (list: string[]) => new Map(list.map((k, i) => [k, i]));
  const [pa, pb, p1] = [ca, cb, order].map(pos);
  for (let i = 0; i < cBase.length; i++) {
    for (let j = i + 1; j < cBase.length; j++) {
      const [x, y] = [cBase[i], cBase[j]];
      const flip = (p: Map<string, number>) => p.get(x)! > p.get(y)!;
      // Un cambio de orden que se perdería
      if ((flip(pa) || flip(pb)) && !flip(p1)) return ask;
      // La misma escena, llevada por cada uno a un sitio distinto
      for (const [k, u] of [[x, y], [y, x]])
        if (!stillA.has(k) && !stillB.has(k) && stillA.has(u) && stillB.has(u) && flip(pa) !== flip(pb)) return ask;
    }
  }
  return { order, other: null };
}

// ── Textos largos: por líneas ──

/** Junta dos textos por líneas. Si los dos cambian lo mismo, devuelve las dos opciones */
export function mergeLines(base: string, a: string, b: string): { a: string; b: string; conflict: boolean } {
  const [o, x, y] = [base, a, b].map((s) => s.split('\n'));
  const [mx, my] = [matches(o, x), matches(o, y)];
  const outA: string[] = [];
  const outB: string[] = [];
  let conflict = false;
  let [i, j, k] = [0, 0, 0];
  const chunk = (i2: number, j2: number, k2: number) => {
    const [co, cx, cy] = [o.slice(i, i2), x.slice(j, j2), y.slice(k, k2)];
    const eq = (p: string[], q: string[]) => p.join('\n') === q.join('\n');
    if (eq(cx, cy) || eq(cy, co)) {
      outA.push(...cx);
      outB.push(...cx);
    } else if (eq(cx, co)) {
      outA.push(...cy);
      outB.push(...cy);
    } else {
      conflict = true;
      outA.push(...cx);
      outB.push(...cy);
    }
  };
  for (let n = 0; n < o.length; n++) {
    const [p, q] = [mx.get(n), my.get(n)];
    // Las líneas en blanco no sirven de referencia: hay muchas iguales
    if (p === undefined || q === undefined || !o[n].trim()) continue;
    chunk(n, p, q);
    outA.push(o[n]);
    outB.push(o[n]);
    [i, j, k] = [n + 1, p + 1, q + 1];
  }
  chunk(o.length, x.length, y.length);
  return { a: outA.join('\n'), b: outB.join('\n'), conflict };
}

// ── La mezcla ──

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const blank = (v: unknown) => v === undefined || v === null || v === '';
const KNOWN = ['version', 'application', 'title', 'metadata', 'content', 'story_sections', 'highlights', 'recovery', 'project_id', 'cards', 'pending', 'last_merge', 'undone_merge', 'same_as', 'characters', 'models', 'comments', 'reviews'];
const without = (p: GuionProjectFile): Record<string, unknown> => {
  const { last_merge: _l, undone_merge: _u, recovery: _r, ...rest } = p;
  return { ...rest, pending: rest.pending?.length ? rest.pending : undefined };
};
/** ¿Dicen lo mismo los dos proyectos? */
export const sameProject = (a: GuionProjectFile, b: GuionProjectFile) => json(without(a)) === json(without(b));

/** Huella de lo que dice un proyecto, esté guardado como esté */
export const projectHash = (p: GuionProjectFile): string => hashOf(json(without(p)));

/** ¿Llevan el mismo identificador, o uno sabe que el otro es suyo? */
export const sameId = (a: GuionProjectFile, b: GuionProjectFile): boolean =>
  Boolean(a.project_id && b.project_id) &&
  (a.project_id === b.project_id || (a.same_as ?? []).includes(b.project_id!) || (b.same_as ?? []).includes(a.project_id!));

/** Sin identificador que lo diga: ¿son dos copias del mismo trabajo? Al menos la mitad de las escenas son iguales */
export function sameWork(a: GuionProjectFile, b: GuionProjectFile): boolean {
  const scenes = (p: GuionProjectFile) =>
    partsOf(p.content, []).filter((x) => x.type === 'SCENE' && x.raw.trim().includes('\n')).map((x) => flat(x.raw));
  const [x, y] = [scenes(a), scenes(b)];
  if (x.length && y.length) {
    const has = new Set(y);
    return x.filter((t) => has.has(t)).length >= Math.min(x.length, y.length) / 2;
  }
  if (a.content.trim() && b.content.trim()) return sameText(a.content, b.content);
  const texts = (p: GuionProjectFile) => Object.entries(p.story_sections).filter(([, t]) => t.trim());
  const mine = new Map(texts(a));
  const shared = texts(b).filter(([k]) => mine.has(k));
  // Si uno de los dos está en blanco no hay nada que confundir
  const empty = (p: GuionProjectFile) => !p.content.trim() && !texts(p).length;
  return empty(a) || empty(b) || shared.some(([k, t]) => sameText(t, mine.get(k)!));
}

export function mergeProjects(
  base: GuionProjectFile | null,
  a: GuionProjectFile,
  b: GuionProjectFile,
  sides: { a: Side; b: Side }
): MergeResult {
  const only = (project: GuionProjectFile, fromA = 0, fromB = 0): MergeResult => ({ project, decisions: [], fromA, fromB });
  if (sameProject(a, b)) return only(a);
  // Alguien deshizo la mezcla anterior: lo que le falta no lo ha borrado, así que se pregunta
  const undone = [a, b].some((p) => p.undone_merge && p.undone_merge !== base?.undone_merge);
  if (base && !undone) {
    // Los identificadores de las fichas que falten salen siempre de la base
    if (sameProject(base, a) && b.cards) return only(b, 0, 1);
    if (sameProject(base, b) && a.cards) return only(a, 1, 0);
  }

  const O = base && modelOf(base);
  /** La base dice quién ha cambiado cada cosa */
  const known = Boolean(O) && !undone;
  let A = modelOf(a, O ?? (b.cards ? modelOf(b) : undefined));
  if (O) A = rename(O, A);
  let B = modelOf(b, O ?? A);
  if (O) B = rename(O, B);
  B = rename(A, B);

  // Preguntas que ya estaban. Quien guarda con la 3.3 no las ve: no las ha respondido
  const pendingOf = (p: GuionProjectFile | null) => new Map(readPending(p?.pending).map((d) => [d.id, d]));
  const qo = pendingOf(base);
  const answers = (p: GuionProjectFile) => (p.project_id || p.cards ? pendingOf(p) : qo);
  const [qa, qb] = [answers(a), answers(b)];
  // Respondidas en los dos: si no han elegido lo mismo, se vuelve a preguntar
  const twice = new Set([...qo.values()].filter((d) => !qa.has(d.id) && !qb.has(d.id)).map((d) => `${d.kind}:${d.key}`));

  const decisions: Decision[] = [];
  const taken = { a: 0, b: 0 };
  const ask = (kind: Decision['kind'], key: string, label: string, va: Partial<DecisionVersion>, vb: Partial<DecisionVersion>) => {
    const [x, y]: DecisionVersion[] = [{ ...sides.a, text: '', ...va }, { ...sides.b, text: '', ...vb }];
    decisions.push({ id: hashOf(json([kind, key, x.text, y.text, x.value, y.value, x.order, y.order])), kind, key, label, a: x, b: y });
  };

  // Escenas
  const byKey = (m: Model | null) => new Map(m?.parts.map((p) => [p.key, p]));
  const [po, pa, pb] = [byKey(O), byKey(A), byKey(B)];
  const rangesIn = (m: Model, p: Part): HighlightRange[] =>
    m.project.highlights.ranges
      .filter((r) => r.end > p.start && r.start < p.start + p.raw.length)
      .map((r) => ({ category: r.category, start: Math.max(0, r.start - p.start), end: Math.min(r.end - p.start, p.raw.length) }));
  const versionOf = (m: Model, p: Part): Partial<DecisionVersion> => {
    const text = p.raw.trimEnd();
    const ranges = rangesIn(m, p).map((r) => ({ ...r, end: Math.min(r.end, text.length) })).filter((r) => r.end > r.start);
    return { text, ...(ranges.length ? { ranges } : {}) };
  };
  const loose = (m: Model | null) => new Map(m?.cards.unplaced.map((u) => [u.id, u]));
  const [uo, ua, ub] = [loose(O), loose(A), loose(B)];
  const dataOf = (m: Model | null, id: string) => m?.cards.data[id] ?? {};
  const noted = (m: Model, id: string) => hasData(m.cards.data[id]) && !same(dataOf(m, id), dataOf(O, id));
  const chosen = new Map<string, { part: Part; model: Model }>();
  const markers = new Map<string, HighlightRange[]>();
  for (const key of new Set([...pa.keys(), ...pb.keys()])) {
    const again = undone || twice.has(`scene:${key}`);
    const [o, x, y] = [again && pa.has(key) && pb.has(key) ? undefined : po.get(key), pa.get(key), pb.get(key)];
    if (x && y) {
      let useB = false;
      let asked = false;
      if (sameText(x.raw, y.raw)) useB = Boolean(o && x.raw === o.raw);
      else if (o && sameText(x.raw, o.raw)) useB = true;
      else if (!o || !sameText(y.raw, o.raw)) {
        asked = true;
        ask('scene', key, x.label || y.label, versionOf(A, x), versionOf(B, y));
      }
      const [part, model] = useB ? [y, B] : [x, A];
      chosen.set(key, { part, model });
      if (!asked && !sameText(part.raw, y.raw)) taken.a++;
      if (!asked && !sameText(part.raw, x.raw)) taken.b++;
      // Los resaltados se juntan aunque el texto venga de un solo lado
      const [ha, hb] = [rangesIn(A, x), rangesIn(B, y)];
      const [ta, tb] = [adjustHighlightRangesForEdit(ha, x.raw, part.raw), adjustHighlightRangesForEdit(hb, y.raw, part.raw)];
      const before = O && o ? rangesIn(O, o) : null;
      const untouched = (now: HighlightRange[], raw: string) =>
        before && o && json(mergeRanges(now)) === json(mergeRanges(adjustHighlightRangesForEdit(before, o.raw, raw)));
      markers.set(key, untouched(hb, y.raw) ? ta : untouched(ha, x.raw) ? tb : mergeRanges([...ta, ...tb]));
      continue;
    }
    // Está solo en un lado: es nueva, o el otro la ha borrado
    const [part, model] = x ? [x, A] : [y!, B];
    if (o) {
      // Sin su tarjeta en «Sin colocar», quitarla se llevaría también las notas recién escritas
      const notes = !(x ? ub : ua).has(key) && noted(model, key);
      if (!again && !notes && sameText(part.raw, o.raw)) {
        taken[x ? 'b' : 'a']++;
        continue;
      }
      const v = { ...(x ? sides.a : sides.b), ...versionOf(model, part) };
      ask('scene', key, part.label, v, { ...(x ? sides.b : sides.a), text: '', gone: true });
    } else taken[x ? 'a' : 'b']++;
    chosen.set(key, { part, model });
    markers.set(key, rangesIn(model, part));
  }

  const keysOf = (m: Model | null) => (m ? m.parts.map((p) => p.key).filter((k) => k !== 'START' && chosen.has(k)) : []);
  const { order, other } = mergeOrder(O && known && !twice.has('order:order') ? keysOf(O) : null, keysOf(A), keysOf(B));
  const keys = chosen.has('START') ? ['START', ...order] : order;
  if (O && !other && keysOf(O).join('\n') !== order.join('\n')) {
    const moved = (list: string[]) => list.filter((k) => po.has(k)).join('\n') !== keysOf(O).join('\n');
    if (moved(keysOf(A))) taken.a++;
    if (moved(keysOf(B))) taken.b++;
  }

  let content = '';
  const ranges: HighlightRange[] = [];
  const placed: PlacedCard[] = [];
  keys.forEach((key, i) => {
    const { part, model } = chosen.get(key)!;
    let { raw } = part;
    const wasLast = model.parts[model.parts.length - 1] === part;
    if (i < keys.length - 1 && raw && wasLast && !/\n\s*\n$/.test(raw)) raw = `${raw.trimEnd()}\n\n`;
    const at = content.length;
    for (const r of markers.get(key) ?? []) ranges.push({ category: r.category, start: r.start + at, end: Math.min(r.end, raw.length) + at });
    if (part.type === 'SCENE') placed.push({ id: key, offset: at });
    // Fichas que esperan dentro de este trozo (escena unida a la anterior, encabezado a medias)
    for (const m of [A, B]) {
      const p = m === A ? pa.get(key) : pb.get(key);
      if (!p) continue;
      for (const c of m.cards.placed) {
        const inside = c.offset > p.start && c.offset < p.start + p.raw.length;
        if (!inside || chosen.has(c.id) || placed.some((q) => q.id === c.id)) continue;
        if (!hasData(m.cards.data[c.id])) continue;
        const rel = Math.min(c.offset - p.start, Math.max(0, raw.trimEnd().length - 1));
        placed.push({ id: c.id, offset: at + Math.max(1, raw.lastIndexOf('\n', rel - 1) + 1) });
      }
    }
    content += raw;
  });

  // Los actos y secuencias pueden llamarse ahora de otra forma: las decisiones usan el nombre nuevo
  const final = partsOf(content, placed);
  const fresh = new Map(final.length === keys.length ? keys.map((k, i) => [k, final[i].key]) : []);
  const now = (k: string) => fresh.get(k) ?? k;
  if (other) {
    const list = (ks: string[]) => ks.map((k) => ({ key: now(k), label: chosen.get(k)!.part.label }));
    const names = (ks: string[]) => ks.map((k) => chosen.get(k)!.part.label).join('\n');
    ask('order', 'order', '', { text: names(order), order: list(order) }, { text: names(other), order: list(other) });
  }
  for (const d of decisions) if (d.kind === 'scene') d.key = now(d.key);

  // Valores sueltos: el que cambia gana; si cambian los dos, se pregunta
  const value = (path: string[], label: string, o: unknown, x: unknown, y: unknown): unknown => {
    if (same(x, y)) return x;
    const again = twice.has(`field:${JSON.stringify(path)}`);
    if (!again && (known ? same(x, o) : blank(x))) return taken.b++, y;
    if (!again && (known ? same(y, o) : blank(y))) return taken.a++, x;
    const show = (v: unknown) => (blank(v) ? '' : typeof v === 'string' ? v : JSON.stringify(v));
    ask('field', JSON.stringify(path), label, { text: show(x), value: x }, { text: show(y), value: y });
    return x;
  };
  const record = (path: string[], label: string, o: unknown, x: unknown, y: unknown): Record<string, unknown> => {
    const [ro, rx, ry] = [o, x, y].map((v) => (isRecord(v) ? v : {}));
    const out: Record<string, unknown> = {};
    for (const k of new Set([...Object.keys(rx), ...Object.keys(ry)])) {
      const v = value([...path, k], label, ro[k], rx[k], ry[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  };

  // Listas de personajes y papeles: se suma lo que añade cada uno y se quita lo que quita
  const union = (o: unknown, x: unknown[], y: unknown[]): unknown[] => {
    if (same(x, y)) return x;
    const has = (list: unknown, v: unknown) => Array.isArray(list) && list.some((w) => json(w) === json(v));
    if (!same(x, o)) taken.a++;
    if (!same(y, o)) taken.b++;
    return [...x.filter((v) => has(y, v) || !has(o, v)), ...y.filter((v) => !has(x, v) && !has(o, v))];
  };
  /** Fichas dentro de fichas: campo a campo hasta el final */
  const deep = (path: string[], label: string, o: unknown, x: unknown, y: unknown): unknown => {
    if (isRecord(x) && isRecord(y)) {
      const out: Record<string, unknown> = {};
      for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
        const v = deep([...path, k], label, isRecord(o) ? o[k] : undefined, x[k], y[k]);
        if (v !== undefined) out[k] = v;
      }
      return out;
    }
    if (Array.isArray(x) && Array.isArray(y)) return union(known ? o : undefined, x, y);
    // Borrado en un lado: se va, salvo que el otro lo haya cambiado
    const [left, gone] = x === undefined ? [y, 'a'] : [x, 'b'];
    if ((x === undefined || y === undefined) && (isRecord(left) || Array.isArray(left))) {
      if (known && o !== undefined && same(left, o)) return void taken[gone as 'a' | 'b']++;
      taken[gone === 'a' ? 'b' : 'a']++;
      return left;
    }
    return value(path, label, o, x, y);
  };
  const people = (key: 'characters' | 'models' | 'comments' | 'reviews') => {
    const [o, x, y] = [base, a, b].map((p) => (isRecord(p?.[key]) ? (p[key] as Record<string, unknown>) : {}));
    const out: Record<string, unknown> = {};
    for (const id of new Set([...Object.keys(x), ...Object.keys(y)])) {
      const named = [x[id], y[id]].find(isRecord);
      const v = deep([key, id], typeof named?.name === 'string' ? named.name : '', o[id], x[id], y[id]);
      if (v !== undefined) out[id] = v;
    }
    return Object.keys(out).length ? { [key]: out } : {};
  };
  const persons = { ...people('characters'), ...people('models'), ...people('comments'), ...people('reviews') };

  const data: SceneCards['data'] = {};
  for (const id of new Set([...Object.keys(A.cards.data), ...Object.keys(B.cards.data)])) {
    const label = chosen.get(id)?.part.label ?? [...A.cards.unplaced, ...B.cards.unplaced].find((u) => u.id === id)?.heading ?? '';
    // Quien ya no tiene la escena no ha quitado sus notas una a una
    const absent = (m: Model) => !m.cards.placed.some((c) => c.id === id) && !m.cards.unplaced.some((u) => u.id === id);
    const [x, y] = [dataOf(A, id), dataOf(B, id)];
    const d = (absent(A) ? y : absent(B) ? x : deep(['cards', id], label, dataOf(O, id), x, y)) as SceneData;
    if (Object.keys(d).length) data[id] = d;
  }

  // «Sin colocar»: lo de los dos, salvo lo que uno ha quitado y el otro no ha tocado
  const unplaced: UnplacedCard[] = [];
  const inScript = new Set(placed.map((c) => c.id));
  /** La misma tarjeta con otro texto: se quedan las dos */
  const twin = (u: UnplacedCard, from: string) => {
    const id = `${u.id.slice(0, 20)}-${hashOf(json(u)).slice(0, 8)}`;
    if (!ua.has(id) && !ub.has(id)) unplaced.push({ ...u, id, from });
  };
  for (const id of new Set([...ua.keys(), ...ub.keys()])) {
    if (inScript.has(id)) {
      // Uno la retiró después de escribir en ella y el otro la tiene en el guion
      const was = [po.get(id)?.raw, uo.get(id)?.text, chosen.get(id)?.part.raw];
      for (const [u, from] of [[ua.get(id), sides.a.from], [ub.get(id), sides.b.from]] as const)
        if (u?.text.trim() && !was.some((t) => t !== undefined && sameText(t, u.text))) twin(u, from);
      continue;
    }
    const [o, x, y] = [uo.get(id), ua.get(id), ub.get(id)];
    if (x && y) {
      const useB = same(x, o) || same(x, y);
      unplaced.push(useB ? y : x);
      if (!same(x, y) && !same(x, o) && !same(y, o)) twin(y, sides.b.from);
    } else if (!known || !o || !same(x ?? y, o) || noted(x ? A : B, id)) unplaced.push((x ?? y)!);
  }

  // Historia: por líneas, para juntar párrafos distintos de un mismo texto
  const story = {} as Record<string, string>;
  const sections = (p: GuionProjectFile | null) => (p?.story_sections ?? {}) as unknown as Record<string, string>;
  for (const key of new Set([...Object.keys(sections(a)), ...Object.keys(sections(b))])) {
    const [o, x, y] = [sections(base)[key] ?? '', sections(a)[key] ?? '', sections(b)[key] ?? ''];
    const told = known && !twice.has(`story:${key}`);
    if (sameText(x, y) || (told ? sameText(y, o) : !y.trim())) {
      story[key] = x;
      if (!sameText(x, y)) taken.a++;
    } else if (told ? sameText(x, o) : !x.trim()) {
      story[key] = y;
      taken.b++;
    } else {
      const m = told ? mergeLines(o, x, y) : { a: x, b: y, conflict: true };
      story[key] = m.a;
      if (m.conflict && !sameText(m.a, m.b)) ask('story', key, key, { text: m.a }, { text: m.b });
      else taken.a++, taken.b++;
    }
  }

  const rest = (p: GuionProjectFile | null) => (p ? Object.fromEntries(Object.entries(p).filter(([k]) => !KNOWN.includes(k))) : {});
  const cardsRest = (m: Model | null) => {
    if (!m) return {};
    const { placed: _p, unplaced: _u, data: _d, trials: _t, ...more } = m.cards;
    return more;
  };
  const title = value(['title'], '', base?.title, a.title, b.title) as string;
  const metadata = record(['metadata'], '', base?.metadata, a.metadata, b.metadata) as unknown as GuionProjectFile['metadata'];
  const categories = record(['categories'], '', base?.highlights.categories, a.highlights.categories, b.highlights.categories);
  // Una categoría borrada en un lado vuelve si el otro la ha usado
  for (const { category } of ranges)
    if (!(category in categories)) categories[category] = a.highlights.categories[category] ?? b.highlights.categories[category] ?? '#FFF59D';
  const extra = record(['extra'], '', rest(base), rest(a), rest(b));
  const more = record(['cards-extra'], '', cardsRest(O), cardsRest(A), cardsRest(B));
  // Pruebas de orden: cada una por su lado; la cambiada en los dos se queda dos veces
  const trialsOf = (m: Model | null) => (isRecord(m?.cards.trials) ? m.cards.trials : {}) as Record<string, unknown>;
  const [to, ta, tb] = [trialsOf(O), trialsOf(A), trialsOf(B)];
  const trials: Record<string, unknown> = {};
  for (const id of new Set([...Object.keys(ta), ...Object.keys(tb)])) {
    const [o, x, y] = [to[id], ta[id], tb[id]];
    if (x && y) {
      trials[id] = same(x, o) ? y : x;
      if (!same(x, y) && !same(x, o) && !same(y, o)) trials[`${id.slice(0, 20)}-${hashOf(json(y)).slice(0, 8)}`] = y;
    } else if (!known || !o || !same(x ?? y, o)) trials[id] = x ?? y;
  }

  // Las que nadie ha resuelto siguen
  const kept = [...new Map([...qa, ...qb]).values()].filter((d) => !qo.has(d.id) || (qa.has(d.id) && qb.has(d.id)));
  const pending = [...kept, ...decisions.filter((d) => !kept.some((k) => k.id === d.id))];

  // Dos identificadores para el mismo proyecto: queda uno y recuerda el otro
  const knows = (p: GuionProjectFile, other: GuionProjectFile) => Boolean(p.project_id && other.project_id && p.same_as?.includes(other.project_id));
  const id = (knows(b, a) ? b.project_id : knows(a, b) ? a.project_id : (base?.project_id ?? a.project_id ?? b.project_id)) ?? newId();
  const aliases = [...new Set([a, b].flatMap((p) => [p.project_id, ...(p.same_as ?? [])]))].filter((x): x is string => Boolean(x) && x !== id).sort();

  const project: GuionProjectFile = {
    ...extra,
    ...persons,
    version: 2,
    application: 'GuionStudio',
    title,
    metadata,
    content,
    story_sections: story as unknown as StorySections,
    highlights: { categories: categories as Record<string, string>, ranges: mergeRanges(ranges) },
    project_id: id,
    ...(aliases.length ? { same_as: aliases } : {}),
    cards: cardsForSaving({ ...more, ...(Object.keys(trials).length ? { trials } : {}), placed: placed.sort((p, q) => p.offset - q.offset), unplaced, data }),
    ...(pending.length ? { pending } : {}),
  };
  // Si el resultado es lo que ya tenía uno de los dos, no hay nada que contar
  for (const side of [a, b]) if (side.cards && sameProject(project, side)) return { ...only(side, taken.a, taken.b), decisions };
  return {
    project: {
      ...project,
      last_merge: { at: Math.max(sides.a.at, sides.b.at), a: { from: sides.a.from, count: taken.a }, b: { from: sides.b.from, count: taken.b } },
    },
    decisions,
    fromA: taken.a,
    fromB: taken.b,
  };
}
