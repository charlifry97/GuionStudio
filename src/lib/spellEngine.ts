import nspell from 'nspell';
import type { SpellLanguage, SpellingError } from '../types/guion';

export interface SpellLanguageMeta {
  code: SpellLanguage;
  label: string;
  shortLabel: string;
  bcp47: string;
  region: string;
}

export const SPELL_LANGUAGES: readonly SpellLanguageMeta[] = [
  { code: 'es_ES', label: 'Español (España)', shortLabel: 'ES', bcp47: 'es-ES', region: 'España' },
  { code: 'es_MX', label: 'Español (México)', shortLabel: 'MX', bcp47: 'es-MX', region: 'México' },
  { code: 'es_AR', label: 'Español (Argentina)', shortLabel: 'AR', bcp47: 'es-AR', region: 'Argentina' },
  { code: 'en_US', label: 'Inglés (EE. UU.)', shortLabel: 'US', bcp47: 'en-US', region: 'EE. UU.' },
  { code: 'en_GB', label: 'Inglés (Reino Unido)', shortLabel: 'UK', bcp47: 'en-GB', region: 'Reino Unido' },
  { code: 'fr_FR', label: 'Francés', shortLabel: 'FR', bcp47: 'fr-FR', region: 'Francia' },
  { code: 'pt_BR', label: 'Portugués (Brasil)', shortLabel: 'PT', bcp47: 'pt-BR', region: 'Brasil' },
  { code: 'it_IT', label: 'Italiano', shortLabel: 'IT', bcp47: 'it-IT', region: 'Italia' },
] as const;

export const SPELL_LANGUAGE_CODES: readonly SpellLanguage[] = SPELL_LANGUAGES.map((l) => l.code);

export function getSpellLanguageMeta(code: SpellLanguage): SpellLanguageMeta {
  return SPELL_LANGUAGES.find((l) => l.code === code) ?? SPELL_LANGUAGES[0];
}

export function isValidSpellLanguage(value: string): value is SpellLanguage {
  return SPELL_LANGUAGE_CODES.includes(value as SpellLanguage);
}

// Common screenplay abbreviations and technical tags that should never be flagged
const SCREENPLAY_TOKENS = new Set([
  'INT',
  'EXT',
  'EST',
  'CONT',
  "CONT'D",
  'VO',
  'OS',
  'OC',
  'POV',
  'SFX',
  'VFX',
  'CGI',
  'MOS',
  'PRELAP',
  'INTERCUT',
  'FLASHBACK',
  'SUPER',
  'INSERT',
  'CU',
  'ECU',
  'MS',
  'WS',
  'LS',
  'OTS',
  'BG',
  'FG',
  'HR',
  'AM',
  'PM',
  'OK',
  'TV',
  'DJ',
  'ID',
  'GPS',
  'SMS',
  'USB',
  'PDF',
]);

// Cache loaded Hunspell instances and in-flight promises so each language downloads only once
type NSpellInstance = ReturnType<typeof nspell>;
const loadedCheckers = new Map<SpellLanguage, NSpellInstance>();
const loadingPromises = new Map<SpellLanguage, Promise<NSpellInstance>>();
const failedLangs = new Set<SpellLanguage>();
/** Idiomas en uso (setActiveLanguages); los demás no se guardan en memoria */
let activeLanguages: SpellLanguage[] = [];

// Fast word-level memoization keyed by active language combo
const wordCache = new Map<string, boolean>();
let lastCacheSignature = '';

function clearWordCacheIfNeeded(signature: string) {
  if (signature !== lastCacheSignature) {
    wordCache.clear();
    lastCacheSignature = signature;
  }
}

export function getDictionaryStatus(lang: SpellLanguage): 'idle' | 'loading' | 'ready' | 'error' {
  if (loadedCheckers.has(lang)) return 'ready';
  if (loadingPromises.has(lang)) return 'loading';
  if (failedLangs.has(lang)) return 'error';
  return 'idle';
}

export function getLoadedLanguages(): SpellLanguage[] {
  return Array.from(loadedCheckers.keys());
}

export async function loadDictionary(lang: SpellLanguage): Promise<NSpellInstance> {
  const existing = loadedCheckers.get(lang);
  if (existing) return existing;

  const inflight = loadingPromises.get(lang);
  if (inflight) return inflight;

  failedLangs.delete(lang);

  const promise = (async () => {
    try {
      const [affRes, dicRes] = await Promise.all([
        fetch(`/dictionaries/${lang}/index.aff`),
        fetch(`/dictionaries/${lang}/index.dic`),
      ]);
      if (!affRes.ok || !dicRes.ok) {
        throw new Error(`No se pudo cargar el diccionario ${lang}.`);
      }
      const [aff, dic] = await Promise.all([affRes.text(), dicRes.text()]);
      const instance = nspell(aff, dic);
      // Si mientras se cargaba el idioma dejó de usarse, no se guarda (no ocupa memoria)
      if (activeLanguages.length === 0 || activeLanguages.includes(lang)) {
        loadedCheckers.set(lang, instance);
        wordCache.clear();
      }
      return instance;
    } catch (err) {
      failedLangs.add(lang);
      throw err;
    } finally {
      loadingPromises.delete(lang);
    }
  })();

  loadingPromises.set(lang, promise);
  return promise;
}

