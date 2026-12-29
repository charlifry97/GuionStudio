// «Base» de GuionStudio para la Sincronización LAN: todo lo que cada instalación
// guarda en su almacenamiento local (proyectos recientes con su contenido, borradores
// de recuperación, diccionarios personales y ajustes del usuario: idioma, tema, papel,
// corrector y atajos), además de la identidad del dispositivo.
// Solo quedan fuera los ajustes propios de cada pantalla (zoom y ancho de los paneles)
// y los datos del emparejamiento.
import { MAX_RECENT_PROJECTS } from './constants';
import { mergeProjects, sameId, sameProject, sameWork, type Side } from './merge';
import type { GuionProjectFile, RecentProjectEntry, RecoveryEntry } from '../types/guion';

const RECENT_KEY = 'guionstudio.recent.v1';
const RECOVERY_KEY = 'guionstudio.recovery.v1';
const DICT_PREFIX = 'guionstudio.spell.personal.';
const IDENTITY_KEY = 'guionstudio.lan.identity.v1';
const MAX_RECOVERY = 12;
// Ajustes del usuario que viajan con la base (los de pantalla se quedan en cada equipo)
const SETTINGS_KEYS = [
  'guionstudio.ui.lang.v1',
  'guionstudio.theme.v1',
  'guionstudio.paper.v1',
  'guionstudio.shortcuts.v1',
  'guionstudio.spell.enabled.v1',
  'guionstudio.spell.lang.v1',
  'guionstudio.spell.lang.v1.extra',
  'guionstudio.spell.ignoreChars.v1',
];
const SETTINGS_AT_KEY = 'guionstudio.settings.at.v1';

// Cada cambio de un ajuste guarda la hora: en la sincronización total gana el más reciente
if (typeof Storage !== 'undefined' && !(Storage.prototype as { gsTracked?: boolean }).gsTracked) {
  const setItem = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key: string, value: string) {
    setItem.call(this, key, value);
    if (SETTINGS_KEYS.includes(key)) setItem.call(this, SETTINGS_AT_KEY, String(Date.now()));
  };
  (Storage.prototype as { gsTracked?: boolean }).gsTracked = true;
}

// ── Identidad: «nombre del dispositivo · nombre del autor» ──
// Solo se sincroniza entre dispositivos con el mismo nombre de autor.
export type Identity = { device: string; author: string };

const readJson = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

/** Autor por defecto: el guionista del proyecto más reciente */
function guessAuthor(): string {
  const recents = readJson<RecentProjectEntry[]>(RECENT_KEY, []);
  for (const r of Array.isArray(recents) ? recents : []) {
    const name = String(r?.project?.metadata?.guionista ?? '').trim();
    if (name) return name;
  }
  return '';
}

export function loadIdentity(defaultDevice = ''): Identity {
  const saved = readJson<Partial<Identity>>(IDENTITY_KEY, {});
  return {
    device: String(saved.device ?? '').trim() || defaultDevice,
    author: String(saved.author ?? '').trim() || guessAuthor(),
  };
}

export function saveIdentity(identity: Identity) {
  localStorage.setItem(
    IDENTITY_KEY,
    JSON.stringify({ device: identity.device.trim().slice(0, 60), author: identity.author.trim().slice(0, 80) })
  );
}

export const identityLabel = (i: Identity) => `${i.device || 'Dispositivo'} · ${i.author || 'sin autor'}`;

/** Igualdad de autores sin tener en cuenta mayúsculas, tildes ni espacios repetidos */
export const sameAuthor = (a: string, b: string) => {
  const norm = (s: string) =>
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  return Boolean(norm(a)) && norm(a) === norm(b);
};

// ── La base ──
export type Base = {
  v: 1 | 2;
  recent: RecentProjectEntry[];
  recovery: RecoveryEntry[];
  dictionaries: Record<string, string[]>;
  /** Ajustes del usuario (valor tal cual está guardado) y cuándo cambiaron por última vez */
  settings?: Record<string, string>;
  settingsAt?: number;
  /** Sincronizaciones que este equipo ya se ha quedado: así el móvil sabe que llegaron */
  stamps?: string[];
};

const STAMPS_KEY = 'guionstudio.lan.stamps.v1';
const readStamps = (): string[] => {
  const list = readJson<unknown>(STAMPS_KEY, []);
  return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
};

