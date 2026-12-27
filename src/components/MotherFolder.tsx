import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, File, FilePen, Folder, FolderInput, FolderOpen, FolderPlus, PanelRightClose, PanelRightOpen, RefreshCw, Trash2 } from 'lucide-react';
import { FileInfoDialog } from './FileInfoDialog';
import { PanelResizer } from './PanelResizer';

// Ancho de la Carpeta madre: «auto» se ajusta al nombre más largo que se ve
const WIDTH_KEY = 'guionstudio.folderWidth.v1';
const MIN_WIDTH = 272;
const maxWidth = () => Math.max(MIN_WIDTH, Math.min(720, Math.round(window.innerWidth * 0.45)));
const savedWidth = (): number | null => {
  const n = Number(localStorage.getItem(WIDTH_KEY));
  return Number.isFinite(n) && n >= MIN_WIDTH ? n : null;
};
import { folderRequest, fromBase64, toBase64, type FolderEntry as Entry, type FolderReply as Reply } from '../lib/folderBridge';
import { READABLE_EXTS, marksToHighlights, readDocument } from '../lib/importers';
import { buildWorkspaceFile, sectionForPath } from '../lib/exporters';
import type { ExportFormat, ProjectMetadata } from '../types/guion';

export interface MotherFolderActions {
  metadata: ProjectMetadata;
  onOpenFile: (path: string) => void;
  onRenamed: (oldPath: string, newPath: string) => void;
  /** Varios archivos renombrados a la vez (rutas antiguas → nuevas) */
  onReordered: (renamed: Record<string, string>) => void;
  onDeleted: (path: string) => void;
  onApplyMetadata: (metadata: ProjectMetadata) => void;
}

