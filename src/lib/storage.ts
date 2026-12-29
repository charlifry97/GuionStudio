import { marksToHighlights, readFdx } from './importers';
import {
  DEFAULT_HIGHLIGHT_CATEGORIES,
  DEFAULT_ZOOM,
  MAX_RECENT_PROJECTS,
  PAPER_PRESETS,
  SHORTCUT_ACTIONS,
  STORY_KEYS,
} from './constants';
import { cardsForSaving } from './sceneCards';
import type {
  GuionProjectFile,
  PaperPresetName,
  ProjectDocument,
  RecentProjectEntry,
  RecoveryEntry,
  SpellLanguage,
  StorySectionKey,
  ThemePreference,
} from '../types/guion';

const KEYS = {
  recent: 'guionstudio.recent.v1',
  recovery: 'guionstudio.recovery.v1',
  paper: 'guionstudio.paper.v1',
  zoom: 'guionstudio.zoom.v1',
  theme: 'guionstudio.theme.v1',
  shortcuts: 'guionstudio.shortcuts.v1',
  spellLang: 'guionstudio.spell.lang.v1',
  spellEnabled: 'guionstudio.spell.enabled.v1',
  personalDict: (lang: SpellLanguage) => `guionstudio.spell.personal.${lang}.v1`,
} as const;

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors gracefully.
  }
}

export function createEmptyStorySections() {
  return {
    Argumento: '',
    Sinopsis: '',
    Storyline: '',
    Logline: '',
  };
}

export function createEmptyStoryHistory(): Record<StorySectionKey, string[]> {
  return {
    Argumento: [],
    Sinopsis: [],
    Storyline: [],
    Logline: [],
  };
}

export function serializeProject(doc: ProjectDocument): GuionProjectFile {
  return {
    // Primero lo desconocido, para que nunca pise lo que sí se conoce
    ...doc.extra,
    version: 2,
    application: 'GuionStudio',
    title: doc.projectTitle,
    metadata: { ...doc.metadata },
    content: doc.content,
    story_sections: { ...doc.storySections },
    highlights: {
      categories: { ...doc.highlights.categories },
      ranges: doc.highlights.ranges.map((r) => ({ ...r })),
    },
    project_id: doc.projectId,
    cards: cardsForSaving(doc.cards),
    ...(doc.pending.some((d) => d.kind !== 'file') ? { pending: doc.pending.filter((d) => d.kind !== 'file') } : {}),
  };
}

/** El texto de un .guion sin su firma, para compararlo con el de un proyecto abierto */
export function plainProject(raw: string): string {
  if (!raw.includes('"signed"')) return raw;
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (!('signed' in o)) return raw;
    delete o.signed;
    return JSON.stringify(o, null, 2);
  } catch {
    return raw;
  }
}