export function readBase(): Base {
  const dictionaries: Record<string, string[]> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i) ?? '';
    if (key.startsWith(DICT_PREFIX)) {
      const words = readJson<string[]>(key, []);
      if (Array.isArray(words)) dictionaries[key.slice(DICT_PREFIX.length)] = words.filter((w) => typeof w === 'string');
    }
  }
  const recent = readJson<RecentProjectEntry[]>(RECENT_KEY, []);
  const recovery = readJson<RecoveryEntry[]>(RECOVERY_KEY, []);
  const settings: Record<string, string> = {};
  for (const key of SETTINGS_KEYS) {
    const value = localStorage.getItem(key);
    if (value !== null) settings[key] = value;
  }
  return {
    v: 2,
    recent: Array.isArray(recent) ? recent.filter((r) => r && typeof r.name === 'string' && r.project) : [],
    recovery: Array.isArray(recovery) ? recovery.filter((r) => r && typeof r.id === 'string' && r.project) : [],
    dictionaries,
    settings,
    settingsAt: Number(localStorage.getItem(SETTINGS_AT_KEY)) || 0,
    stamps: readStamps(),
  };
}

export function writeBase(base: Base) {
  localStorage.setItem(RECENT_KEY, JSON.stringify(base.recent));
  if (base.stamps?.length) localStorage.setItem(STAMPS_KEY, JSON.stringify([...readStamps(), ...base.stamps].slice(-8)));
  // La recuperación es de este aparato (lo que quedó sin guardar al cerrarlo): no se sustituye
  for (const [suffix, words] of Object.entries(base.dictionaries)) {
    if (/^[\w.-]+$/.test(suffix)) localStorage.setItem(`${DICT_PREFIX}${suffix}`, JSON.stringify(words));
  }
  if (base.settings) {
    for (const [key, value] of Object.entries(base.settings)) {
      if (SETTINGS_KEYS.includes(key) && typeof value === 'string') localStorage.setItem(key, value);
    }
    // Se conserva la hora del ajuste original, no la de esta copia
    localStorage.setItem(SETTINGS_AT_KEY, String(base.settingsAt ?? Date.now()));
  }
}

export type BaseChange = { kind: 'proyecto' | 'borrador' | 'ajustes'; name: string; isNew: boolean; olderThanTarget: boolean };

export type BasePlan = {
  changes: BaseChange[];
  removed: { kind: 'proyecto' | 'borrador'; name: string }[];
  words: number;
  dropped: string[];
  same: number;
  result: Base;
};

const projectKey = (r: RecentProjectEntry) => r.name.toLowerCase();
const fingerprint = (p: unknown) => JSON.stringify(p);

/**
 * Lo que quedará en el destino al copiar la base del origen: lo del origen gana,
 * lo que solo está en el destino se conserva salvo que se pida borrarlo, y los
 * diccionarios personales siempre se suman.
 */
export function planBase(source: Base, target: Base, removeExtra: boolean): BasePlan {
  const changes: BaseChange[] = [];
  const removed: BasePlan['removed'] = [];
  let same = 0;

  const targetRecent = new Map(target.recent.map((r) => [projectKey(r), r]));
  for (const r of source.recent) {
    const there = targetRecent.get(projectKey(r));
    if (there && fingerprint(there.project) === fingerprint(r.project)) same += 1;
    else
      changes.push({
        kind: 'proyecto',
        name: r.title || r.name,
        isNew: !there,
        olderThanTarget: Boolean(there && there.updatedAt > r.updatedAt),
      });
  }
  const sourceRecent = new Set(source.recent.map(projectKey));
  const keptRecent = target.recent.filter((r) => !sourceRecent.has(projectKey(r)));
  if (removeExtra) removed.push(...keptRecent.map((r) => ({ kind: 'proyecto' as const, name: r.title || r.name })));
  const allRecent = [...source.recent, ...(removeExtra ? [] : keptRecent)].sort((a, b) => b.updatedAt - a.updatedAt);
  const recent = allRecent.slice(0, MAX_RECENT_PROJECTS);
  const dropped = allRecent.slice(MAX_RECENT_PROJECTS).map((r) => r.title || r.name);

  const targetRecovery = new Map(target.recovery.map((r) => [r.id, r]));
  for (const r of source.recovery) {
    const there = targetRecovery.get(r.id);
    if (there && fingerprint(there.project) === fingerprint(r.project)) same += 1;
    else
      changes.push({
        kind: 'borrador',
        name: r.title || 'Sin título',
        isNew: !there,
        olderThanTarget: Boolean(there && there.savedAt > r.savedAt),
      });
  }
  const sourceRecovery = new Set(source.recovery.map((r) => r.id));
  const keptRecovery = target.recovery.filter((r) => !sourceRecovery.has(r.id));
  if (removeExtra) removed.push(...keptRecovery.map((r) => ({ kind: 'borrador' as const, name: r.title || 'Sin título' })));
  const recovery = [...source.recovery, ...(removeExtra ? [] : keptRecovery)]
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, MAX_RECOVERY);

  const dictionaries: Record<string, string[]> = { ...target.dictionaries };
  let words = 0;
  for (const [lang, list] of Object.entries(source.dictionaries)) {
    const have = new Set(dictionaries[lang] ?? []);
    const added = list.filter((w) => !have.has(w));
    words += added.length;
    dictionaries[lang] = [...have, ...added].sort((a, b) => a.localeCompare(b, 'es'));
  }

  const settingsChanged = Boolean(source.settings) && fingerprint(source.settings) !== fingerprint(target.settings ?? {});
  if (settingsChanged) changes.push({ kind: 'ajustes', name: 'Ajustes', isNew: false, olderThanTarget: (target.settingsAt ?? 0) > (source.settingsAt ?? 0) });
  return {
    changes,
    removed,
    words,
    dropped,
    same,
    result: {
      v: 2,
      recent,
      recovery,
      dictionaries,
      settings: source.settings ?? target.settings,
      settingsAt: source.settings ? source.settingsAt : target.settingsAt,
    },
  };
}

