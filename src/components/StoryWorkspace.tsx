import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FileDown, Undo2, Redo2 } from 'lucide-react';
import { StructureResizer } from './PanelResizer';
import { MotherFolder, type MotherFolderActions } from './MotherFolder';
import { SaveVersionButton } from './SaveVersionButton';
import { SPANISH_COMPOSE_MAP, STORY_SECTION_META } from '../lib/constants';
import { paragraphCount, wordCount } from '../lib/parser';
import {
  buildCharacterTokens,
  findSpellingErrors,
  getSpellLanguageMeta,
  type SpellCheckContext,
} from '../lib/spellEngine';
import { SpellcheckPopover } from './SpellcheckPopover';
import { SpellHoverMenu } from './SpellHoverMenu';
import { useSpellHover } from '../hooks/useSpellHover';
import { useI18n } from '../contexts/I18nContext';
import type {
  PaperPreset,
  SpellLanguage,
  SpellingError,
  StorySectionKey,
  StorySections,
} from '../types/guion';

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

interface StoryWorkspaceProps {
  projectTitle: string;
  folder: MotherFolderActions;
  openFileName: string;
  onSaveVersion: () => void;
  sections: StorySections;
  activeSection: StorySectionKey;
  sidebarVisible: boolean;
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  paper: PaperPreset;
  characters: string[];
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
  pendingJump: { start: number; end: number; token: number } | null;
  onJumpConsumed: () => void;
  onSelectSection: (section: StorySectionKey) => void;
  onChangeSectionText: (section: StorySectionKey, text: string, pushUndo?: boolean) => void;
  onUndo: () => void;
  onRedo: () => void;
  onExportWord: () => void;
  /** El apartado «Personajes», cuando está abierto */
  people: React.ReactNode;
  peopleCount: number;
  onShowPeople: () => void;
}

