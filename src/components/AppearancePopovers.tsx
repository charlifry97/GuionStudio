import { foldersBridge } from '../lib/folderBridge';
import { DEFAULT_ZOOM, MAX_ZOOM, MIN_ZOOM, PAPER_PRESETS } from '../lib/constants';
import { useI18n } from '../contexts/I18nContext';
import { isPhone } from '../lib/device';
import { REVIEW_DICT } from '../lib/i18nReview';
import { canWifi } from './ReviewDialogs';
import type { PaperPresetName, ThemePreference } from '../types/guion';

/** Un solo menú de apariencia: tema arriba y color del papel debajo. */
export function PaperColorPopover({
  value,
  onSelect,
  themePref,
  onChangeTheme,
}: {
  value: PaperPresetName;
  onSelect: (name: PaperPresetName) => void;
  themePref: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="gs-glass-popover gs-pop absolute right-0 top-full mt-2 w-[256px] rounded-xl p-2 z-40">
      <div className="px-1.5 pt-1 pb-2.5 mb-1.5 border-b border-[var(--gs-border)]">
        <ThemeSegment themePref={themePref} onChangeTheme={onChangeTheme} />
      </div>
      <div className="px-2 py-1 text-xs font-semibold text-[var(--gs-muted)] mb-1">
        {t.paper.title}
      </div>
      {(Object.keys(PAPER_PRESETS) as PaperPresetName[]).map((name, idx) => {
        const preset = PAPER_PRESETS[name];
        const active = name === value;
        return (
          <button
            key={name}
            type="button"
            onClick={() => onSelect(name)}
            style={{ animationDelay: `${idx * 28}ms` }}
            className={`gs-menu-item gs-press group w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center gap-2.5 cursor-pointer ${
              active
                ? 'bg-black/10 dark:bg-white/14 font-semibold text-[var(--gs-text)]'
                : 'text-[var(--gs-text)] hover:bg-black/5 dark:hover:bg-white/8 hover:translate-x-0.5'
            }`}
          >
            <span
              className="w-4 h-4 rounded border border-black/25 shrink-0 transition-transform duration-200 group-hover:scale-125 group-hover:rotate-[-6deg]"
              style={{ backgroundColor: preset.swatch }}
            />
            <span className="flex-1 text-left">{t.paper.names[name]}</span>
            {active && <span className="gs-check-pop">✓</span>}
          </button>
        );
      })}
    </div>
  );
}

export function ZoomPopover({
  zoom,
  onChange,
}: {
  zoom: number;
  onChange: (next: number) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="gs-glass-popover gs-pop absolute right-0 top-full mt-2 w-[236px] rounded-xl p-3.5 z-40 flex flex-col gap-2.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-[var(--gs-text)]">{t.zoom.title}</span>
        <span className="text-[var(--gs-muted)] tabular-nums font-semibold transition-transform">
          {zoom} %
        </span>
      </div>
      <input
        type="range"
        min={MIN_ZOOM}
        max={MAX_ZOOM}
        step={5}
        value={zoom}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-neutral-700 dark:accent-neutral-300 cursor-pointer"
      />
      <button
        type="button"
        onClick={() => onChange(DEFAULT_ZOOM)}
        className="gs-press self-end px-2 py-1 rounded text-xs text-[var(--gs-muted)] hover:text-[var(--gs-text)] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
      >
        {t.zoom.reset}
      </button>
    </div>
  );
}