export function parseImportedFile(
  raw: string,
  fileName: string
): { project: GuionProjectFile; isProject: boolean; notice: string } {
  const lower = fileName.toLowerCase();
  const base: GuionProjectFile = {
    version: 2,
    application: 'GuionStudio',
    title: '',
    metadata: {
      guionista: '',
      version: '1.0',
      fecha: '',
      productora: '',
      'tipo de metraje': 'Largometraje',
    },
    content: raw,
    story_sections: createEmptyStorySections(),
    highlights: {
      categories: { ...DEFAULT_HIGHLIGHT_CATEGORIES },
      ranges: [],
    },
  };

  if (lower.endsWith('.fdx')) {
    const fdx = readFdx(raw);
    base.content = fdx.text;
    base.title = fdx.title;
    base.metadata = { ...base.metadata, ...fdx.metadata };
    base.highlights = marksToHighlights(fdx.marks, base.highlights.categories);
    return { project: base, isProject: false, notice: '' };
  }

  if (!lower.endsWith('.guion') && !lower.endsWith('.json')) {
    return { project: base, isProject: false, notice: '' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      project: base,
      isProject: false,
      notice:
        'El archivo no tiene formato de proyecto; se abrió como texto sin modificar el original.',
    };
  }

  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Array.isArray(parsed) ||
    typeof (parsed as Record<string, unknown>).content !== 'string'
  ) {
    return {
      project: base,
      isProject: false,
      notice:
        'El archivo no tiene formato de proyecto; se abrió como texto sin modificar el original.',
    };
  }

  const obj = parsed as Record<string, unknown>;
  const storySections = createEmptyStorySections();
  if (obj.story_sections && typeof obj.story_sections === 'object') {
    for (const key of STORY_KEYS) {
      const value = (obj.story_sections as Record<string, unknown>)[key];
      if (typeof value === 'string') {
        storySections[key] = value;
      }
    }
  }

  let categories = { ...DEFAULT_HIGHLIGHT_CATEGORIES };
  const ranges: GuionProjectFile['highlights']['ranges'] = [];
  if (obj.highlights && typeof obj.highlights === 'object') {
    const hl = obj.highlights as Record<string, unknown>;
    if (hl.categories && typeof hl.categories === 'object') {
      const validCats: Record<string, string> = {};
      for (const [name, color] of Object.entries(hl.categories as Record<string, unknown>)) {
        if (name.trim() && typeof color === 'string' && HEX_COLOR_RE.test(color)) {
          validCats[name] = color;
        }
      }
      if (Object.keys(validCats).length > 0) {
        categories = validCats;
      }
    }
    if (Array.isArray(hl.ranges)) {
      const total = (obj.content as string).length;
      for (const item of hl.ranges) {
        if (
          item &&
          typeof item === 'object' &&
          typeof (item as Record<string, unknown>).category === 'string'
        ) {
          const cat = (item as Record<string, unknown>).category as string;
          const a = Math.max(0, Math.min(Number((item as Record<string, unknown>).start) || 0, total));
          const b = Math.max(a, Math.min(Number((item as Record<string, unknown>).end) || 0, total));
          if (cat in categories && b > a) {
            ranges.push({ category: cat, start: a, end: b });
          }
        }
      }
    }
  }

  const rawMeta =
    obj.metadata && typeof obj.metadata === 'object'
      ? (obj.metadata as Record<string, unknown>)
      : {};

  // La firma es del archivo tal como se guardó: no forma parte del proyecto
  const { recovery: _recovery, signed: _signed, project_id, cards, ...unknown } = obj;
  void _recovery;
  void _signed;
  return {
    project: {
      ...unknown,
      version: 2,
      application: 'GuionStudio',
      title: typeof obj.title === 'string' ? obj.title.trim() : '',
      metadata: {
        guionista: typeof rawMeta.guionista === 'string' ? rawMeta.guionista : '',
        version: typeof rawMeta.version === 'string' ? rawMeta.version : '1.0',
        fecha: typeof rawMeta.fecha === 'string' ? rawMeta.fecha : '',
        productora: typeof rawMeta.productora === 'string' ? rawMeta.productora : '',
        'tipo de metraje':
          typeof rawMeta['tipo de metraje'] === 'string'
            ? rawMeta['tipo de metraje']
            : 'Largometraje',
      },
      content: obj.content as string,
      story_sections: storySections,
      highlights: { categories, ranges },
      ...(typeof project_id === 'string' && project_id ? { project_id } : {}),
      // Se comprueban al crear el documento (readCards)
      ...(cards ? { cards: cards as GuionProjectFile['cards'] } : {}),
    },
    isProject: true,
    notice: '',
  };
}

export function loadRecentProjects(): RecentProjectEntry[] {
  const list = readJson<RecentProjectEntry[]>(KEYS.recent, []);
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item.id === 'string' && item.project)
    .slice(0, MAX_RECENT_PROJECTS);
}

export function upsertRecentProject(entry: RecentProjectEntry): RecentProjectEntry[] {
  const existing = loadRecentProjects().filter(
    (item) => item.id !== entry.id && item.name !== entry.name
  );
  const next = [entry, ...existing].slice(0, MAX_RECENT_PROJECTS);
  writeJson(KEYS.recent, next);
  return next;
}

