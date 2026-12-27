import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EyeOff, Languages, Plus } from 'lucide-react';
import {
  getSpellLanguageMeta,
  getSuggestions,
  type SpellCheckContext,
} from '../lib/spellEngine';
import { useI18n } from '../contexts/I18nContext';
import type { SpellLanguage, SpellingError } from '../types/guion';

export interface HoveredSpellTarget {
  error: SpellingError;
  rect: DOMRect;
}

/**
 * Finds the misspelled backdrop span under a viewport pointer coordinate.
 * Uses getClientRects() so wrapped words and right-aligned transitions match accurately.
 */
export function hitTestSpellSpan(
  backdrop: HTMLElement | null,
  clientX: number,
  clientY: number,
  errors: SpellingError[]
): HoveredSpellTarget | null {
  if (!backdrop || errors.length === 0) return null;

  const containerRect = backdrop.getBoundingClientRect();
  if (
    clientX < containerRect.left - 4 ||
    clientX > containerRect.right + 4 ||
    clientY < containerRect.top - 4 ||
    clientY > containerRect.bottom + 4
  ) {
    return null;
  }

  const spans = backdrop.querySelectorAll<HTMLElement>('[data-spell-idx]');
  for (let i = 0; i < spans.length; i++) {
    const el = spans[i];
    const outer = el.getBoundingClientRect();
    if (
      outer.width === 0 ||
      outer.height === 0 ||
      clientX < outer.left - 3 ||
      clientX > outer.right + 3 ||
      clientY < outer.top - 3 ||
      clientY > outer.bottom + 5
    ) {
      continue;
    }

    const rects = el.getClientRects();
    for (let r = 0; r < rects.length; r++) {
      const rect = rects[r];
      if (
        rect.width > 0 &&
        rect.height > 0 &&
        clientX >= rect.left - 3 &&
        clientX <= rect.right + 3 &&
        clientY >= rect.top - 3 &&
        clientY <= rect.bottom + 5
      ) {
        const idx = Number(el.dataset.spellIdx);
        if (Number.isInteger(idx) && errors[idx]) {
          return { error: errors[idx], rect };
        }
      }
    }
  }

  return null;
}

interface SpellHoverMenuProps {
  error: SpellingError;
  anchorRect: DOMRect;
  primaryLang: SpellLanguage;
  extraLangs: SpellLanguage[];
  context: SpellCheckContext;
  onReplace: (error: SpellingError, replacement: string) => void;
  onIgnore: (word: string) => void;
  onAddPersonal: (word: string) => void;
  onOpenSettings: () => void;
  onClose: () => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}

const MENU_WIDTH = 264;
const VIEWPORT_PAD = 12;
const ANCHOR_GAP = 6;

