import { useEffect, useMemo, useRef, useState } from 'react';
import appIcon from '../assets/icono.svg';
import {
  FilePlus2,
  FolderOpen,
  FileText,
  Download,
  PackageOpen,
  X,
  Search,
  RefreshCw,
  Folder,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import type { LocalProjectSummary, RecentProjectEntry } from '../types/guion';

interface HomeViewProps {
  recents: RecentProjectEntry[];
  selectedRecentId: string | null;
  onSelectRecent: (id: string | null) => void;
  onNewProject: () => void;
  onOpenFile: (sourceEl?: HTMLElement | null) => void;
  onOpenRecent: (entry: RecentProjectEntry, sourceEl?: HTMLElement | null) => void;
  onRemoveRecent: (id: string) => void;
  onExportRecentComplete: (entry: RecentProjectEntry) => void;
  onExportRecentPartial: (entry: RecentProjectEntry) => void;
  localNative?: boolean;
  localDocsRoots?: string[];
  localProjects?: LocalProjectSummary[];
  onOpenLocalProject?: (item: LocalProjectSummary, sourceEl?: HTMLElement | null) => void;
  onRefreshLocal?: () => void;
}

function formatDate(ts: number, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function HomeView({
  recents,
  selectedRecentId,
  onSelectRecent,
  onNewProject,
  onOpenFile,
  onOpenRecent,
  onRemoveRecent,
  onExportRecentComplete,
  onExportRecentPartial,
  localNative = false,
  localDocsRoots = [],
  localProjects = [],
  onOpenLocalProject,
  onRefreshLocal,
}: HomeViewProps) {
  const { t, lang } = useI18n();
  const [localFilter, setLocalFilter] = useState('');

  const filteredLocal = useMemo(() => {
    const q = localFilter.trim().toLowerCase();
    if (!q) return localProjects;
    return localProjects.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.folder.toLowerCase().includes(q)
    );
  }, [localFilter, localProjects]);

  const localHeading =
    lang === 'en'
      ? 'Projects on this computer'
      : lang === 'fr'
        ? 'Projets sur cet ordinateur'
        : lang === 'pt'
          ? 'Projetos neste computador'
          : 'Proyectos en tu equipo';
  const localFilterPh =
    lang === 'en'
      ? 'Filter by title, file or folder…'
      : lang === 'fr'
        ? 'Filtrer par titre, fichier ou dossier…'
        : lang === 'pt'
          ? 'Filtrar por título, arquivo ou pasta…'
          : 'Buscar por título, archivo o carpeta…';
  const localEmpty =
    lang === 'en'
      ? 'No matching projects found.'
      : lang === 'fr'
        ? 'Aucun projet correspondant.'
        : lang === 'pt'
          ? 'Nenhum projeto encontrado.'
          : 'No se encontraron proyectos con ese filtro.';
  const localRefreshLabel =
    lang === 'en'
      ? 'Rescan folders'
      : lang === 'fr'
        ? 'Analyser à nouveau'
        : lang === 'pt'
          ? 'Atualizar pastas'
          : 'Volver a buscar';

  // La tarjeta flota (animación CSS) y, al acercar el ratón, se inclina y se
  // desplaza hacia él como atraída por un imán; sus colores también siguen al
  // ratón. Solo se redibuja mientras el movimiento no se ha asentado.
  const heroRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const target = { x: 0, y: 0, mx: 0, my: 0 };
    const pos = { x: 0, y: 0, mx: 0, my: 0 };
    let frame = 0;
    const paint = () => {
      let moving = false;
      for (const k of ['x', 'y', 'mx', 'my'] as const) {
        // El imán responde algo más rápido que los colores
        pos[k] += (target[k] - pos[k]) * (k.startsWith('m') ? 0.1 : 0.06);
        if (Math.abs(target[k] - pos[k]) > 0.001) moving = true;
      }
      hero.style.setProperty('--hx', pos.x.toFixed(4));
      hero.style.setProperty('--hy', pos.y.toFixed(4));
      hero.style.setProperty('--mx', pos.mx.toFixed(4));
      hero.style.setProperty('--my', pos.my.toFixed(4));
      frame = moving ? requestAnimationFrame(paint) : 0;
    };
    const onMove = (e: PointerEvent) => {
      const r = hero.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      target.x = Math.max(-1.5, Math.min(1.5, dx));
      target.y = Math.max(-1.5, Math.min(1.5, dy));
      // El imán actúa cerca de la tarjeta (hasta 120 px fuera de ella) y se
      // debilita con la distancia
      const out = Math.max(0, e.clientX - r.right, r.left - e.clientX, e.clientY - r.bottom, r.top - e.clientY);
      const pull = Math.max(0, 1 - out / 120);
      target.mx = Math.max(-1, Math.min(1, dx)) * pull;
      target.my = Math.max(-1, Math.min(1, dy)) * pull;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    const onLeave = () => {
      target.x = target.y = target.mx = target.my = 0;
      if (!frame) frame = requestAnimationFrame(paint);
    };
    window.addEventListener('pointermove', onMove);
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  return (
    <div className="flex-1 overflow-y-auto px-6 py-8 md:py-10">
      <div className="max-w-[940px] mx-auto flex flex-col gap-8">
        {/* Hero */}
        <div className="gs-enter">
        <div className="gs-hero-float">
        <section
          ref={heroRef}
          className="gs-hero rounded-2xl p-8 md:p-10 text-[#f7f7f4] flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-6 md:gap-10"
        >
          <div className="min-w-0 flex-1">
          <h1 className="font-display text-4xl md:text-[46px] font-bold tracking-tight leading-tight text-balance">
            GuionStudio
          </h1>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onNewProject}
              className="gs-press group h-12 sm:h-[52px] px-7 rounded-xl bg-[#f0efe9] text-[#171b22] text-[15px] font-semibold hover:bg-white hover:shadow-md hover:-translate-y-0.5 inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FilePlus2 className="w-5 h-5 transition-transform duration-200 group-hover:rotate-[-6deg] group-hover:scale-110" />
              <span>{t.home.newScript}</span>
            </button>
            <button
              type="button"
              onClick={(e) => onOpenFile(e.currentTarget)}
              className="gs-press group h-12 sm:h-[52px] px-7 rounded-xl border border-white/25 text-[#f7f7f4] text-[15px] font-medium hover:bg-white/12 hover:-translate-y-0.5 inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FolderOpen className="w-5 h-5 transition-transform duration-200 group-hover:scale-110" />
              <span>{t.home.openProject}</span>
            </button>
          </div>
          </div>
          <img
            src={appIcon}
            alt=""
            aria-hidden="true"
            width={170}
            height={170}
            draggable={false}
            className="gs-hero-icon order-first sm:order-none shrink-0 w-[84px] sm:w-[clamp(110px,16vw,170px)] h-auto select-none"
          />
        </section>
        </div>
        </div>

        {/* Proyectos recientes */}
        <section className="gs-enter" style={{ animationDelay: '70ms' }}>
          <div className="flex items-baseline justify-between mb-3">
            <h2 className="text-lg font-semibold text-[var(--gs-text)]">{t.home.recentTitle}</h2>
            {recents.length > 0 && (
              <span className="text-xs text-[var(--gs-muted)] tabular-nums">
                {recents.length} {recents.length === 1 ? t.common.project : t.common.projects}
              </span>
            )}
          </div>

          {recents.length === 0 ? (
            <div className="rounded-xl border border-[var(--gs-border)] bg-[var(--gs-card-bg)] p-6 text-sm text-[var(--gs-muted)]">
              {t.home.emptyRecentsBefore}
              <span className="font-script">.guion</span>,{' '}
              <span className="font-script">.fountain</span>
              {t.home.emptyRecentsOr}
              <span className="font-script">.txt</span>
              {t.home.emptyRecentsAfter}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {recents.map((entry, idx) => {
                const isSelected = selectedRecentId === entry.id;
                return (
                  <div
                    key={entry.id}
                    style={{ animationDelay: `${90 + idx * 45}ms` }}
                    className={`gs-enter gs-hover-lift rounded-xl border p-1.5 ${
                      isSelected
                        ? 'bg-[var(--gs-card-bg)] border-neutral-500/45 dark:border-neutral-400/45 shadow-md'
                        : 'bg-[var(--gs-card-bg)]/60 border-[var(--gs-border)] hover:border-neutral-400/40 hover:shadow-sm'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectRecent(isSelected ? null : entry.id)}
                        onDoubleClick={(e) => onOpenRecent(entry, e.currentTarget)}
                        className="group flex-1 min-w-0 flex items-center gap-3 px-3 py-2.5 rounded-lg text-left hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
                      >
                        <div className="w-8 h-8 rounded-lg bg-black/8 dark:bg-white/10 text-[var(--gs-text)] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110 group-hover:rotate-[-4deg]">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-semibold text-[var(--gs-text)] truncate">
                            {entry.title || entry.name}
                          </div>
                          <div className="text-xs text-[var(--gs-muted)] truncate">
                            {entry.name}
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums">{formatDate(entry.updatedAt, lang)}</span>
                          </div>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveRecent(entry.id)}
                        title={t.home.removeRecentTitle}
                        aria-label={t.home.removeRecentAria(entry.title || entry.name)}
                        className="gs-press group w-8 h-8 mr-1 rounded-full flex items-center justify-center text-[var(--gs-muted)] hover:text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4 transition-transform duration-200 group-hover:rotate-90" />
                      </button>
                    </div>

                    <div className="gs-accordion" data-open={isSelected ? 'true' : 'false'}>
                      <div>
                        <div className="mt-1.5 mx-2 mb-2 pt-3 border-t border-[var(--gs-border)] flex flex-col gap-2.5">
                          <span className="text-xs font-medium text-[var(--gs-muted)]">
                            {t.home.projectActions}
                          </span>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <button
                              type="button"
                              onClick={(e) => onOpenRecent(entry, e.currentTarget)}
                              className="gs-press h-9 px-3 rounded-lg bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 text-xs font-semibold hover:opacity-90 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                              <span>{t.home.openProject}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onExportRecentComplete(entry)}
                              className="gs-press h-9 px-3 rounded-lg border border-[var(--gs-border)] bg-black/5 dark:bg-white/8 text-[var(--gs-text)] text-xs font-medium hover:bg-black/10 dark:hover:bg-white/14 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <PackageOpen className="w-3.5 h-3.5" />
                              <span>{t.home.exportComplete}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onExportRecentPartial(entry)}
                              className="gs-press h-9 px-3 rounded-lg border border-[var(--gs-border)] bg-black/5 dark:bg-white/8 text-[var(--gs-text)] text-xs font-medium hover:bg-black/10 dark:hover:bg-white/14 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{t.home.exportPartial}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Proyectos en el disco (modo nativo GNOME) */}
        {localNative && (
          <section className="gs-enter flex flex-col gap-3" style={{ animationDelay: '95ms' }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-[var(--gs-text)]">{localHeading}</h2>
                {localDocsRoots.length > 0 && (
                  <p className="text-xs text-[var(--gs-muted)] truncate flex items-center gap-1 mt-0.5">
                    <Folder className="w-3.5 h-3.5 shrink-0 opacity-75" />
                    <span className="truncate">{localDocsRoots.join(' · ')}</span>
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs text-[var(--gs-muted)] tabular-nums">
                  {filteredLocal.length}{' '}
                  {filteredLocal.length === 1 ? t.common.project : t.common.projects}
                </span>
                {onRefreshLocal && (
                  <button
                    type="button"
                    onClick={onRefreshLocal}
                    title={localRefreshLabel}
                    aria-label={localRefreshLabel}
                    className="gs-press w-8 h-8 rounded-lg border border-[var(--gs-border)] bg-[var(--gs-card-bg)] flex items-center justify-center text-[var(--gs-muted)] hover:text-[var(--gs-text)] cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {localProjects.length > 0 && (
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--gs-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={localFilter}
                  onChange={(e) => setLocalFilter(e.target.value)}
                  placeholder={localFilterPh}
                  className="w-full h-9 pl-9 pr-3 rounded-xl border border-[var(--gs-border)] bg-[var(--gs-card-bg)] text-sm text-[var(--gs-text)] placeholder:text-[var(--gs-muted)]/75 focus:outline-none focus:ring-2 focus:ring-neutral-400/40"
                />
              </div>
            )}

            {filteredLocal.length === 0 ? (
              <div className="rounded-xl border border-[var(--gs-border)] bg-[var(--gs-card-bg)] p-5 text-sm text-[var(--gs-muted)]">
                {localEmpty}
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 max-h-[360px] overflow-y-auto pr-1">
                {filteredLocal.map((item) => (
                  <button
                    key={item.path}
                    type="button"
                    onClick={(e) => onOpenLocalProject?.(item, e.currentTarget)}
                    className="gs-hover-lift group w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-[var(--gs-border)] bg-[var(--gs-card-bg)]/70 hover:bg-[var(--gs-card-bg)] hover:border-neutral-400/45 text-left cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-black/8 dark:bg-white/10 text-[var(--gs-text)] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[var(--gs-text)] truncate">
                        {item.title || item.name}
                      </div>
                      <div className="text-xs text-[var(--gs-muted)] truncate">
                        <span>{item.name}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="opacity-85">{item.folder}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="tabular-nums">{formatDate(item.updatedAt, lang)}</span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Quiet shortcut hints */}
        <footer className="gs-enter text-xs text-[var(--gs-muted)] leading-relaxed pt-1 border-t border-[var(--gs-border)]" style={{ animationDelay: '120ms' }}>
          {t.home.shortcutsFooter}
        </footer>
      </div>
    </div>
  );
}