export function removeRecentProject(id: string): {
  next: RecentProjectEntry[];
  removed: RecentProjectEntry | null;
  index: number;
} {
  const list = loadRecentProjects();
  const index = list.findIndex((item) => item.id === id);
  if (index < 0) return { next: list, removed: null, index: -1 };
  const removed = list[index];
  const next = list.filter((item) => item.id !== id);
  writeJson(KEYS.recent, next);
  return { next, removed, index };
}

export function restoreRecentProject(
  entry: RecentProjectEntry,
  index: number
): RecentProjectEntry[] {
  const list = loadRecentProjects().filter((item) => item.id !== entry.id);
  const pos = Math.max(0, Math.min(index, list.length));
  list.splice(pos, 0, entry);
  const next = list.slice(0, MAX_RECENT_PROJECTS);
  writeJson(KEYS.recent, next);
  return next;
}

/** ¿Hay algo hecho? También ideas del Tablero, personajes, modelos o comentarios sin guion todavía */
export const hasWork = (p: GuionProjectFile): boolean =>
  p.content.trim().length > 0 ||
  Object.values(p.story_sections).some((v) => v.trim().length > 0) ||
  Boolean(p.cards?.unplaced?.length) ||
  [p.cards?.data, p.characters, p.models, p.comments].some((v) => v !== null && typeof v === 'object' && Object.keys(v).length > 0);

export function loadRecoverySessions(): RecoveryEntry[] {
  const list = readJson<RecoveryEntry[]>(KEYS.recovery, []);
  if (!Array.isArray(list)) return [];
  return list
    .filter(
      (item) =>
        item &&
        typeof item.id === 'string' &&
        item.project &&
        hasWork(item.project)
    )
    .sort((a, b) => b.savedAt - a.savedAt);
}

export function saveRecoverySession(entry: RecoveryEntry): void {
  const list = loadRecoverySessions().filter((item) => item.id !== entry.id);
  const next = [entry, ...list].slice(0, 12);
  writeJson(KEYS.recovery, next);
}

/**
 * Al arrancar: las sesiones que quedaron sin guardar al cerrar se ofrecen una sola vez.
 * Devuelve las que hay que ofrecer ahora y las deja marcadas; las ya ofrecidas hace más
 * de 7 días se borran.
 */
export function takeRecoveryToOffer(): RecoveryEntry[] {
  const all = loadRecoverySessions();
  const week = 7 * 24 * 60 * 60 * 1000;
  const fresh = all.filter((e) => !e.offered);
  const kept = all
    .filter((e) => !e.offered || Date.now() - e.savedAt < week)
    .map((e) => ({ ...e, offered: true }));
  writeJson(KEYS.recovery, kept);
  return fresh;
}

export function removeRecoverySession(id: string): RecoveryEntry[] {
  const next = loadRecoverySessions().filter((item) => item.id !== id);
  writeJson(KEYS.recovery, next);
  return next;
}

export function loadPaperPreset(): PaperPresetName {
  const stored = readJson<string>(KEYS.paper, 'Marfil');
  return stored in PAPER_PRESETS ? (stored as PaperPresetName) : 'Marfil';
}

export function savePaperPreset(name: PaperPresetName): void {
  writeJson(KEYS.paper, name);
}

export function loadZoom(): number {
  const value = readJson<number>(KEYS.zoom, DEFAULT_ZOOM);
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(70, Math.min(200, Math.round(value)))
    : DEFAULT_ZOOM;
}

export function saveZoom(value: number): void {
  writeJson(KEYS.zoom, Math.max(70, Math.min(200, Math.round(value))));
}


export function loadThemePreference(): ThemePreference {
  const val = readJson<string>(KEYS.theme, 'system');
  return val === 'light' || val === 'dark' ? val : 'system';
}

export function saveThemePreference(value: ThemePreference): void {
  writeJson(KEYS.theme, value);
}