function ThemeSegment({
  themePref,
  onChangeTheme,
}: {
  themePref: ThemePreference;
  onChangeTheme: (pref: ThemePreference) => void;
}) {
  const { t } = useI18n();
  const options: ReadonlyArray<[ThemePreference, string]> = [
    ['system', t.glass.system],
    ['light', t.glass.light],
    ['dark', t.glass.dark],
  ];
  const activeIdx = options.findIndex(([id]) => id === themePref);

  return (
    <div>
      <div>
        <div className="text-xs font-semibold text-[var(--gs-muted)] mb-2 px-0.5">{t.glass.appearance}</div>
        <div className="relative grid grid-cols-3 p-1 rounded-lg bg-black/6 dark:bg-white/8">
          <span
            aria-hidden="true"
            className="gs-seg-thumb absolute top-1 bottom-1 left-1 rounded-md bg-white dark:bg-white/16 shadow-sm pointer-events-none"
            style={{
              width: 'calc((100% - 8px) / 3)',
              transform: `translateX(${activeIdx * 100}%)`,
            }}
          />
          {options.map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onChangeTheme(id)}
              className={`relative z-10 h-7 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                themePref === id
                  ? 'text-[var(--gs-text)]'
                  : 'text-[var(--gs-muted)] hover:text-[var(--gs-text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function MainMenuPopover({
  hasDoc,
  hasPending,
  inScript,
  reviewing,
  onAction,
}: {
  hasDoc: boolean;
  /** Queda algo por decidir en el proyecto */
  hasPending: boolean;
  inScript: boolean;
  /** Es el guion de otra persona, abierto para revisarlo */
  reviewing: boolean;
  onAction: (id: string) => void;
}) {
  const { t, lang } = useI18n();
  const r = REVIEW_DICT[lang];
  let seq = 0;
  const item = (label: string, actionId: string, disabled = false, shortcut?: string) => {
    const delay = Math.min(seq++ * 18, 220);
    return (
      <button
        key={actionId}
        type="button"
        disabled={disabled}
        onClick={() => onAction(actionId)}
        style={{ animationDelay: `${delay}ms` }}
        className="gs-menu-item gs-press w-full px-3 py-1.5 rounded-lg text-xs text-left flex items-center justify-between gap-4 text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 hover:translate-x-1 disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
      >
        <span className="truncate">{label}</span>
        {shortcut && <span className="text-[11px] text-[var(--gs-muted)] shrink-0">{shortcut}</span>}
      </button>
    );
  };

  return (
    <div className="gs-glass-popover gs-pop absolute right-0 top-full mt-2 w-[272px] rounded-2xl p-1.5 z-40 max-h-[82vh] overflow-y-auto overflow-x-hidden">
      {item(t.menu.home, 'home', false, t.menu.homeShortcut)}
      {item(t.menu.newScript, 'new', false, 'Ctrl+N')}
      {item(t.menu.open, 'open', false, 'Ctrl+O')}
      {item(t.menu.editTitle, 'edit-title', !hasDoc, 'F2')}
      {item(t.menu.metadata, 'metadata', !hasDoc)}
      {item(t.menu.closeTab, 'close-tab', !hasDoc, 'Ctrl+W')}

      <div className="my-1 border-t border-[var(--gs-border)]" />
      {item(t.menu.save, 'save', !hasDoc, 'Ctrl+S')}
      {item(t.menu.saveAs, 'save-as', !hasDoc, 'Ctrl+Shift+S')}
      {item(t.menu.exportProject, 'export-project', !hasDoc)}

      <div className="my-1 border-t border-[var(--gs-border)]" />
      {item(t.menu.exportScript, 'export-script', !hasDoc, 'Ctrl+E')}
      {item(t.menu.exportStoryWord, 'export-story', !hasDoc, 'Ctrl+Shift+E')}

      <div className="my-1 border-t border-[var(--gs-border)]" />
      {item(t.menu.viewScript, 'view-script', !hasDoc, 'Ctrl+Shift+G')}
      {item(t.menu.viewStory, 'view-story', !hasDoc, 'Ctrl+Shift+H')}

      <div className="my-1 border-t border-[var(--gs-border)]" />
      {item(t.menu.findReplace, 'find-replace', !inScript, 'Ctrl+F')}
      {item(t.menu.spellcheck, 'spellcheck')}
      {/* En el móvil no hay teclado físico: sin atajos */}
      {!isPhone() && item(t.menu.shortcuts, 'shortcuts')}

      <div className="my-1 border-t border-[var(--gs-border)]" />
      {!reviewing && item(`${r.title}…`, 'review', !hasDoc)}
      {reviewing ? item(`${r.giveBack}…`, 'give-back') : item(r.menuPack, 'pack', !hasDoc)}
      {item(r.menuUnpack, 'unpack')}
      {canWifi() && item(r.wifi.menu, 'wifi')}
      {item(r.link.menu, 'links')}

      <div className="my-1 border-t border-[var(--gs-border)]" />
      {hasPending && item(t.merge.title, 'merge')}
      {item(t.menu.lanSync, 'lan-sync')}
      {foldersBridge() && item(t.menu.backups, 'backups', !hasDoc)}

      <div className="my-1 border-t border-[var(--gs-border)]" />
      {item(t.menu.update, 'update')}
      {item(t.menu.about, 'about')}
    </div>
  );
}