export function StoryWorkspace({
  projectTitle,
  folder,
  openFileName,
  onSaveVersion,
  sections,
  activeSection,
  sidebarVisible,
  canUndo,
  canRedo,
  zoom,
  paper,
  characters,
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
  onSelectSection,
  onChangeSectionText,
  onUndo,
  onRedo,
  onExportWord,
  people,
  peopleCount,
  onShowPeople,
}: StoryWorkspaceProps) {
  const { t } = useI18n();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const currentMeta = STORY_SECTION_META.find((m) => m.key === activeSection)!;
  const currentText = sections[activeSection];
  const currentWords = wordCount(currentText);
  const currentParagraphs = paragraphCount(currentText);

  // Grow the story sheet with its text. The textarea remains the layout element;
  // the formatted backdrop is an absolute visual layer above it.
  useLayoutEffect(() => {
    const ta = textareaRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.max(420, ta.scrollHeight)}px`;
  }, [currentText, zoom, activeSection]);

  useEffect(() => {
    const ta = textareaRef.current;
    if (!ta || typeof ResizeObserver === 'undefined') return;
    let previousWidth = ta.clientWidth;
    const observer = new ResizeObserver(() => {
      const nextWidth = ta.clientWidth;
      if (Math.abs(nextWidth - previousWidth) < 1) return;
      previousWidth = nextWidth;
      ta.style.height = 'auto';
      ta.style.height = `${Math.max(420, ta.scrollHeight)}px`;
    });
    observer.observe(ta);
    return () => observer.disconnect();
  }, [activeSection]);

  const revealCaret = (ta: HTMLTextAreaElement) => {
    const scroller = scrollerRef.current;
    const backdrop = backdropRef.current;
    if (!scroller || !backdrop) return;

    const caretRect = textRangeRectAt(backdrop, ta.selectionStart ?? 0);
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

  useEffect(() => {
    if (!pendingJump) return;
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(pendingJump.start, pendingJump.end);
      scheduleCaretReveal(ta);
      onJumpConsumed();
    });
  }, [pendingJump, onJumpConsumed]);
  const totalWords = STORY_SECTION_META.reduce(
    (sum, item) => sum + wordCount(sections[item.key]),
    0
  );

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
      setSpellingErrors(findSpellingErrors(currentText, spellContext, 200));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [currentText, spellEnabled, spellReady, spellContext, spellVersion]);

  const spellHover = useSpellHover({
    enabled: spellEnabled && spellReady,
    backdropRef,
    errors: spellingErrors,
  });

  const hoveredErrorStart = spellHover.target?.error.start ?? -1;
  const hoveredErrorEnd = spellHover.target?.error.end ?? -1;

  const isDarkPaper = useMemo(() => {
    const clean = paper.bg.replace('#', '');
    if (clean.length !== 6) return false;
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 128;
  }, [paper.bg]);

  const renderedStoryBackdrop = useMemo(() => {
    if (!currentText) return '\u200b';
    if (!spellEnabled || !spellReady || spellingErrors.length === 0) {
      return currentText + (currentText.endsWith('\n') ? '\u200b' : '');
    }
    const nodes: React.ReactNode[] = [];
    let cursor = 0;
    spellingErrors.forEach((err, errIdx) => {
      if (err.start < cursor || err.end > currentText.length) return;
      if (err.start > cursor) {
        nodes.push(
          <React.Fragment key={`t-${cursor}`}>
            {currentText.slice(cursor, err.start)}
          </React.Fragment>
        );
      }
      const isHovered = err.start === hoveredErrorStart && err.end === hoveredErrorEnd;
      nodes.push(
        <mark
          key={`e-${err.start}`}
          data-spell-idx={errIdx}
          style={{
            backgroundColor: isHovered
              ? isDarkPaper
                ? 'rgba(248, 113, 113, 0.24)'
                : 'rgba(239, 68, 68, 0.16)'
              : 'transparent',
            color: 'inherit',
            borderRadius: isHovered ? '2px' : undefined,
            textDecorationLine: 'underline',
            textDecorationStyle: 'wavy',
            textDecorationColor: isDarkPaper ? '#f87171' : '#dc2626',
            textDecorationThickness: '1.5px',
            textUnderlineOffset: '2px',
          }}
        >
          {currentText.slice(err.start, err.end)}
        </mark>
      );
      cursor = err.end;
    });
    if (cursor < currentText.length) {
      nodes.push(
        <React.Fragment key={`tail-${cursor}`}>
          {currentText.slice(cursor)}
        </React.Fragment>
      );
    }
    if (currentText.endsWith('\n')) {
      nodes.push(<React.Fragment key="eol">{'\u200b'}</React.Fragment>);
    }
    return nodes;
  }, [currentText, spellEnabled, spellReady, spellingErrors, hoveredErrorStart, hoveredErrorEnd, isDarkPaper]);

  const jumpToSpellError = (err: SpellingError) => {
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      ta.setSelectionRange(err.start, err.end);
      scheduleCaretReveal(ta);
    });
  };

  const replaceSpellError = (err: SpellingError, replacement: string) => {
    const next = currentText.slice(0, err.start) + replacement + currentText.slice(err.end);
    onChangeSectionText(activeSection, next, true);
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      ta.focus();
      const pos = err.start + replacement.length;
      ta.setSelectionRange(pos, pos);
      scheduleCaretReveal(ta);
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;
    if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'z' || e.key.toLowerCase() === 'y')) {
      e.preventDefault();
      if (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z')) {
        onRedo();
      } else {
        onUndo();
      }
      return;
    }

    if (e.key === "'" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (ta.selectionStart === ta.selectionEnd && ta.selectionStart > 0) {
        const pos = ta.selectionStart;
        const composed = SPANISH_COMPOSE_MAP[currentText[pos - 1]];
        if (composed) {
          e.preventDefault();
          const next = currentText.slice(0, pos - 1) + composed + currentText.slice(pos);
          onChangeSectionText(activeSection, next, true);
          requestAnimationFrame(() => {
            ta.setSelectionRange(pos, pos);
          });
        }
      }
    }
  };

  return (
    <div className="flex-1 min-w-0 flex h-full min-h-0">
      <div className="gs-sidebar-shell h-full min-h-0" data-open={sidebarVisible ? 'true' : 'false'}>
        <aside className="gs-glass-sidebar relative border-r w-[var(--gs-structure-w,272px)] shrink-0 flex flex-col h-full min-h-0 select-none">
          <StructureResizer />
          <div className="px-4 py-3.5 border-b border-[var(--gs-border)]">
            <h2 className="text-sm font-semibold text-[var(--gs-text)]">
              {t.story.sidebarTitle}
            </h2>
          </div>

          <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-1">
            {STORY_SECTION_META.map(({ key }) => {
              const count = wordCount(sections[key]);
              const active = key === activeSection && !people;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onSelectSection(key)}
                  className={`gs-press text-left rounded-lg px-3 py-2.5 flex flex-col gap-0.5 cursor-pointer ${
                    active
                      ? 'bg-black/10 dark:bg-white/14 text-[var(--gs-text)] translate-x-0.5 shadow-[0_1px_2px_rgba(0,0,0,0.05)]'
                      : 'text-[var(--gs-text)] hover:bg-black/5 dark:hover:bg-white/8 hover:translate-x-1'
                  }`}
                >
                  <span className="text-sm font-semibold">{t.story.sections[key].label}</span>
                  <span className="text-xs text-[var(--gs-muted)] tabular-nums">
                    {sections[key].trim() ? `${count} ${t.common.words}` : t.common.empty}
                  </span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={onShowPeople}
              className={`gs-press text-left rounded-lg px-3 py-2.5 mt-2 flex flex-col gap-0.5 cursor-pointer text-[var(--gs-text)] ${
                people ? 'bg-black/10 dark:bg-white/14 translate-x-0.5 shadow-[0_1px_2px_rgba(0,0,0,0.05)]' : 'hover:bg-black/5 dark:hover:bg-white/8 hover:translate-x-1'
              }`}
            >
              <span className="text-sm font-semibold">{t.people.title}</span>
              <span className="text-xs text-[var(--gs-muted)] tabular-nums">{t.people.count(peopleCount)}</span>
            </button>
          </div>

          <div className="p-3 border-t border-[var(--gs-border)] flex flex-col gap-3">
            <p className="text-xs text-[var(--gs-muted)] tabular-nums">
              {t.story.totalWords(totalWords)}
            </p>
            <button
              type="button"
              onClick={onExportWord}
              title={t.story.saveWordTooltip}
              className="gs-press h-9 px-3 rounded-lg border border-[var(--gs-border)] bg-black/5 dark:bg-white/8 text-[var(--gs-text)] text-xs font-medium hover:bg-black/10 dark:hover:bg-white/14 inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <FileDown className="w-3.5 h-3.5" />
              <span>{t.story.saveWord}</span>
            </button>
          </div>
        </aside>
      </div>

      {people || (
      <div className="flex-1 min-w-0 flex flex-col h-full min-h-0">
        {/* Subtle toolbar */}
        <div className="gs-glass-toolbar border-b px-3 py-1.5 flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            className="gs-press h-8 px-2 rounded-md text-xs font-medium inline-flex items-center gap-1 text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
            <span>{t.common.undo}</span>
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            className="gs-press h-8 px-2 rounded-md text-xs font-medium inline-flex items-center gap-1 text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
            <span>{t.common.redo}</span>
          </button>
          <SaveVersionButton fileName={openFileName} onClick={onSaveVersion} />
          <div className="flex-1" />
          <span className="text-xs text-[var(--gs-muted)] whitespace-nowrap">
            {t.story.accentHint}
          </span>
        </div>

        {/* Writing sheet */}
        <div
          ref={scrollerRef}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-[max(0.75rem,4%)] py-6 flex justify-center"
          onScroll={() => spellHover.closeMenu()}
        >
          <div
            key={activeSection}
            data-gs-paper-target="true"
            className="gs-paper-surface gs-sheet-swap w-full max-w-[820px] min-h-[580px] h-fit flex flex-col relative rounded-sm px-[max(1.25rem,7%)] py-10 mb-8"
            style={{
              backgroundColor: paper.bg,
              color: paper.text,
              borderColor: paper.border,
            }}
          >
            <header className="mb-6 pb-4 border-b border-current/12">
              <h1 className="font-display text-2xl font-bold tracking-tight">
                {t.story.sections[currentMeta.key].label}
              </h1>
              <p className="mt-1 text-sm opacity-70">{t.story.sections[currentMeta.key].hint}</p>
            </header>

            <div className="relative flex-none min-h-[420px]">
              <div
                ref={backdropRef}
                aria-hidden="true"
                className="absolute inset-0 w-full min-h-[420px] pb-10 whitespace-pre-wrap break-words leading-relaxed pointer-events-none select-none"
                style={{
                  color: paper.text,
                  fontSize: `${Math.round((16 * zoom) / 100)}px`,
                }}
              >
                {renderedStoryBackdrop}
              </div>

              <textarea
                ref={textareaRef}
                value={currentText}
                onChange={(e) => {
                  spellHover.closeMenu();
                  onChangeSectionText(activeSection, e.target.value, true);
                  scheduleCaretReveal(e.currentTarget);
                }}
                onKeyDown={handleKeyDown}
                onKeyUp={(e) => scheduleCaretReveal(e.currentTarget)}
                onClick={(e) => scheduleCaretReveal(e.currentTarget)}
                onSelect={(e) => scheduleCaretReveal(e.currentTarget)}
                onFocus={(e) => scheduleCaretReveal(e.currentTarget)}
                onMouseMove={(e) => spellHover.handleMouseMove(e.clientX, e.clientY)}
                onMouseLeave={spellHover.handleMouseLeave}
                onContextMenu={spellHover.handleContextMenu}
                spellCheck={spellEnabled && !spellReady}
                lang={getSpellLanguageMeta(spellLang).bcp47}
                autoCorrect="off"
                autoCapitalize="off"
                placeholder={t.story.placeholder(t.story.sections[currentMeta.key].label)}
                className="relative z-10 block w-full min-h-[420px] pb-10 bg-transparent resize-none outline-none overflow-hidden leading-relaxed break-words"
                style={{
                  color: 'transparent',
                  caretColor: paper.text,
                  fontSize: `${Math.round((16 * zoom) / 100)}px`,
                }}
              />
            </div>
          </div>
        </div>

        {/* Status bar */}
        <div className="gs-glass-toolbar border-t px-4 py-1.5 flex items-center justify-end gap-3 shrink-0">
          <SpellcheckPopover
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
          <span className="w-px h-4 bg-[var(--gs-border)] shrink-0" />
          <span className="text-xs text-[var(--gs-muted)] tabular-nums">
            {t.story.counts(currentWords, currentParagraphs, currentText.length)}
          </span>
        </div>
      </div>
      )}

      {!people && spellHover.target && (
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

      <MotherFolder key={projectTitle} project={projectTitle} {...folder} />
    </div>
  );
}
