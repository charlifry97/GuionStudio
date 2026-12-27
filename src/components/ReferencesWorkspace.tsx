import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, Film, FolderOpen, Images, RefreshCw } from 'lucide-react';
import { MediaThumb } from './MediaThumb';
import { MotherFolder, type MotherFolderActions } from './MotherFolder';
import { StructureResizer } from './PanelResizer';
import { folderRequest, foldersBridge, type FolderReply } from '../lib/folderBridge';

const FOLDER = 'Referencias';
const PHOTO = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg', 'avif'];
const VIDEO = ['mp4', 'm4v', 'webm', 'mov', 'mkv', 'ogv', 'avi'];

type Item = { path: string; name: string; group: string; kind: 'photo' | 'video' };

const extOf = (path: string) => path.split('.').pop()?.toLowerCase() ?? '';

/** Fotos y vídeos de la carpeta Referencias: lista con miniaturas y un visor grande. */
export function ReferencesWorkspace({
  projectTitle,
  sidebarVisible,
  folder,
}: {
  projectTitle: string;
  sidebarVisible: boolean;
  folder: MotherFolderActions;
}) {
  const [reply, setReply] = useState<FolderReply | null>(null);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [failed, setFailed] = useState('');
  // Inicio de un deslizamiento con el dedo sobre el visor
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const native = Boolean(foldersBridge());

  const refresh = useCallback(async () => {
    if (!foldersBridge()) return;
    try {
      setReply(await folderRequest(projectTitle, 'list'));
      setError('');
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    }
  }, [projectTitle]);

  // Se relee al volver a la ventana, por si se copiaron archivos desde fuera
  useEffect(() => {
    void refresh();
    const again = () => void refresh();
    window.addEventListener('focus', again);
    window.addEventListener('gs-refresh', again);
    return () => {
      window.removeEventListener('focus', again);
      window.removeEventListener('gs-refresh', again);
    };
  }, [refresh]);

  const items: Item[] = useMemo(
    () =>
      (reply?.entries ?? [])
        .filter((e) => !e.dir && e.path.startsWith(`${FOLDER}/`))
        .map((e) => {
          const ext = extOf(e.path);
          const kind = PHOTO.includes(ext) ? 'photo' : VIDEO.includes(ext) ? 'video' : null;
          const parts = e.path.split('/');
          return kind
            ? { path: e.path, name: parts[parts.length - 1], group: parts.slice(1, -1).join(' / '), kind }
            : null;
        })
        .filter((i): i is Item => i !== null),
    [reply]
  );

  const current = items.find((i) => i.path === selected) ?? items[0] ?? null;
  const index = current ? items.indexOf(current) : -1;
  const src = (path: string) =>
    reply?.media ? `${reply.media}?p=${encodeURIComponent(`${reply.root}/${path}`)}` : '';

  const go = useCallback(
    (step: number) => {
      if (!items.length) return;
      const next = items[(Math.max(0, index) + step + items.length) % items.length];
      setSelected(next.path);
      setFailed('');
    },
    [items, index]
  );

  // Flechas izquierda/derecha para pasar de una referencia a otra
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('input, textarea, [contenteditable="true"], video')) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') go(1);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') go(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  const openFolder = () => void folderRequest(projectTitle, 'open', { path: FOLDER }).catch(() => {});
  const openOutside = (path: string) => void folderRequest(projectTitle, 'open', { path }).catch(() => {});

  const button =
    'gs-press h-8 px-3 rounded-lg border border-[var(--gs-border)] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer disabled:opacity-40';

  let lastGroup: string | null = null;

  return (
    <div className="flex-1 min-w-0 flex h-full min-h-0">
      <div className="gs-sidebar-shell h-full min-h-0" data-open={sidebarVisible ? 'true' : 'false'}>
        <aside className="gs-glass-sidebar relative border-r w-[var(--gs-structure-w,272px)] shrink-0 flex flex-col h-full min-h-0 select-none">
          <StructureResizer />
          <div className="px-4 py-3 border-b border-[var(--gs-border)] flex items-center gap-2">
            <h2 className="flex-1 text-sm font-semibold text-[var(--gs-text)]">Medias</h2>
            <span className="text-xs text-[var(--gs-muted)] tabular-nums">{items.length}</span>
            <button type="button" className={button} onClick={() => void refresh()} title="Actualizar" aria-label="Actualizar">
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 grid grid-cols-2 gap-2 content-start">
            {items.map((item) => {
              const header = item.group !== lastGroup && item.group ? item.group : null;
              lastGroup = item.group;
              const active = current?.path === item.path;
              return (
                <div key={item.path} className="contents">
                  {header && (
                    <div className="col-span-2 px-1 pt-2 text-[11px] font-semibold text-[var(--gs-muted)] truncate">{header}</div>
                  )}
                  <button
                    type="button"
                    title={item.name}
                    onClick={() => {
                      setSelected(item.path);
                      setFailed('');
                    }}
                    onDoubleClick={() => openOutside(item.path)}
                    className={`gs-card group text-left rounded-lg overflow-hidden border cursor-pointer ${
                      active ? 'border-[rgb(1,92,171)] ring-2 ring-[rgb(1,92,171)]/40' : 'border-[var(--gs-border)]'
                    } bg-[var(--gs-card-bg)]`}
                  >
                    <div className="relative aspect-[4/3] bg-black/8 dark:bg-white/6 overflow-hidden">
                      {/* Miniatura reducida (nunca la foto original ni un <video>): ahorra mucha memoria */}
                      <MediaThumb
                        kind={item.kind}
                        path={item.path}
                        root={reply?.root ?? ''}
                        media={reply?.media ?? ''}
                        original={src(item.path)}
                      />
                    </div>
                    <div className="px-2 py-1.5 flex items-center gap-1 text-[11px] text-[var(--gs-text)]">
                      {item.kind === 'video' ? <Film className="w-3 h-3 shrink-0 opacity-60" /> : <Images className="w-3 h-3 shrink-0 opacity-60" />}
                      <span className="truncate">{item.name}</span>
                    </div>
                  </button>
                </div>
              );
            })}
          </div>

          <div className="p-3 border-t border-[var(--gs-border)] flex flex-col gap-2">
            <button type="button" className={`${button} justify-center`} onClick={openFolder} disabled={!native}>
              <FolderOpen className="w-3.5 h-3.5" /> Abrir carpeta Referencias
            </button>
            <p className="text-[11px] text-[var(--gs-muted)]">Copia fotos y vídeos en esa carpeta y aparecerán aquí.</p>
          </div>
        </aside>
      </div>

      {/* Visor */}
      <section className="flex-1 min-w-0 flex flex-col min-h-0">
        {current ? (
          <>
            <div className="gs-glass-toolbar border-b px-4 h-12 flex items-center gap-2 shrink-0">
              <button type="button" className={button} onClick={() => go(-1)} disabled={items.length < 2} title="Anterior (←)" aria-label="Anterior">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button type="button" className={button} onClick={() => go(1)} disabled={items.length < 2} title="Siguiente (→)" aria-label="Siguiente">
                <ChevronRight className="w-4 h-4" />
              </button>
              <div className="flex-1 min-w-0 text-sm font-semibold truncate text-[var(--gs-text)]" title={current.path}>
                {current.name}
              </div>
              <span className="text-xs text-[var(--gs-muted)] tabular-nums">
                {index + 1} / {items.length}
              </span>
              <button type="button" className={button} onClick={() => openOutside(current.path)}>
                <ExternalLink className="w-3.5 h-3.5" /> Abrir en otra aplicación
              </button>
            </div>
            <div
              className="group/visor relative flex-1 min-h-0 flex items-center justify-center p-6 bg-black/4 dark:bg-black/20"
              // En el móvil, deslizar a izquierda o derecha pasa de archivo
              onTouchStart={(e) => {
                swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
              }}
              onTouchEnd={(e) => {
                const start = swipe.current;
                swipe.current = null;
                if (!start || items.length < 2) return;
                const dx = e.changedTouches[0].clientX - start.x;
                const dy = e.changedTouches[0].clientY - start.y;
                if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
              }}
            >
              {items.length > 1 && (
                <>
                  {/* Anterior y siguiente sobre el propio visor */}
                  <button
                    type="button"
                    onClick={() => go(-1)}
                    title="Anterior (←)"
                    aria-label="Archivo anterior"
                    className="gs-press absolute left-3 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center shadow-lg backdrop-blur-sm opacity-80 group-hover/visor:opacity-100 transition-opacity cursor-pointer"
                  >
                    <ChevronLeft className="w-6 h-6" strokeWidth={2.5} />
                  </button>
                  <button
                    type="button"
                    onClick={() => go(1)}
                    title="Siguiente (→)"
                    aria-label="Archivo siguiente"
                    className="gs-press absolute right-3 top-1/2 -translate-y-1/2 z-10 w-11 h-11 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center shadow-lg backdrop-blur-sm opacity-80 group-hover/visor:opacity-100 transition-opacity cursor-pointer"
                  >
                    <ChevronRight className="w-6 h-6" strokeWidth={2.5} />
                  </button>
                </>
              )}
              {failed === current.path ? (
                <div className="text-center text-sm text-[var(--gs-muted)] flex flex-col items-center gap-3">
                  <p>Este archivo no se puede mostrar aquí.</p>
                  <button type="button" className={button} onClick={() => openOutside(current.path)}>
                    <ExternalLink className="w-3.5 h-3.5" /> Abrir en otra aplicación
                  </button>
                </div>
              ) : current.kind === 'photo' ? (
                <img
                  key={current.path}
                  src={src(current.path)}
                  alt={current.name}
                  onError={() => setFailed(current.path)}
                  className="gs-pop max-w-full max-h-full object-contain rounded-lg shadow-lg"
                />
              ) : (
                <video
                  key={current.path}
                  src={src(current.path)}
                  controls
                  playsInline
                  onError={() => setFailed(current.path)}
                  className="gs-pop max-w-full max-h-full rounded-lg shadow-lg bg-black"
                />
              )}
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center p-8">
            <div className="max-w-[360px] text-center flex flex-col items-center gap-3 text-[var(--gs-text)]">
              <Images className="w-10 h-10 opacity-40" />
              <h2 className="text-base font-semibold">Todavía no hay medias</h2>
              <p className="text-sm text-[var(--gs-muted)]">
                {native
                  ? 'Copia fotos y vídeos en la carpeta Referencias de la Carpeta madre y aparecerán aquí.'
                  : 'Las referencias solo están disponibles en la aplicación instalada.'}
              </p>
              {error && <p className="text-xs text-red-600">{error}</p>}
              {native && (
                <button type="button" className={button} onClick={openFolder}>
                  <FolderOpen className="w-3.5 h-3.5" /> Abrir carpeta Referencias
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <MotherFolder key={projectTitle} project={projectTitle} {...folder} />
    </div>
  );
}
