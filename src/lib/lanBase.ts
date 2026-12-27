// «Base» de GuionStudio para la Sincronización LAN: todo lo que cada instalación
// guarda en su almacenamiento local (proyectos recientes con su contenido, borradores
// de recuperación, diccionarios personales y ajustes del usuario: idioma, tema, papel,
// corrector y atajos), además de la identidad del dispositivo.
// Solo quedan fuera los ajustes propios de cada pantalla (zoom y ancho de los paneles)
// y los datos del emparejamiento.
import { MAX_RECENT_PROJECTS } from './constants';
import type { RecentProjectEntry, RecoveryEntry } from '../types/guion';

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
  };
}

export function writeBase(base: Base) {
  localStorage.setItem(RECENT_KEY, JSON.stringify(base.recent));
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

/**
 * Sincronización total: junta las dos bases y de cada proyecto, borrador o ajuste
 * se queda con la versión más reciente. El resultado se guarda en los dos equipos,
 * así que los dos quedan iguales. Nunca se borra nada.
 */
export function mergeBase(phone: Base, pc: Base): { plan: BasePlan; toPhone: BaseChange[]; toPc: BaseChange[] } {
  const toPhone: BaseChange[] = [];
  const toPc: BaseChange[] = [];
  let same = 0;

  const merge = <T,>(
    a: T[],
    b: T[],
    key: (x: T) => string,
    at: (x: T) => number,
    kind: BaseChange['kind'],
    label: (x: T) => string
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

  const allRecent = merge(phone.recent, pc.recent, projectKey, (r) => r.updatedAt, 'proyecto', (r) => r.title || r.name);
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
