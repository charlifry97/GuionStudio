import { useMemo, useState, useRef, useEffect } from 'react';
import { Search, X } from 'lucide-react';
import { findProjectMatches } from '../lib/parser';
import { STORY_KEYS } from '../lib/constants';
import { useI18n } from '../contexts/I18nContext';
import type { ProjectDocument, SearchMatch } from '../types/guion';

interface ProjectSearchPopoverProps {
  doc: ProjectDocument;
  onJump: (match: SearchMatch) => void;
  onClose: () => void;
}

export function ProjectSearchPopover({ doc, onJump, onClose }: ProjectSearchPopoverProps) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const matches = useMemo(() => {
    const sources: Array<{ name: 'Guion' | (typeof STORY_KEYS)[number]; text: string }> = [
      { name: 'Guion', text: doc.content },
      ...STORY_KEYS.map((key) => ({ name: key, text: doc.storySections[key] })),
    ];
    return findProjectMatches(sources, query, 100);
  }, [doc.content, doc.storySections, query]);

  const fileLabel = doc.fileName ?? t.search.unsaved;

  return (
    <div className="gs-glass-popover gs-pop absolute right-0 top-full mt-2 w-[380px] max-w-[92vw] rounded-2xl p-3 z-40">
      <div className="flex items-center gap-2 mb-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--gs-muted)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.search.placeholder}
            className="w-full h-9 pl-8 pr-3 rounded-lg bg-black/5 dark:bg-white/8 border border-[var(--gs-border)] text-sm text-[var(--gs-text)] placeholder:text-[var(--gs-muted)] focus:outline-none focus:ring-2 focus:ring-neutral-500/40"
          />
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={t.search.closeAria}
          className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--gs-muted)] hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="text-xs text-[var(--gs-muted)] px-1 mb-2 tabular-nums">
        {!query.trim()
          ? t.search.hint
          : `${matches.length} ${matches.length === 1 ? t.common.match : t.common.matches}${
              matches.length === 100 ? t.search.maxShown : ''
            }`}
      </p>

      <div className="max-h-[320px] overflow-y-auto flex flex-col gap-1">
        {matches.map((match, idx) => {
          const key = `${match.source}-${match.start}-${match.end}`;
          const expanded = hoveredKey === key;
          return (
            <button
              key={key}
              type="button"
              onMouseEnter={() => setHoveredKey(key)}
              onMouseLeave={() => setHoveredKey(null)}
              onClick={() => {
                onJump(match);
                onClose();
              }}
              style={{ animationDelay: `${Math.min(idx * 22, 180)}ms` }}
              className="gs-menu-item gs-press text-left rounded-lg px-2.5 py-2 hover:bg-black/6 dark:hover:bg-white/8 flex flex-col gap-1 cursor-pointer"
            >
              <span className="text-xs font-semibold text-[var(--gs-text)]">
                {match.source === 'Guion'
                  ? t.search.scriptSource
                  : t.story.sections[match.source].label}
              </span>
              <span className="text-xs text-[var(--gs-muted)] leading-relaxed break-words">
                {expanded ? match.sentence : `…${match.context}…`}
              </span>
              <div className="gs-accordion" data-open={expanded ? 'true' : 'false'}>
                <div>
                  <div className="mt-1 pt-1.5 border-t border-[var(--gs-border)] text-[11px] text-[var(--gs-muted)] whitespace-pre-line leading-snug">
                    {t.search.fileLabel}: {fileLabel}
                    {'\n'}
                    {match.location}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
