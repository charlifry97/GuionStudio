import { SaveVersionButton } from './SaveVersionButton';
import type { Anchor } from './CharacterBox';
import { FormatMenuButton, type FormatOption } from './FormatMenuButton';
import { isPhone, isTablet } from '../lib/device';
import React, { useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, Children, cloneElement, isValidElement } from 'react';
import {
  Undo2,
  Redo2,
  Highlighter,
  Eraser,
  Eye,
  Settings2,
  Keyboard,
  KeyboardOff,
  Printer,
  PenLine,
  ChevronDown,
  Copy,
} from 'lucide-react';
import {
  ELEMENT_CYCLE,
  ELEMENT_PREFIXES,
  FORMAT_BUTTONS,
  SCRIPT_COLORS,
  SCRIPT_COLORS_DARK_PAPER,
  SPANISH_COMPOSE_MAP,
} from '../lib/constants';
import {
  classify,
  sceneNumbers,
  detectLineType,
  normalizeStructuralCase,
  paragraphCount,
  stripStructuralPrefix,
  wordCount,
} from '../lib/parser';
import { getMemorySuggestions } from '../lib/storyMemory';
import {
  buildCharacterTokens,
  findSpellingErrors,
  getSpellLanguageMeta,
  type SpellCheckContext,
} from '../lib/spellEngine';
import { SpellcheckPopover } from './SpellcheckPopover';
import { PrintPreview } from './PrintPreview';
import { SCRIPT_LOOK, pageCount } from '../lib/look';
import { LEFT_COLS, PAGE_COLS, RIGHT_COLS, buildEditLayout, displayEditToText, type EditLayout } from '../lib/editLayout';
import { SpellHoverMenu } from './SpellHoverMenu';
import { useSpellHover } from '../hooks/useSpellHover';
import { useI18n } from '../contexts/I18nContext';
import type {
  EditableElementType,
  HighlightRange,
  HighlightsPayload,
  MemorySuggestion,
  PaperPreset,
  SpellLanguage,
  SpellingError,
} from '../types/guion';

export interface ScriptEditorHandle {
  focus: () => void;
  scrollToLine: (lineNum: number) => void;
  selectRange: (start: number, end: number) => void;
  getSelection: () => [number, number];
}

interface ScriptEditorProps {
  openFileName: string;
  onSaveVersion: () => void;
  text: string;
  highlights: HighlightsPayload;
  activeHighlight: string;
  highlightFilter: string | null;
  /** Comienzo de las líneas con comentarios sin resolver */
  noted?: Set<number>;
  characters: string[];
  locations: string[];
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  paper: PaperPreset;
  isDarkPaper: boolean;
  spellEnabled: boolean;
  spellLang: SpellLanguage;
  spellExtraLangs: SpellLanguage[];
  spellIgnoreCharacters: boolean;
  spellReady: boolean;
  spellLoading: boolean;
  spellVersion: number;
  personalWords: Set<string>;
  ignoredWords: Set<string>;
  onIgnoreWord: (word: string) => void;
  onAddPersonalWord: (word: string) => void;
  onOpenSpellcheck: () => void;
  pendingJump: { start: number; end: number; line?: number; token: number } | null;
  onJumpConsumed: () => void;
  onChangeText: (nextText: string, pushUndo?: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
  onChangeActiveHighlight: (category: string) => void;
  onApplyHighlight: (start: number, end: number) => void;
  onClearHighlight: (start: number, end: number) => void;
  onSetHighlightFilter: (category: string | null) => void;
  onOpenManageHighlights: () => void;
  onNotify: (msg: string) => void;
  /** Abre la ficha del personaje escrito ahí; false si no hay ninguno. `speaking`: vale quien dice ese diálogo */
  onOpenPerson: (position: number, anchor: Anchor | null, speaking?: boolean) => boolean;
  onSelectionChange?: (start: number, end: number) => void;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(255, 241, 168, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Find the rendered rectangle of the character immediately before a text offset.
 * The backdrop mirrors the textarea, including nested spelling/highlight marks.
 */
function textRangeRectAt(root: HTMLElement, textOffset: number): DOMRect | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let remaining = Math.max(0, textOffset);

  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const length = node.data.length;
    if (remaining <= length) {
      if (length === 0) return null;
      const start = Math.max(0, Math.min(length - 1, remaining - 1));
      const range = document.createRange();
      range.setStart(node, start);
      range.setEnd(node, Math.min(length, start + 1));
      return range.getBoundingClientRect();
    }
    remaining -= length;
  }

  return null;
}

/** Punto de la pantalla → posición en el texto, usando las filas del fondo (una por línea) */
function textOffsetAt(ta: HTMLTextAreaElement, backdrop: HTMLElement, x: number, y: number): number | null {
  const prevTa = ta.style.pointerEvents;
  const prevBd = backdrop.style.pointerEvents;
  ta.style.pointerEvents = 'none';
  backdrop.style.pointerEvents = 'auto';
  let node: Node | null = null;
  let off = 0;
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null;
  };
  if (doc.caretPositionFromPoint) {
    const pos = doc.caretPositionFromPoint(x, y);
    if (pos) {
      node = pos.offsetNode;
      off = pos.offset;
    }
  } else if (document.caretRangeFromPoint) {
    const r = document.caretRangeFromPoint(x, y);
    if (r) {
      node = r.startContainer;
      off = r.startOffset;
    }
  }
  ta.style.pointerEvents = prevTa;
  backdrop.style.pointerEvents = prevBd;
  if (!node || !backdrop.contains(node)) return null;

  const value = ta.value;
  const lines = value.split('\n');
  const rows = backdrop.children;
  let lineIdx: number;
  let col = 0;
  if (node === backdrop) {
    lineIdx = Math.min(off, rows.length - 1);
  } else {
    let row: Node = node;
    while (row.parentNode && row.parentNode !== backdrop) row = row.parentNode;
    lineIdx = Array.prototype.indexOf.call(rows, row);
    if (node.nodeType === Node.TEXT_NODE) {
      const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n && n !== node; n = walker.nextNode()) {
        col += n.textContent?.length ?? 0;
      }
      col += off;
    } else if (off > 0) {
      col = row.textContent?.length ?? 0;
    }
  }
  if (lineIdx < 0 || lineIdx >= lines.length) return null;
  let start = 0;
  for (let i = 0; i < lineIdx; i++) start += lines[i].length + 1;
  return start + Math.min(col, lines[lineIdx].length);
}

/** Ábaco: marco, tres varillas y cuentas */
function AbacusIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M3 8h18M3 12.5h18M3 17h18" />
      <circle cx="7.5" cy="8" r="1.3" fill="currentColor" />
      <circle cx="10.5" cy="8" r="1.3" fill="currentColor" />
      <circle cx="15" cy="12.5" r="1.3" fill="currentColor" />
      <circle cx="9" cy="17" r="1.3" fill="currentColor" />
      <circle cx="16.5" cy="17" r="1.3" fill="currentColor" />
    </svg>
  );
}