// ── Memoria ──
// Cada diccionario cargado ocupa mucho (medido con nspell: español ~49 MB, inglés ~12 MB,
// francés ~296 MB). Solo se conservan los idiomas activos; el resto se suelta.

/**
 * Fija los idiomas en uso y suelta los demás. Los activos que ya estén cargados no se
 * vuelven a cargar. Con una lista vacía (corrector apagado) se sueltan todos.
 */
export function setActiveLanguages(langs: SpellLanguage[]): SpellLanguage[] {
  activeLanguages = Array.from(new Set(langs));
  const keep = new Set(activeLanguages);
  const freed: SpellLanguage[] = [];
  for (const lang of Array.from(loadedCheckers.keys())) {
    if (!keep.has(lang)) {
      loadedCheckers.delete(lang);
      freed.push(lang);
    }
  }
  if (freed.length) wordCache.clear();
  return freed;
}

/** Libera lo prescindible (idiomas inactivos y la caché de palabras) sin tocar los activos */
export function releaseSpellMemory(): void {
  setActiveLanguages(activeLanguages);
  wordCache.clear();
  lastCacheSignature = '';
}

// Si la app pasa un rato en segundo plano (ventana minimizada en el PC, otra app en el
// móvil), se libera lo prescindible. Android además avisa cuando anda corto de memoria
// (MainActivity → window.gsTrim).
if (typeof document !== 'undefined') {
  let hiddenTimer: number | undefined;
  document.addEventListener('visibilitychange', () => {
    window.clearTimeout(hiddenTimer);
    if (document.visibilityState === 'hidden') hiddenTimer = window.setTimeout(releaseSpellMemory, 60_000);
  });
  (window as unknown as { gsTrim?: () => void }).gsTrim = releaseSpellMemory;
}

export async function loadDictionaries(langs: SpellLanguage[]): Promise<SpellLanguage[]> {
  const unique = Array.from(new Set(langs));
  const results = await Promise.allSettled(unique.map((l) => loadDictionary(l)));
  return unique.filter((_, idx) => results[idx].status === 'fulfilled');
}

export interface SpellCheckContext {
  primaryLang: SpellLanguage;
  extraLangs: SpellLanguage[];
  personalWords: Set<string>;
  ignoredWords: Set<string>;
  characterTokens: Set<string>;
  ignoreCharacters: boolean;
}