export function SpellHoverMenu({
  error,
  anchorRect,
  primaryLang,
  extraLangs,
  context,
  onReplace,
  onIgnore,
  onAddPersonal,
  onOpenSettings,
  onClose,
  onPointerEnter,
  onPointerLeave,
}: SpellHoverMenuProps) {
  const { t } = useI18n();
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{
    left: number;
    top: number;
    placement: 'below' | 'above';
    originX: 'left' | 'right';
  }>(() => {
    const maxLeft = Math.max(VIEWPORT_PAD, window.innerWidth - MENU_WIDTH - VIEWPORT_PAD);
    const left = Math.min(Math.max(VIEWPORT_PAD, anchorRect.left), maxLeft);
    const originX = anchorRect.left > maxLeft ? 'right' : 'left';
    const estHeight = 200;
    const fitsBelow = anchorRect.bottom + ANCHOR_GAP + estHeight <= window.innerHeight - VIEWPORT_PAD;
    return {
      left,
      top: fitsBelow
        ? anchorRect.bottom + ANCHOR_GAP
        : Math.max(VIEWPORT_PAD, anchorRect.top - ANCHOR_GAP - estHeight),
      placement: fitsBelow ? 'below' : 'above',
      originX,
    };
  });

  const meta = getSpellLanguageMeta(primaryLang);
  const extraCount = extraLangs.filter((l) => l !== primaryLang).length;
  const langTag = extraCount > 0 ? `${meta.shortLabel}+${extraCount}` : meta.shortLabel;

  const suggestions = useMemo(
    () => getSuggestions(error.word, context, 6),
    [error.word, context]
  );

  // Measure actual rendered height to position flush above or below without clipping
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const maxLeft = Math.max(VIEWPORT_PAD, window.innerWidth - rect.width - VIEWPORT_PAD);
    const left = Math.min(Math.max(VIEWPORT_PAD, anchorRect.left), maxLeft);
    const originX = anchorRect.left > maxLeft ? 'right' : 'left';

    const spaceBelow = window.innerHeight - anchorRect.bottom - VIEWPORT_PAD;
    const spaceAbove = anchorRect.top - VIEWPORT_PAD;
    const placement =
      spaceBelow >= rect.height + ANCHOR_GAP || spaceBelow >= spaceAbove ? 'below' : 'above';

    const rawTop =
      placement === 'below'
        ? anchorRect.bottom + ANCHOR_GAP
        : anchorRect.top - ANCHOR_GAP - rect.height;
    const maxTop = Math.max(VIEWPORT_PAD, window.innerHeight - rect.height - VIEWPORT_PAD);
    const top = Math.min(Math.max(VIEWPORT_PAD, rawTop), maxTop);

    setCoords({ left, top, placement, originX });
  }, [anchorRect, suggestions.length, error.word]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={menuRef}
      role="menu"
      aria-label={t.spell.menuLabel(error.word)}
      onMouseEnter={onPointerEnter}
      onMouseLeave={onPointerLeave}
      style={{
        position: 'fixed',
        left: `${coords.left}px`,
        top: `${coords.top}px`,
        width: `${MENU_WIDTH}px`,
        transformOrigin: `${coords.placement === 'below' ? 'top' : 'bottom'} ${coords.originX}`,
      }}
      className={`gs-glass-popover ${
        coords.placement === 'below' ? 'gs-pop' : 'gs-pop-up'
      } z-[70] rounded-xl p-2.5 flex flex-col gap-2 select-none`}
    >
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--gs-border)]">
        <span className="text-xs font-semibold text-red-700 dark:text-red-400 underline decoration-wavy decoration-red-500/80 truncate">
          {error.word}
        </span>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onClose();
            onOpenSettings();
          }}
          title={t.spell.configTooltip}
          className="gs-press h-6 px-1.5 rounded-md text-[10px] font-medium text-[var(--gs-muted)] hover:text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 inline-flex items-center gap-1 shrink-0 cursor-pointer"
        >
          <Languages className="w-3 h-3" />
          <span>{langTag}</span>
        </button>
      </div>

      {suggestions.length === 0 ? (
        <p className="text-[11px] text-[var(--gs-muted)] py-1 px-0.5">
          {t.spell.noSuggestionsShort}
        </p>
      ) : (
        <div className="flex flex-col gap-0.5">
          {suggestions.map((sug, i) => (
            <button
              key={sug}
              type="button"
              role="menuitem"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onReplace(error, sug);
                onClose();
              }}
              style={{ animationDelay: `${i * 18}ms` }}
              className="gs-menu-item gs-press w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium text-[var(--gs-text)] hover:bg-neutral-900 hover:text-white dark:hover:bg-neutral-100 dark:hover:text-neutral-900 cursor-pointer"
            >
              {sug}
            </button>
          ))}
        </div>
      )}

      <div className="pt-1.5 border-t border-[var(--gs-border)] grid grid-cols-2 gap-1.5">
        <button
          type="button"
          role="menuitem"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onIgnore(error.word);
            onClose();
          }}
          className="gs-press h-7 px-2 rounded-lg border border-[var(--gs-border)] text-[11px] font-medium text-[var(--gs-text)] hover:bg-black/6 dark:hover:bg-white/10 inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <EyeOff className="w-3 h-3" />
          <span>{t.spell.ignore}</span>
        </button>
        <button
          type="button"
          role="menuitem"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onAddPersonal(error.word);
            onClose();
          }}
          className="gs-press h-7 px-2 rounded-lg border border-[var(--gs-border)] text-[11px] font-medium text-[var(--gs-text)] hover:bg-black/6 dark:hover:bg-white/10 inline-flex items-center justify-center gap-1 cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          <span>{t.spell.dictShort}</span>
        </button>
      </div>
    </div>,
    document.body
  );
}
