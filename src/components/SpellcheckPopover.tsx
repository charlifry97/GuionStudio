import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import {
  SpellCheck,
  ChevronLeft,
  ChevronRight,
  Plus,
  EyeOff,
  Languages,
  Loader2,
  Check,
} from 'lucide-react';
import {
  getSpellLanguageMeta,
  getSuggestions,
  type SpellCheckContext,
} from '../lib/spellEngine';
import { useI18n } from '../contexts/I18nContext';
import type { SpellLanguage, SpellingError } from '../types/guion';

interface SpellcheckPopoverProps {
  enabled: boolean;
  loading: boolean;
  primaryLang: SpellLanguage;
  extraLangs: SpellLanguage[];
  errors: SpellingError[];
  context: SpellCheckContext;
  onJumpToError: (error: SpellingError) => void;
  onReplaceError: (error: SpellingError, replacement: string) => void;
  onIgnoreWord: (word: string) => void;
  onAddPersonalWord: (word: string) => void;
  onOpenSettings: () => void;
  /** Hacia dónde se abre el panel: arriba (barra de abajo) o abajo (barra de arriba, en el móvil) */
  drop?: 'up' | 'down';
}

export function SpellcheckPopover({
  enabled,
  loading,
  primaryLang,
  extraLangs,
  errors,
  context,
  onJumpToError,
  onReplaceError,
  onIgnoreWord,
  onAddPersonalWord,
  onOpenSettings,
  drop = 'up',
}: SpellcheckPopoverProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  // Abierto hacia abajo, el panel va fuera de la barra (que recorta lo que sobresale),
  // fijo bajo el botón
  const [downStyle, setDownStyle] = useState<CSSProperties>({});
  useLayoutEffect(() => {
    if (!open || drop !== 'down' || !containerRef.current) return;
    const r = containerRef.current.getBoundingClientRect();
    setDownStyle({
      top: r.bottom + 6,
      left: Math.max(8, Math.min(r.left, window.innerWidth - 300 - 8)),
      maxHeight: window.innerHeight - r.bottom - 16,
    });
  }, [open, drop]);
  const place = (node: ReactNode) => (drop === 'down' ? createPortal(node, document.body) : node);

  const meta = getSpellLanguageMeta(primaryLang);
  const extraCount = extraLangs.filter((l) => l !== primaryLang).length;
  const langTag = extraCount > 0 ? `${meta.shortLabel}+${extraCount}` : meta.shortLabel;

  const safeIdx = errors.length > 0 ? Math.min(idx, errors.length - 1) : 0;
  const currentError = errors[safeIdx] ?? null;

  const suggestions = useMemo(() => {
    if (!open || !currentError) return [];
    return getSuggestions(currentError.word, context, 6);
  }, [open, currentError, context]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      const t = e.target as Node;
      if (containerRef.current && !containerRef.current.contains(t) && !popRef.current?.contains(t)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [open]);

  const handleStep = (delta: -1 | 1) => {
    if (errors.length === 0) return;
    const nextIdx = (safeIdx + delta + errors.length) % errors.length;
    setIdx(nextIdx);
    onJumpToError(errors[nextIdx]);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          const nextOpen = !open;
          setOpen(nextOpen);
          if (nextOpen && errors.length > 0) {
            onJumpToError(errors[safeIdx]);
          }
        }}
        title={t.spell.buttonTooltip}
        className={`gs-press h-7 px-2 rounded-md text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
          !enabled
            ? 'text-[var(--gs-muted)] hover:bg-black/6 dark:hover:bg-white/8'
            : loading
              ? 'text-[var(--gs-muted)] hover:bg-black/6 dark:hover:bg-white/8'
              : errors.length > 0
                ? 'text-red-700 dark:text-red-400 bg-red-500/10 hover:bg-red-500/16'
                : 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10'
        }`}
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : !enabled ? (
          <SpellCheck className="w-3.5 h-3.5 opacity-60" />
        ) : errors.length > 0 ? (
          <SpellCheck className="w-3.5 h-3.5" />
        ) : (
          <Check className="w-3.5 h-3.5" />
        )}
        {/* En el móvil, solo el número de errores junto al icono */}
        {enabled && !loading && errors.length > 0 && (
          <span className="gs-only-phone tabular-nums">{errors.length}</span>
        )}
        <span className="gs-hide-phone tabular-nums">
          {!enabled
            ? t.spell.off
            : loading
              ? t.spell.loadingTag(langTag)
              : errors.length > 0
                ? `${errors.length} ${errors.length === 1 ? t.common.error : t.common.errors} · ${langTag}`
                : langTag}
        </span>
      </button>

      {open && place(
        <div
          ref={popRef}
          className={`gs-glass-popover w-[300px] rounded-2xl p-3 flex flex-col gap-2.5 ${
            drop === 'down'
              ? 'gs-pop fixed z-[80] overflow-y-auto'
              : 'gs-pop-up absolute bottom-full right-0 mb-2 z-40'
          }`}
          style={drop === 'down' ? { ...downStyle, transformOrigin: 'top left' } : undefined}
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--gs-border)]">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--gs-text)]">
                {t.spell.title}
              </div>
              <div className="text-[11px] text-[var(--gs-muted)] truncate">
                {t.spell.languages[primaryLang].label}
                {extraCount > 0 ? t.spell.moreCount(extraCount) : ''}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
              className="gs-press h-7 px-2 rounded-lg border border-[var(--gs-border)] text-[11px] font-medium text-[var(--gs-text)] hover:bg-black/6 dark:hover:bg-white/10 inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Languages className="w-3 h-3" />
              <span>{t.spell.languagesBtn}</span>
            </button>
          </div>

          {!enabled ? (
            <p className="text-xs text-[var(--gs-muted)] py-2 leading-relaxed">
              {t.spell.disabledHint}
            </p>
          ) : loading ? (
            <div className="py-4 flex items-center justify-center gap-2 text-xs text-[var(--gs-muted)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t.spell.loadingDict}</span>
            </div>
          ) : !currentError ? (
            <div className="py-3 flex flex-col items-center gap-1 text-center">
              <Check className="gs-check-pop w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              <p className="text-xs font-medium text-[var(--gs-text)]">
                {t.spell.noErrors}
              </p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onJumpToError(currentError)}
                  className="text-left min-w-0 cursor-pointer group"
                  title={t.spell.jumpWordTitle}
                >
                  <span className="text-[11px] text-[var(--gs-muted)] tabular-nums block">
                    {t.spell.ofCount(safeIdx + 1, errors.length)}
                  </span>
                  <span className="text-sm font-semibold text-red-700 dark:text-red-400 underline decoration-wavy decoration-red-500/80 break-all group-hover:opacity-80">
                    {currentError.word}
                  </span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleStep(-1)}
                    aria-label={t.spell.prevErrorAria}
                    className="gs-press w-7 h-7 rounded-lg hover:bg-black/8 dark:hover:bg-white/10 flex items-center justify-center text-[var(--gs-text)] cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStep(1)}
                    aria-label={t.spell.nextErrorAria}
                    className="gs-press w-7 h-7 rounded-lg hover:bg-black/8 dark:hover:bg-white/10 flex items-center justify-center text-[var(--gs-text)] cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[11px] font-medium text-[var(--gs-muted)]">
                  {t.spell.suggestions}
                </span>
                {suggestions.length === 0 ? (
                  <p className="text-xs text-[var(--gs-muted)] py-1">
                    {t.spell.noSuggestions}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {suggestions.map((sug, i) => (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => onReplaceError(currentError, sug)}
                        style={{ animationDelay: `${i * 22}ms` }}
                        className="gs-menu-item gs-press h-7 px-2.5 rounded-lg bg-black/6 dark:bg-white/10 hover:bg-neutral-900 hover:text-white dark:hover:bg-neutral-100 dark:hover:text-neutral-900 text-xs font-medium text-[var(--gs-text)] cursor-pointer"
                      >
                        {sug}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-[var(--gs-border)] grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onIgnoreWord(currentError.word)}
                  className="gs-press h-8 px-2 rounded-lg border border-[var(--gs-border)] text-[11px] font-medium text-[var(--gs-text)] hover:bg-black/6 dark:hover:bg-white/10 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>{t.spell.ignore}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddPersonalWord(currentError.word)}
                  className="gs-press h-8 px-2 rounded-lg border border-[var(--gs-border)] text-[11px] font-medium text-[var(--gs-text)] hover:bg-black/6 dark:hover:bg-white/10 inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.spell.addToDict}</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
