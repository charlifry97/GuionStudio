import { Home, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import type { ProjectDocument } from '../types/guion';
import { RoleMark } from './ProjectRole';

interface TabStripProps {
  docs: ProjectDocument[];
  activeTabId: 'home' | string;
  onSelectHome: () => void;
  onSelectDoc: (id: string) => void;
  onCloseDoc: (id: string) => void;
}

export function TabStrip({
  docs,
  activeTabId,
  onSelectHome,
  onSelectDoc,
  onCloseDoc,
}: TabStripProps) {
  const { t } = useI18n();
  return (
    <div
      className="gs-glass-bar border-b px-2.5 h-10 flex items-center gap-1 overflow-x-auto shrink-0"
      role="tablist"
      aria-label={t.tabs.openTabsAria}
    >
      <button
        type="button"
        role="tab"
        aria-selected={activeTabId === 'home'}
        onClick={onSelectHome}
        className={`gs-press group h-7 px-3 rounded-md flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer ${
          activeTabId === 'home'
            ? 'bg-black/10 dark:bg-white/14 text-[var(--gs-text)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
            : 'text-[var(--gs-muted)] hover:bg-black/5 dark:hover:bg-white/8 hover:text-[var(--gs-text)]'
        }`}
      >
        <Home className="w-3.5 h-3.5 transition-transform duration-200 group-hover:scale-110" />
        <span>{t.tabs.home}</span>
      </button>

      {docs.map((doc) => {
        const displayTitle =
          doc.projectTitle ||
          doc.fileName ||
          (doc.importedFrom ? doc.importedFrom.replace(/\.[^.]+$/, '') : t.common.untitled);
        const isActive = activeTabId === doc.id;

        return (
          <div
            key={doc.id}
            role="tab"
            aria-selected={isActive}
            onClick={() => onSelectDoc(doc.id)}
            className={`gs-tab-in gs-press group h-7 pl-3 pr-1.5 rounded-md flex items-center gap-2 text-xs font-medium max-w-[220px] shrink-0 cursor-pointer ${
              isActive
                ? 'bg-black/10 dark:bg-white/14 text-[var(--gs-text)] shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-[var(--gs-muted)] hover:bg-black/5 dark:hover:bg-white/8 hover:text-[var(--gs-text)]'
            }`}
          >
            <RoleMark reviewing={doc.extra.reviewing} />
            <span className="truncate" title={displayTitle}>
              {displayTitle}
            </span>
            {doc.modified && (
              <span
                className="gs-dot-pop text-[10px] leading-none text-amber-600 dark:text-amber-400 shrink-0"
                title={t.common.unsavedChanges}
                aria-label={t.common.modified}
              >
                •
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCloseDoc(doc.id);
              }}
              aria-label={t.tabs.closeTab(displayTitle)}
              className="gs-press p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/15 opacity-60 group-hover:opacity-100 shrink-0 cursor-pointer"
            >
              <X className="w-3 h-3 transition-transform duration-200 hover:rotate-90" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