// Match Unicode words with optional internal apostrophe (French/Italian/English contractions)
const WORD_RE = /[\p{L}]+(?:['’][\p{L}]+)*/gu;
const URL_OR_EMAIL_RE = /(?:https?:\/\/|www\.|[\w.+-]+@[\w-]+\.)\S+/gi;

function isTitleOrProperWord(word: string, text: string, start: number): boolean {
  // Don't skip at sentence start or for all-caps screenplay headers
  if (word.length <= 1) return true;
  if (SCREENPLAY_TOKENS.has(word.toUpperCase())) return true;
  // All-uppercase acronym of 2-3 chars (e.g. ONU, FBI, CIA, USA)
  if (word.length <= 3 && word === word.toUpperCase() && !/[ÁÉÍÓÚÜÑÀÈÌÒÙÂÊÎÔÛÇÃÕ]/.test(word)) {
    return true;
  }
  void text;
  void start;
  return false;
}

function getActiveCheckers(primaryLang: SpellLanguage, extraLangs: SpellLanguage[]): NSpellInstance[] {
  const codes = [primaryLang, ...extraLangs.filter((c) => c !== primaryLang)];
  const instances: NSpellInstance[] = [];
  for (const code of codes) {
    const checker = loadedCheckers.get(code);
    if (checker) instances.push(checker);
  }
  return instances;
}

export function isWordCorrect(word: string, ctx: SpellCheckContext): boolean {
  const clean = word.replace(/’/g, "'");
  if (clean.length <= 1) return true;

  const lower = clean.toLowerCase();
  const upper = clean.toUpperCase();

  if (SCREENPLAY_TOKENS.has(upper)) return true;
  if (ctx.ignoredWords.has(lower)) return true;
  if (ctx.personalWords.has(lower)) return true;
  if (ctx.ignoreCharacters && ctx.characterTokens.has(lower)) return true;

  const checkers = getActiveCheckers(ctx.primaryLang, ctx.extraLangs);
  if (checkers.length === 0) return true;

  const sig = `${ctx.primaryLang}|${ctx.extraLangs.join(',')}`;
  clearWordCacheIfNeeded(sig);

  const cached = wordCache.get(clean);
  if (cached !== undefined) return cached;

  // Check exact form first, then Title Case / lowercase fallback for all-caps screenplay headers
  const isAllCaps = clean === upper && clean !== lower;
  const candidates = isAllCaps
    ? [clean, lower, lower.charAt(0).toUpperCase() + lower.slice(1)]
    : [clean];

  // For French/Italian elisions like l'homme or d'amour, also accept splitting after apostrophe
  const checkSingle = (token: string): boolean => {
    for (const checker of checkers) {
      if (checker.correct(token)) return true;
    }
    if (token.includes("'")) {
      const parts = token.split("'");
      if (parts.length === 2 && parts[0].length <= 2 && parts[1].length >= 2) {
        const prefix = parts[0].toLowerCase();
        if (['l', 'd', 'j', 'n', 'm', 't', 's', 'c', 'qu', 'un'].includes(prefix)) {
          return checkers.some((ch) => ch.correct(parts[1]) || ch.correct(parts[1].toLowerCase()));
        }
      }
    }
    return false;
  };

  let ok = false;
  for (const cand of candidates) {
    if (checkSingle(cand)) {
      ok = true;
      break;
    }
  }

  // Keep cache bounded so memory stays tiny
  if (wordCache.size > 15000) wordCache.clear();
  wordCache.set(clean, ok);
  return ok;
}

function matchCase(suggestion: string, original: string): string {
  if (!original || !suggestion) return suggestion;
  if (original === original.toUpperCase() && original !== original.toLowerCase()) {
    return suggestion.toUpperCase();
  }
  const first = original[0];
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return suggestion.charAt(0).toUpperCase() + suggestion.slice(1);
  }
  return suggestion;
}

export function getSuggestions(word: string, ctx: SpellCheckContext, limit = 6): string[] {
  const clean = word.replace(/’/g, "'");
  const checkers = getActiveCheckers(ctx.primaryLang, ctx.extraLangs);
  if (checkers.length === 0) return [];

  const isAllCaps = clean === clean.toUpperCase() && clean !== clean.toLowerCase();
  const query = isAllCaps ? clean.toLowerCase() : clean;

  const seen = new Set<string>();
  const suggestions: string[] = [];

  for (const checker of checkers) {
    const raw = checker.suggest(query);
    for (const item of raw) {
      const cased = matchCase(item, clean);
      const key = cased.toLowerCase();
      if (!seen.has(key) && key !== clean.toLowerCase()) {
        seen.add(key);
        suggestions.push(cased);
        if (suggestions.length >= limit) return suggestions;
      }
    }
  }

  return suggestions;
}

export function buildCharacterTokens(characters: string[]): Set<string> {
  const tokens = new Set<string>();
  for (const name of characters) {
    const parts = name.match(WORD_RE);
    if (!parts) continue;
    for (const part of parts) {
      if (part.length >= 2) tokens.add(part.toLowerCase());
    }
  }
  return tokens;
}

export function findSpellingErrors(
  text: string,
  ctx: SpellCheckContext,
  maxErrors = 250
): SpellingError[] {
  if (!text) return [];
  if (getActiveCheckers(ctx.primaryLang, ctx.extraLangs).length === 0) return [];

  // Mask URLs and emails so we never flag them
  const maskedRanges: Array<[number, number]> = [];
  URL_OR_EMAIL_RE.lastIndex = 0;
  let urlMatch: RegExpExecArray | null;
  while ((urlMatch = URL_OR_EMAIL_RE.exec(text)) !== null) {
    maskedRanges.push([urlMatch.index, urlMatch.index + urlMatch[0].length]);
  }

  const inMasked = (start: number, end: number) => {
    for (const [m0, m1] of maskedRanges) {
      if (start >= m0 && end <= m1) return true;
    }
    return false;
  };

  const errors: SpellingError[] = [];
  WORD_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = WORD_RE.exec(text)) !== null) {
    const word = match[0];
    const start = match.index;
    const end = start + word.length;

    if (inMasked(start, end)) continue;
    if (isTitleOrProperWord(word, text, start)) continue;

    if (!isWordCorrect(word, ctx)) {
      errors.push({ word, start, end });
      if (errors.length >= maxErrors) break;
    }
  }

  return errors;
}