export function ScriptEditor({
  text,
  highlights,
  activeHighlight,
  highlightFilter,
  noted,
  characters,
  locations,
  canUndo,
  canRedo,
  zoom,
  paper,
  isDarkPaper,
  spellEnabled,
  spellLang,
  spellExtraLangs,
  spellIgnoreCharacters,
  spellReady,
  spellLoading,
  spellVersion,
  personalWords,
  ignoredWords,
  onIgnoreWord,
  onAddPersonalWord,
  onOpenSpellcheck,
  pendingJump,
  onJumpConsumed,
  onChangeText,
  onUndo,
  onRedo,
  openFileName,
  onSaveVersion,
  onChangeActiveHighlight,
  onApplyHighlight,
  onClearHighlight,
  onSetHighlightFilter,
  onOpenManageHighlights,
  onNotify,
  onOpenPerson,
}: ScriptEditorProps) {
  const { t } = useI18n();
  // El textarea muestra el guion maquetado (sangrías, centrado y cortes del formato
  // estándar, ver editLayout.ts). `realTextareaRef` es el elemento; `textareaRef` es una
  // vista suya que habla en posiciones del texto del guion: selectionStart, selectionEnd,
  // setSelectionRange y value se traducen solos, así el resto del editor no cambia.
  const realTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const textRef = useRef(text);
  textRef.current = text;
  const layoutRef = useRef<EditLayout | null>(null);
  const toTextPos = (d: number) => {
    const l = layoutRef.current;
    return l ? l.toText[Math.max(0, Math.min(d, l.toText.length - 1))] : d;
  };
  const toDisplayPos = (m: number) => {
    const l = layoutRef.current;
    return l ? l.toDisplay[Math.max(0, Math.min(m, l.toDisplay.length - 1))] : m;
  };
  const bindTextarea = useCallback((el: HTMLTextAreaElement | null) => {
    realTextareaRef.current = el;
    // Al volver de la vista impresa el textarea es nuevo: se rellena con la maquetación
    if (el && layoutRef.current && el.value !== layoutRef.current.display) el.value = layoutRef.current.display;
    textareaRef.current = el
      ? (new Proxy(el, {
          get(target, prop) {
            if (prop === 'value') return textRef.current;
            if (prop === 'selectionStart') return toTextPos(target.selectionStart);
            if (prop === 'selectionEnd') return toTextPos(target.selectionEnd);
            if (prop === 'setSelectionRange')
              return (a: number, b: number, dir?: 'forward' | 'backward' | 'none') =>
                target.setSelectionRange(toDisplayPos(a), toDisplayPos(b), dir);
            const v = (target as unknown as Record<PropertyKey, unknown>)[prop];
            return typeof v === 'function' ? (v as (...args: unknown[]) => unknown).bind(target) : v;
          },
          set(target, prop, value) {
            (target as unknown as Record<PropertyKey, unknown>)[prop] = value;
            return true;
          },
        }) as HTMLTextAreaElement)
      : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const backdropRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const normSuspendedUntilRef = useRef(0);
  const acCooldownUntilRef = useRef(0);
  const filterMenuRef = useRef<HTMLDivElement>(null);

  const [printPreview, setPrintPreview] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  // Móvil: el recuento va en un botón (ábaco) que abre un menú
  const [countsOpen, setCountsOpen] = useState(false);
  const countsRef = useRef<HTMLDivElement>(null);
  const [, setActiveLineIdx] = useState<number>(-1);
  const [acItems, setAcItems] = useState<MemorySuggestion[]>([]);
  const [acPrefix, setAcPrefix] = useState('');
  const [acIndex, setAcIndex] = useState(0);
  const [acNavigated, setAcNavigated] = useState(false);

  const syncActiveLine = (ta: HTMLTextAreaElement) => {
    const pos = ta.selectionStart ?? 0;
    const lineIdx = ta.value.slice(0, pos).split('\n').length - 1;
    setActiveLineIdx(lineIdx);
  };

  // The textarea remains in normal flow and determines the paper's height.
  // This makes the sheet grow naturally instead of scrolling inside a fixed page.
  useLayoutEffect(() => {
    const ta = realTextareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.max(560, ta.scrollHeight)}px`;
  }, [text, zoom, printPreview, highlightFilter]);

  // Recalculate wrapping when the editor width changes (window resize/sidebar toggle).
  useEffect(() => {
    const ta = realTextareaRef.current;
    if (!ta || typeof ResizeObserver === 'undefined') return;
    let previousWidth = ta.clientWidth;
    const observer = new ResizeObserver(() => {
      const nextWidth = ta.clientWidth;
      if (Math.abs(nextWidth - previousWidth) < 1) return;
      previousWidth = nextWidth;
      ta.style.height = 'auto';
      ta.style.height = `${Math.max(560, ta.scrollHeight)}px`;
    });
    observer.observe(ta);
    return () => observer.disconnect();
  }, [printPreview, highlightFilter]);

  const revealCaret = (ta: HTMLTextAreaElement) => {
    const scroller = scrollerRef.current;
    const backdrop = backdropRef.current;
    if (!scroller || !backdrop) return;

    const position = ta.selectionStart ?? 0;
    const lineIndex = ta.value.slice(0, position).split('\n').length - 1;
    const lineStart = ta.value.lastIndexOf('\n', Math.max(0, position - 1)) + 1;
    const line = backdrop.children.item(lineIndex) as HTMLElement | null;
    if (!line) return;

    const caretRect = textRangeRectAt(line, position - lineStart);
    if (!caretRect || caretRect.height === 0) return;

    const viewport = scroller.getBoundingClientRect();
    const margin = 34;
    if (caretRect.bottom > viewport.bottom - margin) {
      scroller.scrollBy({ top: caretRect.bottom - (viewport.bottom - margin), behavior: 'auto' });
    } else if (caretRect.top < viewport.top + margin) {
      scroller.scrollBy({ top: caretRect.top - (viewport.top + margin), behavior: 'auto' });
    }
  };

  const scheduleCaretReveal = (ta: HTMLTextAreaElement) => {
    requestAnimationFrame(() => revealCaret(ta));
  };

  const classified = useMemo(() => classify(text), [text]);
  const layout = useMemo(() => buildEditLayout(text, classified), [text, classified]);
  // Posición del cursor (en el texto) que debe quedar tras el próximo cambio
  const pendingCaretRef = useRef<[number, number] | null>(null);
  const composingRef = useRef(false);
  const shownTextRef = useRef(text);
  const backKeyRef = useRef(false);
  // El textarea no es controlado: su valor se pone aquí, para no pisar lo que el
  // teclado del móvil está componiendo (las palabras con sugerencias, los acentos)
  useLayoutEffect(() => {
    const ta = realTextareaRef.current;
    const prev = layoutRef.current;
    if (!ta) {
      layoutRef.current = layout;
      return;
    }
    if (composingRef.current) return;
    if (ta.value !== layout.display) {
      const focused = document.activeElement === ta;
      // El texto ha cambiado sin teclear (mezcla, deshacer): el cursor sigue en su palabra
      const follow = (pos: number) => {
        const old = shownTextRef.current;
        let same = 0;
        while (same < pos && old.charCodeAt(same) === text.charCodeAt(same)) same++;
        if (same === pos) return pos;
        let tail = 0;
        while (tail < old.length - pos && old.charCodeAt(old.length - 1 - tail) === text.charCodeAt(text.length - 1 - tail)) tail++;
        return tail === old.length - pos ? Math.max(0, pos + text.length - old.length) : pos;
      };
      const sel = pendingCaretRef.current ?? (prev && focused ? [follow(prev.toText[ta.selectionStart] ?? 0), follow(prev.toText[ta.selectionEnd] ?? 0)] : null);
      const dir = ta.selectionDirection;
      ta.value = layout.display;
      layoutRef.current = layout;
      if (sel && focused) ta.setSelectionRange(layout.toDisplay[Math.min(sel[0], text.length)], layout.toDisplay[Math.min(sel[1], text.length)], dir);
    } else {
      layoutRef.current = layout;
    }
    pendingCaretRef.current = null;
    shownTextRef.current = text;
  }, [layout, text]);

  /** Aplica al guion lo que se escribió o borró en pantalla. */
  const applyDisplayEdit = (ta: HTMLTextAreaElement) => {
    const current = layoutRef.current;
    if (!current || ta.value === current.display) return;
    const edit = displayEditToText(textRef.current, current, ta.value, ta.selectionEnd, backKeyRef.current);
    if (!edit) return;
    spellHover.closeMenu();
    pendingCaretRef.current = [edit.caret, edit.caret];
    if (edit.text === textRef.current) {
      // Nada cambió en el guion (p. ej. se borró y se repuso un espacio de sangría):
      // vuelve a poner la maquetación
      ta.value = current.display;
      ta.setSelectionRange(current.toDisplay[edit.caret], current.toDisplay[edit.caret]);
      pendingCaretRef.current = null;
      return;
    }
    onChangeText(edit.text, true);
    setActiveLineIdx(edit.text.slice(0, edit.caret).split('\n').length - 1);
    updateAutocomplete(edit.text, edit.caret);
    requestAnimationFrame(() => textareaRef.current && revealCaret(textareaRef.current));
  };

  /** Copiar y cortar llevan el texto del guion, sin los espacios de la maquetación. */
  const handleCopy = (e: React.ClipboardEvent<HTMLTextAreaElement>, cut: boolean) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const [s, en] = [ta.selectionStart, ta.selectionEnd];
    if (s === en) return;
    e.preventDefault();
    e.clipboardData.setData('text/plain', textRef.current.slice(s, en));
    if (cut) {
      pendingCaretRef.current = [s, s];
      onChangeText(textRef.current.slice(0, s) + textRef.current.slice(en), true);
    }
  };
  const numbers = useMemo(() => sceneNumbers(classified.map((c) => c.cls)), [classified]);
  const words = useMemo(() => wordCount(text), [text]);
  // Páginas reales del formato estándar (las mismas que la vista impresa y el PDF)
  const deferredText = useDeferredValue(text);
  const pages = useMemo(() => pageCount(deferredText), [deferredText]);
  const paragraphs = useMemo(() => paragraphCount(text), [text]);
  const lineCount = useMemo(() => (text ? text.split('\n').length : 0), [text]);

  const categoryNames = useMemo(() => Object.keys(highlights.categories), [highlights.categories]);
  const colorMap = isDarkPaper ? SCRIPT_COLORS_DARK_PAPER : SCRIPT_COLORS;

  const characterTokens = useMemo(() => buildCharacterTokens(characters), [characters]);

  const spellContext = useMemo<SpellCheckContext>(
    () => ({
      primaryLang: spellLang,
      extraLangs: spellExtraLangs,
      personalWords,
      ignoredWords,
      characterTokens,
      ignoreCharacters: spellIgnoreCharacters,
    }),
    [spellLang, spellExtraLangs, personalWords, ignoredWords, characterTokens, spellIgnoreCharacters]
  );

  const [spellingErrors, setSpellingErrors] = useState<SpellingError[]>([]);

  useEffect(() => {
    if (!spellEnabled || !spellReady) {
      setSpellingErrors([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setSpellingErrors(findSpellingErrors(text, spellContext, 250));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [text, spellEnabled, spellReady, spellContext, spellVersion]);

  const spellHover = useSpellHover({
    enabled: spellEnabled && spellReady && !printPreview && !highlightFilter,
    backdropRef,
    errors: spellingErrors,
  });

  const hoveredErrorStart = spellHover.target?.error.start ?? -1;
  const hoveredErrorEnd = spellHover.target?.error.end ?? -1;

  const jumpToSpellError = (err: SpellingError) => {
    setPrintPreview(false);
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(err.start, err.end);
      syncActiveLine(ta);
      scheduleCaretReveal(ta);
    });
  };

  const replaceSpellError = (err: SpellingError, replacement: string) => {
    const nextText = text.slice(0, err.start) + replacement + text.slice(err.end);
    onChangeText(nextText, true);
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      const pos = err.start + replacement.length;
      ta.setSelectionRange(pos, pos);
      syncActiveLine(ta);
      scheduleCaretReveal(ta);
    });
  };

  // Close filter popover on outside click
  useEffect(() => {
    if (!filterOpen) return;
    const handler = (e: MouseEvent) => {
      if (filterMenuRef.current && !filterMenuRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [filterOpen]);

  useEffect(() => {
    if (!countsOpen) return;
    const close = (e: Event) => {
      if (countsRef.current && !countsRef.current.contains(e.target as Node)) setCountsOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [countsOpen]);

  // Execute jump requests from StructurePanel / ProjectSearch / FindReplace
  useEffect(() => {
    if (!pendingJump) return;
    setPrintPreview(false);
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      let start = pendingJump.start;
      let end = pendingJump.end;
      if (typeof pendingJump.line === 'number') {
        const lines = text.split('\n');
        const idx = Math.max(0, Math.min(pendingJump.line - 1, lines.length - 1));
        start = lines.slice(0, idx).reduce((acc, l) => acc + l.length + 1, 0);
        end = start;
      }
      ta.setSelectionRange(start, end);
      scheduleCaretReveal(ta);
      onJumpConsumed();
    });
  }, [pendingJump, text, zoom, onJumpConsumed]);

  // Structural case normalization after a short typing pause
  useEffect(() => {
    if (highlightFilter) return;
    const timer = window.setTimeout(() => {
      if (Date.now() < normSuspendedUntilRef.current) return;
      const normalized = normalizeStructuralCase(text);
      if (normalized !== text) {
        const ta = textareaRef.current;
        const start = ta?.selectionStart ?? 0;
        const end = ta?.selectionEnd ?? 0;
        onChangeText(normalized, false);
        requestAnimationFrame(() => {
          if (textareaRef.current && document.activeElement === realTextareaRef.current) {
            textareaRef.current.setSelectionRange(
              Math.min(start, normalized.length),
              Math.min(end, normalized.length)
            );
          }
        });
      }
    }, 380);
    return () => window.clearTimeout(timer);
  }, [text, highlightFilter, onChangeText]);

  const getCurrentLineBounds = (ta: HTMLTextAreaElement): [number, number] => {
    const pos = ta.selectionStart;
    const start = text.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
    const nextNl = text.indexOf('\n', pos);
    const end = nextNl < 0 ? text.length : nextNl;
    return [start, end];
  };

  const applyElementType = (element: EditableElementType) => {
    if (highlightFilter) {
      onNotify(t.editor.clickAllBeforeFormat);
      return;
    }
    const ta = textareaRef.current;
    if (!ta) return;
    const [start, end] = getCurrentLineBounds(ta);
    const current = text.slice(start, end);
    let body = stripStructuralPrefix(current);
    if (['ACT', 'SEQ', 'SCENE', 'CHARACTER', 'TRANSITION'].includes(element)) {
      body = body.toUpperCase();
    }
    const prefix = ELEMENT_PREFIXES[element] ?? '';
    const newLine = prefix + body;
    const nextText = text.slice(0, start) + newLine + text.slice(end);
    acCooldownUntilRef.current = Date.now() + 450;
    setAcItems([]);
    onChangeText(nextText, true);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(start + newLine.length, start + newLine.length);
    });
  };

  const cycleElementType = (direction: -1 | 1) => {
    const ta = textareaRef.current;
    if (!ta) return;
    const [start, end] = getCurrentLineBounds(ta);
    const currentType = detectLineType(text.slice(start, end));
    const idx = ELEMENT_CYCLE.indexOf(currentType);
    const nextIdx = ((idx < 0 ? 0 : idx) + direction + ELEMENT_CYCLE.length) % ELEMENT_CYCLE.length;
    applyElementType(ELEMENT_CYCLE[nextIdx]);
  };

  const updateAutocomplete = (value: string, cursorPos: number) => {
    if (highlightFilter || Date.now() < acCooldownUntilRef.current) {
      setAcItems([]);
      return;
    }
    const lineStart = value.lastIndexOf('\n', Math.max(0, cursorPos - 1)) + 1;
    const lineEndIdx = value.indexOf('\n', cursorPos);
    const lineText = value.slice(lineStart, lineEndIdx < 0 ? value.length : lineEndIdx);
    const before = value.slice(lineStart, cursorPos);
    const match = /([A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+)$/.exec(before);
    if (!match || match[1].length < 2) {
      setAcItems([]);
      return;
    }
    const prefix = match[1];
    const lineType = detectLineType(lineText);
    let kindFilter: 'character' | 'location' | null = null;
    if (lineType === 'CHARACTER') kindFilter = 'character';
    else if (lineType === 'SCENE') kindFilter = 'location';
    else if (lineType !== 'ACTION') {
      setAcItems([]);
      return;
    }
    const list = getMemorySuggestions(characters, locations, prefix, kindFilter, 8);
    setAcItems(list);
    setAcPrefix(prefix);
    setAcIndex(0);
    setAcNavigated(false);
  };

  const acceptAutocomplete = (item?: MemorySuggestion) => {
    const chosen = item ?? acItems[acIndex];
    const ta = textareaRef.current;
    if (!chosen || !ta) {
      setAcItems([]);
      return;
    }
    const end = ta.selectionStart;
    const start = Math.max(0, end - acPrefix.length);
    const nextText = text.slice(0, start) + chosen.name + text.slice(end);
    acCooldownUntilRef.current = Date.now() + 500;
    setAcItems([]);
    onChangeText(nextText, true);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = start + chosen.name.length;
      ta.setSelectionRange(pos, pos);
    });
  };

  // Pincel: con Resaltar o Borrar activo, arrastrar sobre el texto lo resalta o lo limpia
  const [brush, setBrush] = useState<'paint' | 'erase' | null>(null);
  const brushColor = highlights.categories[activeHighlight] ?? '#FFF1A8';
  const brushCursor = useMemo(() => {
    if (!brush) return undefined;
    const outline = (d: string) =>
      `<path d="${d}" fill="none" stroke="white" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>` +
      `<path d="${d}" fill="none" stroke="#1c1b18" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
    const svg =
      brush === 'paint'
        ? `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24">` +
          `<path d="M9 11 3 17v3h9l3-3z" fill="${brushColor}"/>` +
          outline('m9 11-6 6v3h9l3-3') +
          outline('m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4') +
          `</svg>`
        : `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24">` +
          `<path d="M5.08 11.09l8.83 8.83L12.83 21H8a2 2 0 0 1-1.42-.59l-4-4a2 2 0 0 1 0-2.82z" fill="#f4a6b4"/>` +
          outline('M21 21H8a2 2 0 0 1-1.42-.587l-3.994-3.999a2 2 0 0 1 0-2.828l10-10a2 2 0 0 1 2.829 0l5.999 6a2 2 0 0 1 0 2.828L12.834 21') +
          outline('m5.082 11.09 8.828 8.828') +
          `</svg>`;
    const hot = brush === 'paint' ? '3 23' : '5 22';
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hot}, text`;
  }, [brush, brushColor]);

  const applyBrush = (mode: 'paint' | 'erase') => {
    const ta = textareaRef.current;
    if (!ta || ta.selectionStart === ta.selectionEnd) return false;
    if (mode === 'paint') onApplyHighlight(ta.selectionStart, ta.selectionEnd);
    else onClearHighlight(ta.selectionStart, ta.selectionEnd);
    ta.setSelectionRange(ta.selectionEnd, ta.selectionEnd);
    return true;
  };

  const toggleBrush = (mode: 'paint' | 'erase') => {
    if (brush === mode) {
      setBrush(null);
      return;
    }
    // Lo que ya estuviera seleccionado se resalta (o limpia) al momento
    applyBrush(mode);
    setBrush(mode);
    onNotify(mode === 'paint' ? t.editor.selectTextToHighlight : t.editor.selectTextToClear);
    // En el móvil o la tableta se pinta con el dedo: sin foco, para que no salga el teclado
    if (!isPhone() && !isTablet()) textareaRef.current?.focus();
  };

  // Móvil y tableta: tocar la hoja solo coloca el cursor o selecciona (inputMode
  // «none», sin teclado); el teclado se abre y se cierra con su botón de la barra de abajo
  const touchUi = isPhone() || isTablet();
  const [keyboardOn, setKeyboardOn] = useState(false);
  // Alto visible sin teclado, medido justo antes de abrirlo
  const keyboardBaseRef = useRef(0);
  const toggleKeyboard = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    const next = !keyboardOn;
    const { selectionStart, selectionEnd, selectionDirection } = ta;
    if (next) keyboardBaseRef.current = window.visualViewport?.height ?? window.innerHeight;
    window.dispatchEvent(new Event('gs-chrome-quiet'));
    ta.inputMode = next ? 'text' : 'none';
    setKeyboardOn(next);
    // Android solo enseña u oculta el teclado al volver a enfocar; el cursor se conserva
    ta.blur();
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(selectionStart, selectionEnd, selectionDirection ?? undefined);
  };
  // Si se cierra el teclado con el gesto atrás, el botón vuelve a «apagado». Se compara
  // con el alto visible de antes de abrirlo (no con window.innerHeight: en Android la
  // ventana también encoge con el teclado, un instante después, y parecería cerrado).
  // Solo cuenta si de verdad encogió y luego recupera ese alto; al girar el móvil se
  // vuelve a medir, y recoger las barras no cambia el alto visible
  useEffect(() => {
    const vv = window.visualViewport;
    if (!touchUi || !keyboardOn || !vv) return;
    let full = keyboardBaseRef.current || vv.height;
    let shrunk = false;
    const onResize = () => {
      if (vv.height < full - 120) shrunk = true;
      else if (shrunk && vv.height > full - 60) {
        if (textareaRef.current) textareaRef.current.inputMode = 'none';
        setKeyboardOn(false);
      }
    };
    const onRotate = () => {
      shrunk = false;
      full = 0;
      // Tras girar, el alto sin teclado es el mayor que se vea a partir de ahora
      const track = () => {
        full = Math.max(full, vv.height);
      };
      vv.addEventListener('resize', track);
      window.setTimeout(() => vv.removeEventListener('resize', track), 1500);
      track();
    };
    vv.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onRotate);
    return () => {
      vv.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onRotate);
    };
  }, [touchUi, keyboardOn]);

  // Pincel táctil (móvil y tableta): resalta o borra por donde pasa el dedo, en directo
  const brushApplyRef = useRef({ onApplyHighlight, onClearHighlight });
  brushApplyRef.current = { onApplyHighlight, onClearHighlight };
  useEffect(() => {
    const ta = textareaRef.current;
    const backdrop = backdropRef.current;
    const scroller = scrollerRef.current;
    if (!brush || !ta || !backdrop || !scroller || (!isPhone() && !isTablet())) return;

    const offsetAt = (x: number, y: number) => textOffsetAt(ta, backdrop, x, y);

    let anchor: number | null = null;
    let lastX = 0;
    let lastY = 0;
    let raf = 0;

    const paintTo = (x: number, y: number) => {
      if (anchor === null) return;
      const cur = offsetAt(x, y);
      if (cur === null || cur === anchor) return;
      const s = Math.min(anchor, cur);
      const e = Math.max(anchor, cur);
      if (brush === 'paint') brushApplyRef.current.onApplyHighlight(s, e);
      else brushApplyRef.current.onClearHighlight(s, e);
    };

    // Cerca del borde superior o inferior el guion se desplaza solo y el trazo sigue
    const EDGE = 56;
    const autoscroll = () => {
      raf = 0;
      if (anchor === null) return;
      const box = scroller.getBoundingClientRect();
      let dy = 0;
      if (lastY < box.top + EDGE) dy = -Math.ceil((box.top + EDGE - lastY) / 4);
      else if (lastY > box.bottom - EDGE) dy = Math.ceil((lastY - (box.bottom - EDGE)) / 4);
      if (dy === 0) return;
      const before = scroller.scrollTop;
      scroller.scrollTop += dy;
      if (scroller.scrollTop !== before) paintTo(lastX, lastY);
      raf = requestAnimationFrame(autoscroll);
    };

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        anchor = null;
        return;
      }
      const t0 = e.touches[0];
      const at = offsetAt(t0.clientX, t0.clientY);
      if (at === null) return;
      e.preventDefault();
      anchor = at;
      lastX = t0.clientX;
      lastY = t0.clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (anchor === null) return;
      if (e.touches.length !== 1) {
        anchor = null;
        return;
      }
      e.preventDefault();
      lastX = e.touches[0].clientX;
      lastY = e.touches[0].clientY;
      paintTo(lastX, lastY);
      if (!raf) raf = requestAnimationFrame(autoscroll);
    };
    const onEnd = () => {
      anchor = null;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    };

    ta.classList.add('gs-brush-on');
    ta.addEventListener('touchstart', onStart, { passive: false });
    ta.addEventListener('touchmove', onMove, { passive: false });
    ta.addEventListener('touchend', onEnd);
    ta.addEventListener('touchcancel', onEnd);
    return () => {
      onEnd();
      ta.classList.remove('gs-brush-on');
      ta.removeEventListener('touchstart', onStart);
      ta.removeEventListener('touchmove', onMove);
      ta.removeEventListener('touchend', onEnd);
      ta.removeEventListener('touchcancel', onEnd);
    };
  }, [brush]);

  useEffect(() => {
    if (!brush) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setBrush(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [brush]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = textareaRef.current ?? e.currentTarget;

    // Undo / Redo pauses structural normalization
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) {
      normSuspendedUntilRef.current = Date.now() + 3000;
      if (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z')) {
        e.preventDefault();
        onRedo();
      } else {
        e.preventDefault();
        onUndo();
      }
      return;
    }

    // Spanish apostrophe composition: a' -> á, n' -> ñ
    if (e.key === "'" && !e.ctrlKey && !e.metaKey && !e.altKey && !highlightFilter) {
      if (ta.selectionStart === ta.selectionEnd && ta.selectionStart > 0) {
        const pos = ta.selectionStart;
        const prevChar = text[pos - 1];
        const composed = SPANISH_COMPOSE_MAP[prevChar];
        if (composed) {
          e.preventDefault();
          const nextText = text.slice(0, pos - 1) + composed + text.slice(pos);
          onChangeText(nextText, true);
          requestAnimationFrame(() => {
            ta.setSelectionRange(pos, pos);
          });
          return;
        }
      }
    }

    // Autocomplete keyboard navigation
    if (acItems.length > 0) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setAcItems([]);
        return;
      }
      if (e.key === 'Tab') {
        e.preventDefault();
        acceptAutocomplete();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setAcNavigated(true);
        setAcIndex((prev) => (prev + 1) % acItems.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setAcNavigated(true);
        setAcIndex((prev) => (prev - 1 + acItems.length) % acItems.length);
        return;
      }
      if (e.key === 'Enter') {
        if (acNavigated) {
          e.preventDefault();
          acceptAutocomplete();
          return;
        }
        setAcItems([]);
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home' || e.key === 'End') {
        setAcItems([]);
      }
    }

    // Tab / Shift+Tab cycles element type
    if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      if (!highlightFilter) {
        cycleElementType(e.shiftKey ? -1 : 1);
      }
      return;
    }

    // Format shortcuts Ctrl+1..8
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
      const idx = ['1', '2', '3', '4', '5', '6', '7', '8'].indexOf(e.key);
      if (idx >= 0) {
        e.preventDefault();
        const order: EditableElementType[] = [
          'ACTION',
          'SCENE',
          'CHARACTER',
          'DIALOGUE',
          'PARENTHETICAL',
          'TRANSITION',
          'ACT',
          'SEQ',
        ];
        applyElementType(order[idx]);
      }
    }
  };

  // Highlighted chunks for filtered reading mode
  const filteredChunks = useMemo(() => {
    if (!highlightFilter) return [];
    const ranges = highlights.ranges
      .filter((r) => r.category === highlightFilter)
      .sort((a, b) => a.start - b.start);
    return ranges.map((r) => ({
      ...r,
      content: text.slice(r.start, r.end),
    }));
  }, [highlightFilter, highlights.ranges, text]);

  const handleCopyFiltered = async () => {
    if (!filteredChunks.length) return;
    const joined = filteredChunks.map((c) => c.content).join('\n');
    try {
      await navigator.clipboard.writeText(joined);
      onNotify(t.editor.copiedFragments(filteredChunks.length));
    } catch {
      onNotify(t.editor.copyFailed);
    }
  };

  // Render backdrop spans with element colors + highlight range backgrounds
  const renderedBackdrop = useMemo(() => {
    const activeRanges: HighlightRange[] = highlights.ranges.filter(
      (r) => r.category in highlights.categories
    );
    const lines = text.split('\n');

    return lines.map((line, lineIdx) => {
      const meta = classified[lineIdx];
      const lineStart = meta?.start ?? 0;
      const lineEnd = meta?.end ?? lineStart + line.length;
      const cls = meta?.cls ?? 'ACTION';

      const color = cls !== 'BLANK' ? colorMap[cls] : null;
      // Mismo aspecto que la página impresa (look.ts): negrita solo en actos,
      // secuencias y escenas; sin cursivas
      const look = cls !== 'BLANK' ? SCRIPT_LOOK[cls] : undefined;
      const isBold = Boolean(look?.bold);
      const isItalic = Boolean(look?.italic);
      // Sangría o centrado y cortes de fila, iguales que en el textarea
      const lineLayout = layout.lines[lineIdx] ?? { pad: 0, breaks: [] };
      const breaks = new Set(lineLayout.breaks);
      const withBreaks = (from: number, to: number, wrap: (s: string, key: number) => React.ReactNode) => {
        const out: React.ReactNode[] = [];
        let s = from;
        for (const b of [...lineLayout.breaks.filter((b) => b > from && b < to), to]) {
          if (breaks.has(s) && s > 0) out.push(<br key={`br${s}`} />);
          if (b > s) out.push(wrap(line.slice(s, b), s));
          s = b;
        }
        return out;
      };

      // Gather highlights and spelling errors overlapping this line
      const overlapping = activeRanges
        .filter((r) => r.end > lineStart && r.start < lineEnd)
        .map((r) => ({
          category: r.category,
          s: Math.max(r.start, lineStart) - lineStart,
          e: Math.min(r.end, lineEnd) - lineStart,
        }));

      const lineSpellErrors =
        spellEnabled && spellReady
          ? spellingErrors
              .map((err, errIdx) => ({ err, errIdx }))
              .filter(({ err }) => err.end > lineStart && err.start < lineEnd)
              .map(({ err, errIdx }) => ({
                s: Math.max(err.start, lineStart) - lineStart,
                e: Math.min(err.end, lineEnd) - lineStart,
                errIdx,
                isHovered: err.start === hoveredErrorStart && err.end === hoveredErrorEnd,
              }))
          : [];

      const style: React.CSSProperties = {
        color: color ?? paper.text,
        fontWeight: isBold ? 700 : 400,
        fontStyle: isItalic ? 'italic' : 'normal',
        paddingLeft: `${lineLayout.pad}ch`,
        whiteSpace: 'pre',
        // Raya al margen: esta línea tiene un comentario
        boxShadow: noted?.has(lineStart) ? '-5px 0 0 -1px rgb(245, 212, 9)' : undefined,
      };

      if (overlapping.length === 0 && lineSpellErrors.length === 0) {
        return (
          <div key={lineIdx} style={style}>
            {line ? withBreaks(0, line.length, (t, k) => <React.Fragment key={k}>{t}</React.Fragment>) : '\u200b'}
          </div>
        );
      }

      // Sweep segments for accurate multi-highlight + wavy spell underline painting
      const points = new Set<number>([0, line.length, ...lineLayout.breaks]);
      for (const h of overlapping) {
        points.add(h.s);
        points.add(h.e);
      }
      for (const sp of lineSpellErrors) {
        points.add(sp.s);
        points.add(sp.e);
      }
      const sorted = Array.from(points).sort((a, b) => a - b);
      const segments: React.ReactNode[] = [];
      for (let i = 0; i < sorted.length - 1; i++) {
        const s = sorted[i];
        const e = sorted[i + 1];
        if (e <= s) continue;
        const covering = overlapping.filter((h) => h.s <= s && h.e >= e);
        const top = covering[covering.length - 1];
        const spellMatch = lineSpellErrors.find((sp) => sp.s <= s && sp.e >= e);
        const isMisspelled = Boolean(spellMatch);

        if (breaks.has(s)) segments.push(<br key={`br${s}`} />);
        if (top || isMisspelled) {
          const hex = top ? highlights.categories[top.category] ?? '#FFF1A8' : null;
          const hoveredTint = spellMatch?.isHovered
            ? isDarkPaper
              ? 'rgba(248, 113, 113, 0.24)'
              : 'rgba(239, 68, 68, 0.16)'
            : 'transparent';
          segments.push(
            <mark
              key={s}
              data-spell-idx={spellMatch ? spellMatch.errIdx : undefined}
              style={{
                backgroundColor: hex
                  ? hexToRgba(hex, isDarkPaper ? 0.36 : 0.5)
                  : hoveredTint,
                color: 'inherit',
                borderRadius: hex || spellMatch?.isHovered ? '2px' : undefined,
                textDecorationLine: isMisspelled ? 'underline' : 'none',
                textDecorationStyle: isMisspelled ? 'wavy' : undefined,
                textDecorationColor: isMisspelled
                  ? isDarkPaper
                    ? '#f87171'
                    : '#dc2626'
                  : undefined,
                textDecorationThickness: isMisspelled ? '1.5px' : undefined,
                textUnderlineOffset: isMisspelled ? '2px' : undefined,
              }}
            >
              {line.slice(s, e)}
            </mark>
          );
        } else {
          segments.push(<React.Fragment key={s}>{line.slice(s, e)}</React.Fragment>);
        }
      }

      return (
        <div key={lineIdx} style={style}>
          {segments}
        </div>
      );
    });
  }, [
    text,
    classified,
    layout,
    highlights,
    noted,
    colorMap,
    paper.text,
    isDarkPaper,
    spellEnabled,
    spellReady,
    spellingErrors,
    hoveredErrorStart,
    hoveredErrorEnd,
  ]);

  const scaledFontSize = Math.round((16 * zoom) / 100);
  // La hoja de escritura es una página: 85 columnas (15 de margen, 60 de texto, 10 de
  // margen). El zoom la agranda o la achica; si no cabe en el ancho disponible (el
  // móvil), se achica entera, sin recolocar nada. Courier: cada carácter mide 0,6 em
  const [sheetRoom, setSheetRoom] = useState(0);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const cs = getComputedStyle(el);
      setSheetRoom(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, [printPreview, highlightFilter]);
  // Al 100 % la página cabe en el ancho (en el móvil, más pequeña); el zoom la agranda
  // a partir de ahí, con desplazamiento lateral si hace falta
  const fitFontPx = sheetRoom > 0 ? Math.min(16, sheetRoom / (PAGE_COLS * 0.6)) : 16;
  const editorFontPx = (fitFontPx * zoom) / 100;
  const pageCols = { paddingLeft: `${LEFT_COLS}ch`, paddingRight: `${RIGHT_COLS}ch` };

  const spellcheckButton = (drop: 'up' | 'down') => (
    <SpellcheckPopover
      drop={drop}
      enabled={spellEnabled}
      loading={spellLoading}
      primaryLang={spellLang}
      extraLangs={spellExtraLangs}
      errors={spellingErrors}
      context={spellContext}
      onJumpToError={jumpToSpellError}
      onReplaceError={replaceSpellError}
      onIgnoreWord={onIgnoreWord}
      onAddPersonalWord={onAddPersonalWord}
      onOpenSettings={onOpenSpellcheck}
    />
  );

  return (
    <div className="flex-1 min-w-0 flex flex-col h-full min-h-0">
      {/* Top format toolbar */}
      <div className="gs-glass-toolbar border-b px-2.5 py-1.5 flex items-center gap-1 overflow-x-auto shrink-0">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo || Boolean(highlightFilter)}
          title={`${t.common.undo} (Ctrl+Z)`}
          aria-label={t.common.undo}
          className="gs-press h-8 px-2 rounded-md text-xs font-medium inline-flex items-center gap-1 text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Undo2 className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{t.common.undo}</span>
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo || Boolean(highlightFilter)}
          title={`${t.common.redo} (Ctrl+Y)`}
          aria-label={t.common.redo}
          className="gs-press h-8 px-2 rounded-md text-xs font-medium inline-flex items-center gap-1 text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Redo2 className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{t.common.redo}</span>
        </button>

        <div className="w-px h-5 bg-[var(--gs-border)] mx-1.5 shrink-0" />

        {/* En el móvil, todos los formatos en un solo botón con menú */}
        {isPhone() && (
          <FormatMenuButton
            disabled={Boolean(highlightFilter) || printPreview}
            options={FORMAT_BUTTONS.map<FormatOption>(({ element }) => ({
              id: element,
              label: t.editor.formatLabels[element],
              onSelect: () => applyElementType(element),
            })).concat({
              id: 'person',
              label: `${t.people.card}…`,
              onSelect: () => {
                const ta = textareaRef.current;
                if (!ta || !onOpenPerson(ta.selectionStart, null, true)) onNotify(t.people.nobody);
              },
            })}
          />
        )}
        {!isPhone() && FORMAT_BUTTONS.map(({ element, shortcut }) => {
          const label = t.editor.formatLabels[element];
          return (
            <button
              key={element}
              type="button"
              disabled={Boolean(highlightFilter) || printPreview}
              onClick={() => applyElementType(element)}
              title={t.editor.formatTooltip(label, shortcut)}
              className="gs-press h-8 px-2.5 rounded-md text-xs font-medium text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none whitespace-nowrap shrink-0 cursor-pointer"
            >
              {label}
            </button>
          );
        })}

        {isPhone() && spellcheckButton('down')}

        <div className="flex-1 min-w-2" />

        <SaveVersionButton fileName={openFileName} onClick={onSaveVersion} />
        <button
          type="button"
          onClick={() => setPrintPreview((p) => !p)}
          title={printPreview ? t.editor.backToEditorTitle : t.editor.printPreviewTitle}
          className={`gs-press h-8 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
            printPreview
              ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 shadow-sm'
              : 'text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10'
          }`}
        >
          {printPreview ? (
            <>
              <PenLine className="w-3.5 h-3.5" />
              <span>{t.editor.backToEditor}</span>
            </>
          ) : (
            <>
              <Printer className="w-3.5 h-3.5" />
              <span>{t.editor.printPreview}</span>
            </>
          )}
        </button>
      </div>

      {/* Main writing canvas */}
      <div
        ref={scrollerRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-auto px-4 md:px-10 py-6 flex relative"
        onScroll={() => spellHover.closeMenu()}
      >
        {printPreview ? (
          <PrintPreview
            key="print-preview"
            text={text}
            highlights={highlights}
            zoom={zoom}
            paper={paper}
            colorMap={colorMap}
            darkPaper={isDarkPaper}
          />
        ) : highlightFilter ? (
          <div
            key={`filter-${highlightFilter}`}
            className="gs-paper-surface gs-sheet-swap w-full max-w-[860px] mx-auto h-fit min-h-[640px] rounded-sm px-10 md:px-16 py-12 mb-10"
            style={{
              backgroundColor: paper.bg,
              color: paper.text,
              borderColor: paper.border,
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-6 border-b border-current/15">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-3.5 h-3.5 rounded-sm border border-black/25 shrink-0"
                  style={{
                    backgroundColor: highlights.categories[highlightFilter] ?? '#FFF1A8',
                  }}
                />
                <span className="text-sm font-semibold">
                  {t.editor.readingMode(highlightFilter, filteredChunks.length)}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyFiltered}
                  className="h-8 px-3 rounded-md border border-current/20 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-black/5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>{t.editor.copyFragments}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetHighlightFilter(null)}
                  className="h-8 px-3 rounded-md bg-neutral-900 text-white text-xs font-medium hover:opacity-90 cursor-pointer"
                >
                  {t.editor.showAll}
                </button>
              </div>
            </div>
            <div
              className="font-script flex flex-col gap-4 whitespace-pre-wrap"
              style={{ fontSize: `${scaledFontSize}px`, lineHeight: 1.6 }}
            >
              {filteredChunks.map((chunk, i) => (
                <div
                  key={`${chunk.start}-${i}`}
                  className="rounded px-3 py-2"
                  style={{
                    backgroundColor: hexToRgba(
                      highlights.categories[highlightFilter] ?? '#FFF1A8',
                      isDarkPaper ? 0.34 : 0.45
                    ),
                  }}
                >
                  {chunk.content}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div
            key="editor-sheet"
            className="gs-sheet-swap font-script mx-auto h-fit min-h-[560px] shrink-0 relative"
            style={{ width: `${PAGE_COLS}ch`, fontSize: `${editorFontPx}px` }}
          >
            <div
              data-gs-paper-target="true"
              className="gs-paper-surface relative w-full min-h-[560px] rounded-sm overflow-visible"
              style={{
                backgroundColor: paper.bg,
                color: paper.text,
                borderColor: paper.border,
              }}
            >
              {/* Synchronized formatted backdrop */}
              <div
                ref={backdropRef}
                aria-hidden="true"
                className="gs-editor-layer absolute inset-0 pt-12 pb-32 pointer-events-none select-none"
                style={{ fontSize: `${editorFontPx}px`, ...pageCols }}
              >
                {Children.map(renderedBackdrop, (row, i) =>
                  numbers[i] && isValidElement<Record<string, unknown>>(row)
                    ? cloneElement(row, { 'data-scene': numbers[i] })
                    : row
                )}
              </div>

              {/* Native textarea overlay — the content height drives the parchment */}
              <textarea
                ref={bindTextarea}
                wrap="off"
                inputMode={touchUi ? (keyboardOn ? 'text' : 'none') : undefined}
                onChange={(e) => {
                  if (composingRef.current) return;
                  applyDisplayEdit(e.currentTarget);
                }}
                onCompositionStart={() => {
                  composingRef.current = true;
                }}
                onCompositionEnd={(e) => {
                  composingRef.current = false;
                  applyDisplayEdit(e.currentTarget);
                }}
                onCopy={(e) => handleCopy(e, false)}
                onCut={(e) => handleCopy(e, true)}
                onKeyDown={(e) => {
                  backKeyRef.current = e.key === 'Backspace';
                  handleKeyDown(e);
                }}
                onKeyUp={() => {
                  const ta = textareaRef.current;
                  if (!ta) return;
                  syncActiveLine(ta);
                  scheduleCaretReveal(ta);
                }}
                onClick={() => {
                  const ta = textareaRef.current;
                  if (!ta) return;
                  syncActiveLine(ta);
                  scheduleCaretReveal(ta);
                }}
                onSelect={() => {
                  const ta = textareaRef.current;
                  if (!ta) return;
                  syncActiveLine(ta);
                  scheduleCaretReveal(ta);
                }}
                onFocus={() => {
                  const ta = textareaRef.current;
                  if (!ta) return;
                  syncActiveLine(ta);
                  scheduleCaretReveal(ta);
                }}
                onBlur={() => setActiveLineIdx(-1)}
                onMouseUp={() => brush && applyBrush(brush)}
                onMouseMove={(e) => spellHover.handleMouseMove(e.clientX, e.clientY)}
                onMouseLeave={spellHover.handleMouseLeave}
                onContextMenu={(e) => {
                  const [ta, backdrop] = [textareaRef.current, backdropRef.current];
                  // En el móvil, mantener pulsado sirve para seleccionar: la ficha está en «Formato»
                  const at = ta && backdrop && !isPhone() && !isTablet() ? textOffsetAt(ta, backdrop, e.clientX, e.clientY) : null;
                  if (at !== null && onOpenPerson(at, { left: e.clientX, top: e.clientY - 8, bottom: e.clientY + 8 })) {
                    e.preventDefault();
                    spellHover.closeMenu();
                  } else spellHover.handleContextMenu(e);
                }}
                spellCheck={spellEnabled && !spellReady}
                lang={getSpellLanguageMeta(spellLang).bcp47}
                autoCorrect="off"
                autoCapitalize="off"
                aria-label={t.editor.ariaLabel}
                placeholder={t.editor.placeholder}
                className="gs-editor-layer relative z-10 block w-full min-h-[560px] py-12 pb-32 bg-transparent resize-none outline-none overflow-hidden"
                style={{
                  ...pageCols,
                  whiteSpace: 'pre',
                  color: 'transparent',
                  caretColor: paper.text,
                  fontSize: `${editorFontPx}px`,
                  cursor: brushCursor,
                }}
              />
            </div>

            {/* Autocomplete popover */}
            {acItems.length > 0 && (
              <div className="gs-glass-popover gs-pop-up absolute left-10 bottom-3 z-30 rounded-xl p-1.5 min-w-[240px] max-w-[320px]">
                <div className="px-2 py-1 text-[11px] font-medium text-[var(--gs-muted)]">
                  {t.editor.autocompleteHint}
                </div>
                {acItems.map((item, idx) => (
                  <button
                    key={`${item.kind}-${item.name}`}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      acceptAutocomplete(item);
                    }}
                    style={{ animationDelay: `${idx * 20}ms` }}
                    className={`gs-menu-item gs-press w-full text-left px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-3 cursor-pointer ${
                      idx === acIndex
                        ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                        : 'text-[var(--gs-text)] hover:bg-black/6 dark:hover:bg-white/10'
                    }`}
                  >
                    <span className="font-semibold truncate">{item.name}</span>
                    <span className="text-[11px] opacity-70 shrink-0">
                      {item.kind === 'character' ? t.editor.kindCharacter : t.editor.kindLocation}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom highlight bar */}
      <div className="gs-glass-toolbar border-t px-3 py-1.5 flex items-center flex-wrap gap-2 shrink-0">
        <div className="gs-cat-picker flex items-center gap-1.5">
          <span
            className="w-3.5 h-3.5 rounded-sm border border-black/25 shrink-0"
            style={{
              backgroundColor: highlights.categories[activeHighlight] ?? '#FFF1A8',
            }}
          />
          <select
            value={activeHighlight}
            onChange={(e) => onChangeActiveHighlight(e.target.value)}
            aria-label={t.editor.highlightCatAria}
            className="h-8 px-2.5 rounded-md bg-black/5 dark:bg-white/8 border border-[var(--gs-border)] text-xs font-medium text-[var(--gs-text)] focus:outline-none cursor-pointer"
          >
            {categoryNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleBrush('paint')}
          title={t.editor.highlightTooltip}
          aria-label={t.editor.highlight}
          aria-pressed={brush === 'paint'}
          className={`gs-press h-8 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 text-[var(--gs-text)] whitespace-nowrap shrink-0 cursor-pointer ${
            brush === 'paint' ? 'bg-black/12 dark:bg-white/16 ring-1 ring-[var(--gs-border)] font-semibold' : 'hover:bg-black/8 dark:hover:bg-white/10'
          }`}
        >
          <Highlighter className="w-3.5 h-3.5" />
          <span className="gs-hide-phone">{t.editor.highlight}</span>
        </button>

        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => toggleBrush('erase')}
          title={t.editor.clearHighlightTooltip}
          aria-label={t.editor.clearHighlight}
          aria-pressed={brush === 'erase'}
          className={`gs-press h-8 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 text-[var(--gs-text)] whitespace-nowrap shrink-0 cursor-pointer ${
            brush === 'erase' ? 'bg-black/12 dark:bg-white/16 ring-1 ring-[var(--gs-border)] font-semibold' : 'hover:bg-black/8 dark:hover:bg-white/10'
          }`}
        >
          <Eraser className="w-3.5 h-3.5" />
          <span className="gs-hide-phone">{t.editor.clearHighlight}</span>
        </button>

        {/* Filter dropdown */}
        <div className="relative" ref={filterMenuRef}>
          <button
            type="button"
            onClick={() => setFilterOpen((o) => !o)}
            aria-label={highlightFilter ? t.editor.onlyCat(highlightFilter) : t.editor.view}
            className="gs-press h-8 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span className="gs-hide-phone">{highlightFilter ? t.editor.onlyCat(highlightFilter) : t.editor.view}</span>
            <ChevronDown
              className={`gs-hide-phone w-3 h-3 opacity-60 transition-transform duration-200 ${
                filterOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {filterOpen && (
            <div className="gs-glass-popover gs-pop-up absolute bottom-full left-0 mb-2 min-w-[208px] rounded-xl p-1.5 z-40">
              <div className="px-2.5 py-1 text-[11px] font-semibold text-[var(--gs-muted)]">
                {t.editor.viewOnly}
              </div>
              {categoryNames.map((name, idx) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => {
                    onSetHighlightFilter(name);
                    setFilterOpen(false);
                  }}
                  style={{ animationDelay: `${idx * 24}ms` }}
                  className="gs-menu-item gs-press w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 hover:translate-x-0.5 flex items-center gap-2 cursor-pointer"
                >
                  <span
                    className="w-3 h-3 rounded-sm border border-black/25 shrink-0"
                    style={{ backgroundColor: highlights.categories[name] }}
                  />
                  <span className="flex-1 truncate">{name}</span>
                  {highlightFilter === name && <span className="gs-check-pop text-[11px]">✓</span>}
                </button>
              ))}
              <div className="my-1 border-t border-[var(--gs-border)]" />
              <button
                type="button"
                onClick={() => {
                  onSetHighlightFilter(null);
                  setFilterOpen(false);
                }}
                className="gs-press w-full text-left px-2.5 py-1.5 rounded-lg text-xs text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 hover:translate-x-0.5 flex items-center justify-between cursor-pointer"
              >
                <span>{t.editor.showAll}</span>
                {!highlightFilter && <span className="gs-check-pop text-[11px]">✓</span>}
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => onSetHighlightFilter(null)}
          title={t.editor.showAllTooltip}
          aria-label={t.editor.showAllTooltip}
          className="gs-hide-phone gs-press h-8 px-2.5 rounded-md text-xs font-medium text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {t.common.all}
        </button>

        <button
          type="button"
          onClick={onOpenManageHighlights}
          title={t.editor.manageCatsTitle}
          aria-label={t.editor.manageCatsAria}
          className="gs-press group h-8 w-8 rounded-md flex items-center justify-center text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 shrink-0 cursor-pointer"
        >
          <Settings2 className="w-3.5 h-3.5 transition-transform duration-300 group-hover:rotate-45" />
        </button>

        {touchUi && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={toggleKeyboard}
            title={keyboardOn ? t.editor.hideKeyboard : t.editor.showKeyboard}
            aria-label={keyboardOn ? t.editor.hideKeyboard : t.editor.showKeyboard}
            aria-pressed={keyboardOn}
            className={`gs-press h-8 w-8 rounded-md flex items-center justify-center text-[var(--gs-text)] shrink-0 cursor-pointer ${
              keyboardOn ? 'bg-black/12 dark:bg-white/16 ring-1 ring-[var(--gs-border)]' : 'hover:bg-black/8 dark:hover:bg-white/10'
            }`}
          >
            {keyboardOn ? <KeyboardOff className="w-3.5 h-3.5" /> : <Keyboard className="w-3.5 h-3.5" />}
          </button>
        )}

        <div className="flex-1 min-w-2" />

        {/* En el móvil el corrector va arriba, junto a «Formato» */}
        {!isPhone() && spellcheckButton('up')}

        <span className="gs-hide-phone w-px h-4 bg-[var(--gs-border)] shrink-0" />

        {/* Live counts (en el móvil, dentro del botón del ábaco) */}
        <span className="gs-hide-phone text-xs text-[var(--gs-muted)] tabular-nums whitespace-nowrap">
          {t.editor.counts(words, pages.toFixed(1), paragraphs, lineCount, text.length)}
        </span>
        <div className="gs-only-phone relative" ref={countsRef}>
          <button
            type="button"
            onClick={() => setCountsOpen((o) => !o)}
            aria-label={t.editor.counts(words, pages.toFixed(1), paragraphs, lineCount, text.length)}
            aria-expanded={countsOpen}
            className={`gs-press h-8 w-8 rounded-md flex items-center justify-center text-[var(--gs-text)] shrink-0 cursor-pointer ${
              countsOpen ? 'bg-black/12 dark:bg-white/16' : 'hover:bg-black/8 dark:hover:bg-white/10'
            }`}
          >
            <AbacusIcon className="w-4 h-4" />
          </button>
          {countsOpen && (
            <div role="dialog" aria-label="Recuento" className="gs-glass-popover gs-pop-up absolute bottom-full right-0 mb-2 min-w-[200px] rounded-xl p-2 z-40">
              {t.editor
                .counts(words, pages.toFixed(1), paragraphs, lineCount, text.length)
                .split(' · ')
                .map((row) => {
                  const [n, ...label] = row.split(' ');
                  return (
                    <div key={row} className="flex items-baseline justify-between gap-6 px-2 py-1.5 text-sm text-[var(--gs-text)]">
                      <span className="capitalize">{label.join(' ')}</span>
                      <span className="font-semibold tabular-nums">{n}</span>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>

      {spellHover.target && (
        <SpellHoverMenu
          error={spellHover.target.error}
          anchorRect={spellHover.target.rect}
          primaryLang={spellLang}
          extraLangs={spellExtraLangs}
          context={spellContext}
          onReplace={replaceSpellError}
          onIgnore={onIgnoreWord}
          onAddPersonal={onAddPersonalWord}
          onOpenSettings={onOpenSpellcheck}
          onClose={spellHover.closeMenu}
          onPointerEnter={spellHover.handleMenuPointerEnter}
          onPointerLeave={spellHover.handleMenuPointerLeave}
        />
      )}
    </div>
  );
}