/** Carpetas de producción del proyecto, creadas de verdad en Documentos. */
export function MotherFolder({
  project,
  metadata,
  onOpenFile,
  onRenamed,
  onReordered,
  onDeleted,
  onApplyMetadata,
}: { project: string } & MotherFolderActions) {
  const [open, setOpen] = useState(true);
  const [selected, setSelected] = useState('');
  const [editing, setEditing] = useState('');
  const [deleting, setDeleting] = useState<{ path: string; dir: boolean } | null>(null);
  const [data, setData] = useState<Reply | null>(null);
  const [parent, setParent] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['']));
  const [menu, setMenu] = useState<{ path: string; dir: boolean; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<{ path: string; value: string } | null>(null);
  const [manualWidth, setManualWidth] = useState<number | null>(savedWidth);
  const [autoWidth, setAutoWidth] = useState(MIN_WIDTH);
  const [, setViewport] = useState(0);

  const call = useCallback(
    async (
      action: 'list' | 'create' | 'open' | 'move' | 'rename' | 'version' | 'delete' | 'reorder',
      extra: Record<string, string> = {}
    ) => {
      try {
        const reply = await folderRequest(project, action, extra);
        setData(reply);
        setError('');
        if (reply.saved && extra.path && reply.saved !== extra.path) {
          onRenamed(extra.path, reply.saved);
          setSelected(reply.saved);
        }
        if (reply.renamed && Object.keys(reply.renamed).length) {
          const renamed = reply.renamed;
          onReordered(renamed);
          setSelected((prev) => renamed[prev] ?? prev);
        }
        return true;
      } catch (e) {
        setError(String(e instanceof Error ? e.message : e));
        return false;
      }
    },
    [project, onRenamed, onReordered]
  );

  // Se refresca al volver a la ventana, por si se copiaron archivos desde fuera
  useEffect(() => {
    const refresh = () => void call('list');
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('gs-refresh', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('gs-refresh', refresh);
    };
  }, [call]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('click', close);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const create = async () => {
    if (name.trim() && (await call('create', { parent, name }))) {
      setName('');
      setExpanded((prev) => new Set(prev).add(parent));
    }
  };

  const fileName = (path: string) => path.split('/').pop() ?? '';

  const confirmDelete = async () => {
    if (!deleting) return;
    const { path } = deleting;
    setDeleting(null);
    if (await call('delete', { path })) {
      onDeleted(path);
      if (selected === path || selected.startsWith(`${path}/`)) setSelected('');
      if (parent === path || parent.startsWith(`${path}/`)) setParent('');
    }
  };

  const confirmRename = async () => {
    if (!renaming) return;
    const { path, value } = renaming;
    setRenaming(null);
    await call('rename', { path, name: value });
  };

  // ── Ordenar versiones arrastrando ──
  // La posición de un archivo dentro de su carpeta es su número de versión:
  // el primero es v1. Al soltarlo se renombran todos y se corrige la versión
  // guardada dentro de los archivos que creó GuionStudio.
  const parentOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
  const listRef = useRef<HTMLUListElement>(null);
  const draggedRef = useRef(false);
  const [drag, setDrag] = useState<{ path: string; folder: string; startY: number; dy: number; active: boolean; insert: number } | null>(null);
  const [ordering, setOrdering] = useState(false);

  const siblingsOf = (folder: string) =>
    (data?.entries ?? []).filter((e) => !e.dir && parentOf(e.path) === folder).map((e) => e.path);

  const reorder = async (folder: string, paths: string[]) => {
    setOrdering(true);
    setError('');
    try {
      const contents: Record<string, string> = {};
      for (const [i, path] of paths.entries()) {
        const ext = path.split('.').pop()?.toLowerCase() ?? '';
        const section = sectionForPath(path);
        if (!section || ext === 'pdf' || !READABLE_EXTS.includes(ext)) continue;
        try {
          const raw = await folderRequest(project, 'read', { path });
          const doc = await readDocument(fromBase64(raw.data ?? ''), fileName(path), section === 'Guion' ? 'script' : 'story', raw.text);
          const version = String(i + 1);
          if (!doc.own || doc.metadata.version === version) continue;
          const bytes = await buildWorkspaceFile(
            section,
            doc.text,
            project,
            { ...metadata, ...doc.metadata, version, titulo: undefined },
            ext as ExportFormat,
            marksToHighlights(doc.marks, {})
          );
          contents[fileName(path)] = toBase64(bytes);
        } catch {
          // Si un archivo no se puede leer, solo cambia su nombre
        }
      }
      await call('reorder', {
        folder,
        order: JSON.stringify(paths.map(fileName)),
        contents: JSON.stringify(contents),
      });
    } finally {
      setOrdering(false);
    }
  };

  useEffect(() => {
    if (!drag) return;
    const rows = () =>
      Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-sibling]') ?? []).filter(
        (el) => el.dataset.sibling === drag.folder
      );
    const onMove = (e: PointerEvent) => {
      const dy = e.clientY - drag.startY;
      if (!drag.active && Math.abs(dy) < 5) return;
      // Hueco donde caería: antes de la primera fila cuya mitad queda por debajo del cursor
      const insert = rows().filter((el) => {
        if (el.dataset.path === drag.path) return false;
        const r = el.getBoundingClientRect();
        return r.top + r.height / 2 < e.clientY;
      }).length;
      setDrag({ ...drag, dy, active: true, insert });
    };
    const onUp = () => {
      const current = drag;
      setDrag(null);
      if (!current.active) return;
      draggedRef.current = true;
      window.setTimeout(() => (draggedRef.current = false), 0);
      const before = siblingsOf(current.folder);
      const rest = before.filter((p) => p !== current.path);
      const after = [...rest.slice(0, current.insert), current.path, ...rest.slice(current.insert)];
      if (after.join('\n') !== before.join('\n')) void reorder(current.folder, after);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag]);

  // Línea que marca dónde caerá el archivo
  const dropLine = (path: string): 'before' | 'after' | null => {
    if (!drag?.active || parentOf(path) !== drag.folder || path === drag.path) return null;
    const rest = siblingsOf(drag.folder).filter((p) => p !== drag.path);
    const i = rest.indexOf(path);
    if (i === drag.insert) return 'before';
    if (i === rest.length - 1 && drag.insert === rest.length) return 'after';
    return null;
  };

  // Solo se ven los elementos cuyas carpetas superiores están abiertas
  const visible: Entry[] = [{ path: '', dir: true }, ...(data?.entries ?? [])].filter(({ path }) => {
    if (!path) return true;
    const parts = path.split('/');
    return parts.every((_, i) => expanded.has(parts.slice(0, i).join('/')));
  });

  // Lo que ocupa el nombre más largo visible, con su sangría e iconos
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    let need = 0;
    list.querySelectorAll<HTMLElement>('[data-label]').forEach((span) => {
      const li = span.closest('li');
      if (!li) return;
      const left = span.getBoundingClientRect().left - li.getBoundingClientRect().left;
      need = Math.max(need, left + span.scrollWidth);
    });
    const scrollbar = list.offsetWidth - list.clientWidth;
    // pr-2 de la fila + p-2 de la lista a cada lado + borde
    setAutoWidth(Math.ceil(need + 8 + 16 + scrollbar + 2));
  });

  useEffect(() => {
    const onResize = () => setViewport(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const panelWidth = Math.min(maxWidth(), Math.max(MIN_WIDTH, manualWidth ?? autoWidth));

  const button =
    'gs-press h-8 px-3 rounded-lg border border-[var(--gs-border)] text-xs font-medium inline-flex items-center gap-1.5 hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer';

  if (!open) {
    return (
      <aside className="gs-glass-sidebar border-l shrink-0 p-2">
        <button type="button" className={button} onClick={() => setOpen(true)} title="Mostrar Carpeta madre" aria-label="Mostrar Carpeta madre">
          <PanelRightOpen className="w-3.5 h-3.5" />
        </button>
      </aside>
    );
  }

  return (
    <aside
      className="gs-folder-panel gs-glass-sidebar relative border-l shrink-0 flex flex-col h-full min-h-0 select-none"
      style={{ width: panelWidth }}
    >
      <PanelResizer
        edge="left"
        label="Cambiar el ancho de la Carpeta madre"
        width={() => panelWidth}
        min={MIN_WIDTH}
        max={maxWidth()}
        onResize={setManualWidth}
        onEnd={(w) => localStorage.setItem(WIDTH_KEY, String(w))}
        onReset={() => {
          setManualWidth(null);
          localStorage.removeItem(WIDTH_KEY);
        }}
      />
      <div className="px-4 py-3 border-b border-[var(--gs-border)] flex items-center gap-2">
        <h2 className="flex-1 text-sm font-semibold" title={data?.root}>Carpeta madre</h2>
        <button type="button" className={button} onClick={() => void call('list')} title="Actualizar" aria-label="Actualizar">
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
        <button type="button" className={button} onClick={() => setOpen(false)} title="Ocultar" aria-label="Ocultar Carpeta madre">
          <PanelRightClose className="w-3.5 h-3.5" />
        </button>
      </div>

      <ul ref={listRef} className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-0.5" onScroll={() => setMenu(null)}>
        {visible.map(({ path, dir }) => {
          const depth = path ? path.split('/').length : 0;
          const label = path ? fileName(path) : 'Carpeta madre';
          const isOpen = expanded.has(path);
          const line = !dir ? dropLine(path) : null;
          const lifted = drag?.active && drag.path === path;
          return (
            <li
              key={path}
              data-sibling={dir ? undefined : parentOf(path)}
              data-path={path}
              className="relative"
              style={lifted ? { transform: `translateY(${drag.dy}px)`, zIndex: 10 } : undefined}
            >
              {line && (
                <span
                  aria-hidden="true"
                  className={`absolute left-1 right-1 h-0.5 rounded-full bg-[rgb(1,92,171)] pointer-events-none ${line === 'before' ? '-top-px' : '-bottom-px'}`}
                />
              )}
              {renaming?.path === path ? (
                <input
                  autoFocus
                  value={renaming.value}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => setRenaming({ path, value: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void confirmRename();
                    if (e.key === 'Escape') setRenaming(null);
                  }}
                  onBlur={() => setRenaming(null)}
                  aria-label="Nuevo nombre"
                  className="w-full h-8 px-2 rounded-lg border border-[var(--gs-border)] bg-transparent text-sm select-text"
                />
              ) : (
                <button
                  type="button"
                  title={dir ? path || data?.root : `${path}\nArrastra para cambiar su número de versión`}
                  onPointerDown={(e) => {
                    if (dir || e.button !== 0 || ordering) return;
                    setDrag({ path, folder: parentOf(path), startY: e.clientY, dy: 0, active: false, insert: 0 });
                  }}
                  onClick={() => {
                    if (draggedRef.current) return;
                    if (!dir) {
                      setSelected(path);
                      // Los archivos de un espacio de trabajo se cargan en el programa
                      const ext = path.split('.').pop()?.toLowerCase() ?? '';
                      if (ext === 'guion' || (sectionForPath(path) && READABLE_EXTS.includes(ext))) onOpenFile(path);
                      return;
                    }
                    setParent(path);
                    setExpanded((prev) => {
                      const next = new Set(prev);
                      if (path && next.has(path) && parent === path) next.delete(path);
                      else next.add(path);
                      return next;
                    });
                  }}
                  onDoubleClick={() => {
                    if (!dir && !sectionForPath(path) && !path.endsWith('.guion')) void call('open', { path });
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    if (!path) return;
                    if (!dir) setSelected(path);
                    setMenu({
                      path,
                      dir,
                      x: Math.min(e.clientX, window.innerWidth - 200),
                      y: Math.min(e.clientY, window.innerHeight - 180),
                    });
                  }}
                  style={{ paddingLeft: 6 + depth * 14 }}
                  className={`w-full text-left rounded-lg py-1.5 pr-2 text-sm flex items-center gap-1.5 touch-none ${
                    lifted ? 'cursor-grabbing bg-[var(--gs-card-bg)] shadow-lg ring-1 ring-[var(--gs-border)]' : 'cursor-pointer'
                  } ${
                    (dir ? parent === path : selected === path) ? 'bg-black/10 dark:bg-white/14 font-semibold' : 'hover:bg-black/5 dark:hover:bg-white/8'
                  }`}
                >
                  {dir ? (
                    <>
                      <ChevronRight className={`w-3 h-3 shrink-0 transition-transform ${isOpen ? 'rotate-90' : ''}`} />
                      <Folder className="w-4 h-4 shrink-0" style={{ color: 'rgb(1,92,171)' }} />
                    </>
                  ) : (
                    <File className="w-4 h-4 shrink-0 ml-[18px] opacity-70" />
                  )}
                  <span data-label className="truncate">{label}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {menu &&
        createPortal(
          <div
            role="menu"
            className="gs-glass-popover fixed z-[80] w-48 rounded-lg p-1 flex flex-col text-sm text-[var(--gs-text)]"
            style={{ left: menu.x, top: menu.y }}
          >
            {(menu.dir
              ? [
                  ['Abrir en Archivos', () => void call('open', { path: menu.path })],
                  ['Mover a la papelera…', () => setDeleting({ path: menu.path, dir: true })],
                ]
              : [
                  ['Abrir en otra aplicación', () => void call('open', { path: menu.path })],
                  ['Editar información…', () => setEditing(menu.path)],
                  ['Cambiar nombre', () => setRenaming({ path: menu.path, value: fileName(menu.path).replace(/(?!^)\.[^.]*$/, '') })],
                  ['Asignar versión', () => void call('version', { path: menu.path })],
                  ['Mover a la papelera…', () => setDeleting({ path: menu.path, dir: false })],
                ]
            ).map(([label, action]) => (
              <button
                key={label as string}
                type="button"
                role="menuitem"
                onClick={action as () => void}
                className="text-left rounded-md px-3 py-2 hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
              >
                {label as string}
              </button>
            ))}
          </div>,
          document.body
        )}

      {deleting &&
        createPortal(
          <div
            className="fixed inset-0 z-[85] flex items-center justify-center bg-black/35 p-4 text-[var(--gs-text)]"
            onKeyDown={(e) => e.key === 'Escape' && setDeleting(null)}
          >
            <div role="alertdialog" aria-label="Mover a la papelera" className="gs-glass-popover rounded-xl w-full max-w-[380px] p-5 flex flex-col gap-3">
              <h2 className="text-base font-bold">¿Mover a la papelera?</h2>
              <p className="text-sm break-all">
                {deleting.dir ? 'La carpeta' : 'El archivo'} «{fileName(deleting.path)}»
                {deleting.dir ? ' y todo lo que contiene' : ''} se moverá a la papelera del sistema. Podrás recuperarlo desde allí.
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" autoFocus className="h-8 px-4 rounded-lg border border-[var(--gs-border)] text-xs font-medium cursor-pointer" onClick={() => setDeleting(null)}>
                  Cancelar
                </button>
                <button type="button" className="h-8 px-4 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer hover:bg-red-700" onClick={() => void confirmDelete()}>
                  Mover a la papelera
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {editing && (
        <FileInfoDialog
          project={project}
          path={editing}
          projectMetadata={metadata}
          onApplyToProject={onApplyMetadata}
          onSaved={(oldPath, reply) => {
            setData(reply);
            if (reply.saved) {
              onRenamed(oldPath, reply.saved);
              setSelected(reply.saved);
            }
          }}
          onClose={() => setEditing('')}
        />
      )}

      <div className="p-3 border-t border-[var(--gs-border)] flex flex-col gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            className={`${button} flex-1 justify-center disabled:opacity-40`}
            disabled={!data?.entries.some((e) => !e.dir && e.path === selected)}
            onClick={() => setEditing(selected)}
          >
            <FilePen className="w-3.5 h-3.5" /> Editar información
          </button>
          <button
            type="button"
            className={`${button} justify-center disabled:opacity-40`}
            disabled={!data?.entries.some((e) => !e.dir && e.path === selected)}
            onClick={() => setDeleting({ path: selected, dir: false })}
            title="Mover el archivo seleccionado a la papelera"
            aria-label="Borrar archivo"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
        {ordering && <p className="text-xs text-[var(--gs-muted)]">Numerando versiones…</p>}
        {error && <p className="text-xs text-red-600 break-words">{error}</p>}
        {!error && data?.notice && <p className="text-xs text-[var(--gs-muted)] break-words">{data.notice}</p>}
        <p className="text-[11px] text-[var(--gs-muted)]">Arrastra los archivos dentro de su carpeta: el primero es la versión 1.</p>
        <p className="text-[11px] text-[var(--gs-muted)] break-all">{data?.root}</p>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void create()}
          placeholder={`Nueva carpeta en ${parent.split('/').pop() || 'Carpeta madre'}`}
          className="w-full h-8 px-3 rounded-lg border border-[var(--gs-border)] bg-transparent text-xs select-text"
        />
        <button type="button" className={`${button} justify-center`} onClick={() => void create()}>
          <FolderPlus className="w-3.5 h-3.5" /> Crear carpeta
        </button>
        <button type="button" className={`${button} justify-center`} onClick={() => void call('open', { path: parent })}>
          <FolderOpen className="w-3.5 h-3.5" /> Abrir en Archivos
        </button>
        <button type="button" className={`${button} justify-center`} onClick={() => void call('move')}>
          <FolderInput className="w-3.5 h-3.5" /> Cambiar ubicación
        </button>
      </div>
    </aside>
  );
}