export function loadShortcuts(): Record<string, string> {
  const defaults = Object.fromEntries(SHORTCUT_ACTIONS.map((a) => [a.id, a.defaultAccel]));
  const stored = readJson<Record<string, string>>(KEYS.shortcuts, {});
  if (!stored || typeof stored !== 'object') return defaults;
  const merged = { ...defaults };
  for (const def of SHORTCUT_ACTIONS) {
    if (typeof stored[def.id] === 'string') {
      merged[def.id] = stored[def.id];
    }
  }
  return merged;
}

export function saveShortcuts(map: Record<string, string>): void {
  writeJson(KEYS.shortcuts, map);
}

export function loadSpellLanguage(): SpellLanguage {
  const lang = readJson<string>(KEYS.spellLang, 'es_ES');
  const valid: SpellLanguage[] = [
    'es_ES',
    'es_MX',
    'es_AR',
    'en_US',
    'en_GB',
    'fr_FR',
    'pt_BR',
    'it_IT',
  ];
  return valid.includes(lang as SpellLanguage) ? (lang as SpellLanguage) : 'es_ES';
}

export function saveSpellLanguage(lang: SpellLanguage): void {
  writeJson(KEYS.spellLang, lang);
}

export function loadSpellExtraLanguages(): SpellLanguage[] {
  const list = readJson<string[]>(KEYS.spellLang + '.extra', []);
  const valid = new Set<string>([
    'es_ES',
    'es_MX',
    'es_AR',
    'en_US',
    'en_GB',
    'fr_FR',
    'pt_BR',
    'it_IT',
  ]);
  return Array.isArray(list) ? (list.filter((c) => valid.has(c)) as SpellLanguage[]) : [];
}

export function saveSpellExtraLanguages(langs: SpellLanguage[]): void {
  writeJson(KEYS.spellLang + '.extra', Array.from(new Set(langs)));
}

export function loadSpellIgnoreCharacters(): boolean {
  return readJson<boolean>('guionstudio.spell.ignoreChars.v1', true);
}

export function saveSpellIgnoreCharacters(ignore: boolean): void {
  writeJson('guionstudio.spell.ignoreChars.v1', ignore);
}

export function loadSpellEnabled(): boolean {
  return readJson<boolean>(KEYS.spellEnabled, true);
}

export function saveSpellEnabled(enabled: boolean): void {
  writeJson(KEYS.spellEnabled, enabled);
}

export function loadPersonalDictionary(lang: SpellLanguage): string[] {
  const list = readJson<string[]>(KEYS.personalDict(lang), []);
  return Array.isArray(list) ? list.filter((w) => typeof w === 'string') : [];
}

export function savePersonalDictionary(lang: SpellLanguage, words: string[]): void {
  const unique = Array.from(new Set(words.map((w) => w.trim()).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b, 'es')
  );
  writeJson(KEYS.personalDict(lang), unique);
}

export function loadCombinedPersonalWords(langs: SpellLanguage[]): Set<string> {
  const set = new Set<string>();
  for (const lang of langs) {
    for (const w of loadPersonalDictionary(lang)) {
      set.add(w.toLowerCase());
    }
  }
  return set;
}

export function detectSystemLanguage(): 'es' | 'en' | 'fr' | 'pt' {
  if (typeof navigator === 'undefined') return 'es';
  const candidates =
    Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : [navigator.language || 'es'];
  for (const raw of candidates) {
    const code = String(raw).toLowerCase().split(/[-_]/)[0];
    if (code === 'es' || code === 'en' || code === 'fr' || code === 'pt') {
      return code;
    }
  }
  return 'es';
}

export function loadUILanguage(): 'es' | 'en' | 'fr' | 'pt' {
  const stored = readJson<string | null>('guionstudio.ui.lang.v1', null);
  if (stored === 'es' || stored === 'en' || stored === 'fr' || stored === 'pt') {
    return stored;
  }
  return detectSystemLanguage();
}

export function saveUILanguage(lang: 'es' | 'en' | 'fr' | 'pt'): void {
  writeJson('guionstudio.ui.lang.v1', lang);
}
