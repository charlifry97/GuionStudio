import { useEffect, useRef } from 'react';
import {
  PanelLeft,
  Search,
  Palette,
  ZoomIn,
  Plus,
  Save,
  Check,
  Menu,
} from 'lucide-react';
import {
  MainMenuPopover,
  PaperColorPopover,
  ZoomPopover,
} from './AppearancePopovers';
import { WindowControls, handleWindowDrag } from './WindowControls';
import { ProjectSearchPopover } from './ProjectSearchPopover';
import { useI18n } from '../contexts/I18nContext';
import type {
  PaperPresetName,
  ProjectDocument,
  SearchMatch,
  ThemePreference,
  ViewMode,
} from '../types/guion';

export type TopBarPopover = 'search' | 'paper' | 'zoom' | 'menu' | null;

interface TopBarProps {
  activeDoc: ProjectDocument | null;
  sidebarVisible: boolean;
  onToggleSidebar: () => void;
  onChangeViewMode: (mode: ViewMode) => void;
  onChangeTitle: (next: string) => void;
  titleInputRef: React.RefObject<HTMLInputElement | null>;
  openPopover: TopBarPopover;
  onSetPopover: (next: TopBarPopover) => void;
  paperName: PaperPresetName;
  onSelectPaper: (name: PaperPresetName) => void;
  zoom: number;
  onChangeZoom: (next: number) => void;
  themePref: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
  onNewProject: () => void;
  onSave: () => void;
  savedCheck: boolean;
  onMenuAction: (id: string) => void;
  onSearchJump: (match: SearchMatch) => void;
}