export interface BaseMerge {
  /** Cómo quedaron los proyectos la última vez, por nombre */
  base?: Record<string, GuionProjectFile>;
  /** Lo ya juntado desde las Carpetas madre: aquí se usa el mismo resultado */
  merged?: { a: GuionProjectFile; b: GuionProjectFile; project: GuionProjectFile }[];
  sides: { a: Side; b: Side };
}

/**
 * Sincronización total: junta las dos bases. Los proyectos distintos se mezclan escena por
 * escena; de cada borrador o ajuste queda la versión más reciente. El resultado se guarda
 * en los dos equipos, así que los dos quedan iguales. Nunca se borra nada.
 */
export function mergeBase(phone: Base, pc: Base, how: BaseMerge): { plan: BasePlan; toPhone: BaseChange[]; toPc: BaseChange[] } {
  const toPhone: BaseChange[] = [];
  const toPc: BaseChange[] = [];
  let same = 0;

  const merge = <T,>(
    a: T[],
    b: T[],
    key: (x: T) => string,
    at: (x: T) => number,
    kind: BaseChange['kind'],
    label: (x: T) => string,
    /** Junta las dos en vez de quedarse con una; null: son cosas distintas y se quedan las dos */
    join?: (x: T, y: T) => T | null,
    rename?: (older: T, from: string) => T
  ) => {
    const out = new Map<string, T>();
    const fromB = new Map(b.map((x) => [key(x), x]));
    for (const x of a) {
      const y = fromB.get(key(x));
      if (!y) {
        out.set(key(x), x);
        toPc.push({ kind, name: label(x), isNew: true, olderThanTarget: false });
      } else if (fingerprint(x) === fingerprint(y)) {
        out.set(key(x), x);
        same += 1;
      } else if (join) {
        const both = join(x, y);
        if (both) {
          out.set(key(x), both);
          if (fingerprint(both) !== fingerprint(y)) toPc.push({ kind, name: label(x), isNew: false, olderThanTarget: false });
          if (fingerprint(both) !== fingerprint(x)) toPhone.push({ kind, name: label(y), isNew: false, olderThanTarget: false });
        } else {
          const [newer, older, from] = at(x) >= at(y) ? [x, y, how.sides.b.from] : [y, x, how.sides.a.from];
          const other = rename!(older, from);
          out.set(key(x), newer);
          out.set(key(other), other);
          (newer === x ? toPc : toPhone).push({ kind, name: label(newer), isNew: true, olderThanTarget: false });
          (newer === x ? toPhone : toPc).push({ kind, name: label(older), isNew: true, olderThanTarget: false });
        }
      } else if (at(x) >= at(y)) {
        out.set(key(x), x);
        toPc.push({ kind, name: label(x), isNew: false, olderThanTarget: false });
      } else {
        out.set(key(x), y);
        toPhone.push({ kind, name: label(y), isNew: false, olderThanTarget: false });
      }
    }
    for (const y of b) {
      if (out.has(key(y))) continue;
      out.set(key(y), y);
      toPhone.push({ kind, name: label(y), isNew: true, olderThanTarget: false });
    }
    return [...out.values()].sort((x, y) => at(y) - at(x));
  };

  const joinRecent = (x: RecentProjectEntry, y: RecentProjectEntry): RecentProjectEntry | null => {
    const [a, b] = [x.project, y.project];
    const base = how.base?.[projectKey(x)] ?? null;
    if (!sameId(a, b) && !(base && (!a.project_id || !b.project_id)) && !sameWork(a, b)) return null;
    const known = (p: GuionProjectFile, side: GuionProjectFile) => sameProject(p, side) || (base !== null && sameProject(p, base));
    const done = how.merged?.find((m) => known(a, m.a) && known(b, m.b));
    const at = { a: { ...how.sides.a, at: x.updatedAt }, b: { ...how.sides.b, at: y.updatedAt } };
    const project = done?.project ?? mergeProjects(base, a, b, at).project;
    return { ...(x.updatedAt >= y.updatedAt ? x : y), project };
  };
  const renameRecent = (r: RecentProjectEntry, from: string): RecentProjectEntry => {
    const dot = r.name.lastIndexOf('.');
    const [stem, ext] = dot > 0 ? [r.name.slice(0, dot), r.name.slice(dot)] : [r.name, ''];
    return { ...r, id: `${r.id}-${from}`, name: `${stem} (${from})${ext}` };
  };
  const allRecent = merge(phone.recent, pc.recent, projectKey, (r) => r.updatedAt, 'proyecto', (r) => r.title || r.name, joinRecent, renameRecent);
  const recent = allRecent.slice(0, MAX_RECENT_PROJECTS);
  const dropped = allRecent.slice(MAX_RECENT_PROJECTS).map((r) => r.title || r.name);
  const recovery = merge(phone.recovery, pc.recovery, (r) => r.id, (r) => r.savedAt, 'borrador', (r) => r.title || 'Sin título').slice(
    0,
    MAX_RECOVERY
  );

  const dictionaries: Record<string, string[]> = {};
  let words = 0;
  for (const lang of new Set([...Object.keys(phone.dictionaries), ...Object.keys(pc.dictionaries)])) {
    const a = phone.dictionaries[lang] ?? [];
    const b = pc.dictionaries[lang] ?? [];
    const union = [...new Set([...a, ...b])].sort((x, y) => x.localeCompare(y, 'es'));
    words += union.length * 2 - a.length - b.length;
    dictionaries[lang] = union;
  }

  const phoneNewer = (phone.settingsAt ?? 0) >= (pc.settingsAt ?? 0);
  const winner = phoneNewer ? phone : pc;
  if (fingerprint(phone.settings ?? {}) !== fingerprint(pc.settings ?? {}))
    (phoneNewer ? toPc : toPhone).push({ kind: 'ajustes', name: 'Ajustes', isNew: false, olderThanTarget: false });

  const result: Base = {
    v: 2,
    recent,
    recovery,
    dictionaries,
    settings: winner.settings ?? (phoneNewer ? pc.settings : phone.settings),
    settingsAt: winner.settingsAt,
  };
  return {
    plan: { changes: [...toPc, ...toPhone], removed: [], words, dropped, same, result },
    toPhone,
    toPc,
  };
}

export const baseIsEmpty = (p: BasePlan) => !p.changes.length && !p.removed.length && !p.words;

/** Lo que llega del móvil al PC, sin perder lo que haya cambiado aquí desde que se le dio la base */
export function mergeIncoming(served: Base, now: Base, incoming: Base): Base {
  const before = new Map(served.recent.map((r) => [projectKey(r), r]));
  const recent = [...incoming.recent];
  for (const mine of now.recent) {
    const old = before.get(projectKey(mine));
    if (old && fingerprint(old.project) === fingerprint(mine.project)) continue;
    const i = recent.findIndex((r) => projectKey(r) === projectKey(mine));
    if (i < 0) recent.push(mine);
    else {
      const sides = { a: { from: loadIdentity().device || 'Este equipo', at: mine.updatedAt }, b: { from: 'Móvil', at: recent[i].updatedAt } };
      const project = mergeProjects(old?.project ?? null, mine.project, recent[i].project, sides).project;
      recent[i] = { ...recent[i], project, updatedAt: Math.max(mine.updatedAt, recent[i].updatedAt) };
    }
  }
  return { ...incoming, recent: recent.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_RECENT_PROJECTS) };
}