export function TopBar({
  activeDoc,
  sidebarVisible,
  onToggleSidebar,
  onChangeViewMode,
  onChangeTitle,
  titleInputRef,
  openPopover,
  onSetPopover,
  paperName,
  onSelectPaper,
  zoom,
  onChangeZoom,
  themePref,
  onChangeTheme,
  onNewProject,
  onSave,
  savedCheck,
  onMenuAction,
  onSearchJump,
}: TopBarProps) {
  const { t } = useI18n();
  const rightControlsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openPopover) return;
    const handler = (e: MouseEvent) => {
      if (rightControlsRef.current && !rightControlsRef.current.contains(e.target as Node)) {
        onSetPopover(null);
      }
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [openPopover, onSetPopover]);

  const toggle = (name: Exclude<TopBarPopover, null>) => {
    onSetPopover(openPopover === name ? null : name);
  };

  const iconBtn = (active = false) =>
    `gs-press group w-8 h-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${
      active
        ? 'bg-black/12 dark:bg-white/16 text-[var(--gs-text)] scale-[1.03]'
        : 'text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10'
    }`;

  return (
    <header onMouseDown={handleWindowDrag} className="gs-glass-bar border-b h-12 px-3 flex items-center gap-3 shrink-0 z-30 relative">
      {/* Left */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleSidebar}
          disabled={!activeDoc}
          title={sidebarVisible ? t.topBar.hideSidebar : t.topBar.showSidebar}
          aria-label={sidebarVisible ? t.topBar.hideSidebar : t.topBar.showSidebar}
          className={iconBtn(Boolean(activeDoc && sidebarVisible))}
        >
          <PanelLeft className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
        </button>

        {activeDoc && (
          <div className="gs-tab-in relative grid grid-cols-3 p-0.5 rounded-lg bg-black/6 dark:bg-white/8">
            <span
              aria-hidden="true"
              className="gs-seg-thumb absolute top-0.5 bottom-0.5 left-0.5 rounded-md bg-white dark:bg-white/16 shadow-sm pointer-events-none"
              style={{
                width: 'calc((100% - 4px) / 3)',
                transform: `translateX(${['script', 'story', 'refs'].indexOf(activeDoc.viewMode) * 100}%)`,
              }}
            />
            {([
              ['script', t.topBar.script],
              ['story', t.topBar.story],
              ['refs', t.topBar.refs],
            ] as const).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeViewMode(mode)}
                className={`relative z-10 h-7 px-3 rounded-md text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  activeDoc.viewMode === mode
                    ? 'text-[var(--gs-text)]'
                    : 'text-[var(--gs-muted)] hover:text-[var(--gs-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Center */}
      <div className="flex-1 min-w-0 flex justify-center">
        {activeDoc ? (
          <input
            ref={titleInputRef}
            type="text"
            value={activeDoc.projectTitle}
            onChange={(e) => onChangeTitle(e.target.value)}
            placeholder={t.topBar.titlePlaceholder}
            aria-label={t.topBar.titleAria}
            className="gs-tab-in w-full max-w-[340px] h-8 px-3 rounded-lg bg-transparent hover:bg-black/5 dark:hover:bg-white/8 focus:bg-black/6 dark:focus:bg-white/10 focus:ring-2 focus:ring-neutral-500/25 text-center text-sm font-semibold text-[var(--gs-text)] placeholder:text-[var(--gs-muted)] focus:outline-none transition-all duration-200 truncate"
          />
        ) : (
          <span className="gs-tab-in font-display text-base font-bold tracking-tight text-[var(--gs-text)] select-none">
            GuionStudio
          </span>
        )}
      </div>

      {/* Right */}
      <div ref={rightControlsRef} className="flex items-center gap-1 shrink-0 relative">
        <div className="relative">
          <button
            type="button"
            disabled={!activeDoc}
            onClick={() => toggle('search')}
            title={t.topBar.searchTooltip}
            aria-label={t.topBar.searchTooltip}
            className={iconBtn(openPopover === 'search')}
          >
            <Search className="w-4 h-4 transition-transform duration-200 group-hover:scale-110 group-hover:rotate-[-8deg]" />
          </button>
          {openPopover === 'search' && activeDoc && (
            <ProjectSearchPopover
              doc={activeDoc}
              onJump={onSearchJump}
              onClose={() => onSetPopover(null)}
            />
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => toggle('paper')}
            title={t.topBar.paperTooltip}
            aria-label={t.topBar.paperTooltip}
            className={iconBtn(openPopover === 'paper')}
          >
            <Palette className="w-4 h-4 transition-transform duration-200 group-hover:rotate-12 group-hover:scale-110" />
          </button>
          {openPopover === 'paper' && (
            <PaperColorPopover
              value={paperName}
              onSelect={onSelectPaper}
              themePref={themePref}
              onChangeTheme={onChangeTheme}
            />
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => toggle('zoom')}
            title={t.topBar.zoomTooltip(zoom)}
            aria-label={t.topBar.zoomAria}
            className={iconBtn(openPopover === 'zoom')}
          >
            <ZoomIn className="w-4 h-4 transition-transform duration-200 group-hover:scale-115" />
          </button>
          {openPopover === 'zoom' && <ZoomPopover zoom={zoom} onChange={onChangeZoom} />}
        </div>


        <div className="w-px h-5 bg-[var(--gs-border)] mx-1 shrink-0" />

        <button
          type="button"
          onClick={onNewProject}
          title={t.topBar.newTooltip}
          aria-label={t.topBar.newAria}
          className={iconBtn(false)}
        >
          <Plus className="w-4 h-4 transition-transform duration-250 group-hover:rotate-90 group-hover:scale-110" />
        </button>

        <button
          type="button"
          disabled={!activeDoc}
          onClick={onSave}
          title={t.topBar.saveTooltip}
          aria-label={t.topBar.saveAria}
          className={`gs-press group w-8 h-8 rounded-lg flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${
            savedCheck
              ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/14'
              : 'text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10'
          }`}
        >
          {savedCheck ? (
            <Check className="gs-check-pop w-4 h-4" />
          ) : (
            <Save className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
          )}
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => toggle('menu')}
            title={t.topBar.menuTooltip}
            aria-label={t.topBar.menuTooltip}
            className={iconBtn(openPopover === 'menu')}
          >
            <Menu className="w-4 h-4 transition-transform duration-200 group-hover:scale-110" />
          </button>
          {openPopover === 'menu' && (
            <MainMenuPopover
              hasDoc={Boolean(activeDoc)}
              inScript={Boolean(activeDoc && activeDoc.viewMode === 'script')}
              onAction={(id) => {
                onSetPopover(null);
                onMenuAction(id);
              }}
            />
          )}
        </div>

        <WindowControls />
      </div>
    </header>
  );
}
