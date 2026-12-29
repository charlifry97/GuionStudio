import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, CopyX, Layers, File, FilePen, FilePlus, Folder, FolderInput, FolderOpen, FolderPlus, PanelRightClose, RefreshCw, Trash2, Wifi } from 'lucide-react';
import { findDuplicates, type Duplicate } from '../lib/duplicates';
import { findVersionGroups, type VersionGroup } from '../lib/versionGroups';
import { useI18n } from '../contexts/I18nContext';
import { VersionsDialog } from './VersionsDialog';
import { LanSyncDialog } from './LanSyncDialog';
import { isAndroidApp } from '../lib/androidBridge';
import { androidStorage, requestAndroidStorage } from '../lib/androidFolders';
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
import { folderRequest, foldersBridge, fromBase64, toBase64, type FolderEntry as Entry, type FolderReply as Reply } from '../lib/folderBridge';
import { READABLE_EXTS, marksToHighlights, readDocument } from '../lib/importers';
import { buildWorkspaceFile, sectionForPath } from '../lib/exporters';
import type { ExportFormat, ProjectMetadata } from '../types/guion';
import { FORMAT_EXTENSIONS, loadCompleteFormat } from '../lib/constants';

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
  initiallyOpen = true,
}: { project: string; /** En Guion empieza recogida para dejar sitio a la hoja */ initiallyOpen?: boolean } & MotherFolderActions) {
  const [open, setOpen] = useState(initiallyOpen);
  const [selected, setSelected] = useState('');
  const [editing, setEditing] = useState('');
  const [deleting, setDeleting] = useState<{ path: string; dir: boolean } | null>(null);
  // Detector de duplicados: progreso de la lectura, resultado por confirmar y aviso final
  const [dupScan, setDupScan] = useState<{ done: number; total: number } | null>(null);
  const [dups, setDups] = useState<Duplicate[] | null>(null);
  const { t: tr } = useI18n();
  const [versions, setVersions] = useState<VersionGroup[] | null>(null);
  const [dupNotice, setDupNotice] = useState('');
  // Papel nuevo: nombre y formato del archivo que se va a crear en la carpeta seleccionada
  const [newPaper, setNewPaper] = useState<{ name: string; fmt: ExportFormat } | null>(null);
  const [data, setData] = useState<Reply | null>(null);
  const [parent, setParent] = useState('');
  // Carpeta nueva: el nombre se pide en una ventanita (null = cerrada)
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['']));
  const [menu, setMenu] = useState<{ path: string; dir: boolean; x: number; y: number } | null>(null);
  // Cuándo se abrió el menú por pulsación larga (para no cerrarlo con el clic del mismo toque)
  const menuAtRef = useRef(0);
  const [renaming, setRenaming] = useState<{ path: string; value: string } | null>(null);
  const [manualWidth, setManualWidth] = useState<number | null>(savedWidth);
  const [autoWidth, setAutoWidth] = useState(MIN_WIDTH);
  const [, setViewport] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const syncButton = useRef<HTMLButtonElement>(null);
  const android = isAndroidApp();
  // Android: ¿la Carpeta madre está ya en Documentos/GuionStudio (con permiso)?
  const [storageOk, setStorageOk] = useState(true);
  useEffect(() => {
    if (!android) return;
    const check = () =>
      void androidStorage().then((s) => {
        setStorageOk((prev) => {
          // Al conceder el permiso se pasa a Documentos: se vuelve a leer la carpeta
          if (!prev && s.granted) window.dispatchEvent(new Event('gs-refresh'));
          return s.granted;
        });
      });
    check();
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [android]);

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
    // El clic que llega al levantar el dedo tras una pulsación larga no debe cerrarlo
    const onClick = () => {
      if (Date.now() - menuAtRef.current > 600) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('click', onClick);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onClick);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const create = async () => {
    const folder = (name ?? '').trim();
    setName(null);
    if (folder && (await call('create', { parent, name: folder }))) {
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

  /** Crea un archivo vacío en la carpeta seleccionada, sin pisar ninguno que ya exista, y lo abre */
  const createPaper = async () => {
    if (!newPaper) return;
    const { fmt } = newPaper;
    const stem = newPaper.name.trim().replace(/\.[a-z0-9]+$/i, '').replace(/[\\/:*?"<>|]/g, '') || 'Papel nuevo';
    setNewPaper(null);
    const prefix = parent ? `${parent}/` : '';
    const taken = new Set((data?.entries ?? []).map((e) => e.path.toLowerCase()));
    let file = `${stem}.${fmt}`;
    for (let n = 2; taken.has(`${prefix}${file}`.toLowerCase()); n++) file = `${stem} ${n}.${fmt}`;
    const section = sectionForPath(`${prefix}${file}`) ?? 'Sinopsis';
    try {
      const bytes = await buildWorkspaceFile(section, '', project, metadata, fmt, undefined, true);
      const reply = await folderRequest(project, 'save', { folder: parent, name: file, data: toBase64(bytes) });
      setData(reply);
      setError('');
      if (reply.saved) {
        setSelected(reply.saved);
        setExpanded((prev) => new Set(prev).add(parent));
        // Se abre para escribir en él si es de un espacio de trabajo (Guion, Sinopsis…)
        if (sectionForPath(reply.saved) && fmt !== 'pdf') onOpenFile(reply.saved);
      }
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    }
  };

  useEffect(() => {
    if (!dupNotice) return;
    const t = window.setTimeout(() => setDupNotice(''), 4000);
    return () => window.clearTimeout(t);
  }, [dupNotice]);

  const scanDuplicates = async () => {
    if (dupScan) return;
    setDupNotice('');
    setDupScan({ done: 0, total: 0 });
    try {
      const fresh = await folderRequest(project, 'list');
      setData(fresh);
      const found = await findDuplicates(project, fresh.entries, (done, total) => setDupScan({ done, total }));
      if (found.length) setDups(found);
      else setDupNotice('No hay archivos duplicados.');
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setDupScan(null);
    }
  };

  const removeDuplicates = async () => {
    if (!dups) return;
    const list = dups;
    setDups(null);
    let removed = 0;
    for (const { remove } of list) {
      if (await call('delete', { path: remove })) {
        onDeleted(remove);
        if (selected === remove) setSelected('');
        removed += 1;
      }
    }
    setDupNotice(
      removed === 1 ? 'Se ha eliminado 1 duplicado; se ha quedado el más antiguo.' : `Se han eliminado ${removed} duplicados; se han quedado los más antiguos.`
    );
  };

  const scanVersions = async () => {
    if (dupScan) return;
    setDupNotice('');
    setDupScan({ done: 0, total: 0 });
    try {
      const fresh = await folderRequest(project, 'list');
      setData(fresh);
      const found = await findVersionGroups(project, fresh.entries, (done, total) => setDupScan({ done, total }));
      if (found.length) setVersions(found);
      else setDupNotice(tr.versions.none);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setDupScan(null);
    }
  };

  const removeVersions = async (paths: string[]) => {
    setVersions(null);
    let removed = 0;
    for (const path of paths) {
      if (await call('delete', { path })) {
        onDeleted(path);
        if (selected === path) setSelected('');
        removed += 1;
      }
    }
    setDupNotice(tr.versions.done(removed));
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
  const [drag, setDrag] = useState<{
    path: string;
    folder: string;
    startY: number;
    dy: number;
    active: boolean;
    insert: number;
    /** Arrastre con el dedo (tras mantener pulsado) */
    touch?: boolean;
    /** scrollTop de la lista al cogerlo: lo que se desplace mientras se arrastra también cuenta */
    scroll0?: number;
    /** Dónde se cogió, para abrir ahí el menú si se suelta sin moverlo */
    x?: number;
    moved?: boolean;
  } | null>(null);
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

  // ── Con el dedo: mantener pulsado ──
  // Un archivo vibra y se levanta: si el dedo se mueve, se arrastra para cambiar su versión;
  // si se suelta sin moverlo, se abre su menú. Una carpeta abre su menú. Moverse antes es
  // desplazar la lista. Con ratón todo sigue igual.
  const LONG_PRESS_MS = 350;
  const pressRef = useRef<{ timer: number; path: string; dir: boolean; x: number; y: number; lastX: number; lastY: number } | null>(null);
  const lastYRef = useRef(0);
  const holdRef = useRef(false); // mientras está cogido, la lista no se desplaza con el dedo
  const touchAtRef = useRef(0); // último toque: el «contextmenu» del sistema se ignora

  const cancelPress = () => {
    if (pressRef.current) window.clearTimeout(pressRef.current.timer);
    pressRef.current = null;
  };

  const openMenuAt = (path: string, dir: boolean, x: number, y: number) => {
    menuAtRef.current = Date.now();
    if (!dir) setSelected(path);
    setMenu({ path, dir, x: Math.min(x, window.innerWidth - 200), y: Math.min(y, window.innerHeight - 180) });
  };

  const startPress = (path: string, dir: boolean, x: number, y: number) => {
    cancelPress();
    const timer = window.setTimeout(() => {
      const pending = pressRef.current;
      pressRef.current = null;
      if (!pending) return;
      // Con un diálogo abierto (borrar, editar información…) no se coge nada
      if (editing || deleting || renaming || newPaper || dups || name !== null || document.querySelector('.gs-modal-backdrop, [role="alertdialog"]')) return;
      navigator.vibrate?.(12);
      // Al soltar llega un clic: no debe abrir el archivo ni plegar la carpeta
      draggedRef.current = true;
      if (pending.dir || ordering) {
        openMenuAt(pending.path, pending.dir, pending.lastX, pending.lastY);
        return;
      }
      holdRef.current = true;
      document.documentElement.classList.add('gs-card-dragging');
      setSelected(pending.path);
      lastYRef.current = pending.lastY;
      const folder = parentOf(pending.path);
      setDrag({
        path: pending.path,
        folder,
        startY: pending.lastY,
        dy: 0,
        active: true,
        insert: Math.max(0, siblingsOf(folder).indexOf(pending.path)),
        touch: true,
        scroll0: listRef.current?.scrollTop ?? 0,
        x: pending.lastX,
        moved: false,
      });
    }, LONG_PRESS_MS);
    pressRef.current = { timer, path, dir, x, y, lastX: x, lastY: y };
  };

  // Mientras se espera la pulsación larga: moverse o soltar la anula
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const pending = pressRef.current;
      if (!pending || e.pointerType !== 'touch') return;
      pending.lastX = e.clientX;
      pending.lastY = e.clientY;
      if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > 8) cancelPress();
    };
    const onEnd = (e: PointerEvent) => {
      if (e.pointerType === 'touch') touchAtRef.current = Date.now();
      cancelPress();
      // El clic que sigue a una pulsación larga ya llegó (o no llegará): se vuelve a permitir
      window.setTimeout(() => {
        if (!holdRef.current) draggedRef.current = false;
      }, 400);
    };
    const holdScroll = (e: TouchEvent) => {
      if (holdRef.current) e.preventDefault();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
    window.addEventListener('touchmove', holdScroll, { passive: false });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      window.removeEventListener('touchmove', holdScroll);
      cancelPress();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!drag) return;
    const list = listRef.current;
    const rows = () =>
      Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-sibling]') ?? []).filter(
        (el) => el.dataset.sibling === drag.folder
      );
    const moveTo = (clientY: number) => {
      const scrolled = drag.touch && list ? list.scrollTop - (drag.scroll0 ?? 0) : 0;
      const dy = clientY - drag.startY + scrolled;
      if (!drag.active && Math.abs(dy) < 5) return;
      // Hueco donde caería: antes de la primera fila cuya mitad queda por debajo del cursor
      const insert = rows().filter((el) => {
        if (el.dataset.path === drag.path) return false;
        const r = el.getBoundingClientRect();
        return r.top + r.height / 2 < clientY;
      }).length;
      setDrag({ ...drag, dy, active: true, insert, moved: drag.moved || Math.abs(dy) >= 6 });
    };
    const onMove = (e: PointerEvent) => {
      lastYRef.current = e.clientY;
      moveTo(e.clientY);
    };
    const onUp = () => {
      const current = drag;
      setDrag(null);
      if (!current.active) return;
      draggedRef.current = true;
      window.setTimeout(() => (draggedRef.current = false), 0);
      // Con el dedo, soltar sin haberlo movido abre su menú (como mantener pulsado en el móvil)
      if (current.touch && !current.moved) {
        openMenuAt(current.path, false, current.x ?? 0, current.startY);
        return;
      }
      const before = siblingsOf(current.folder);
      const rest = before.filter((p) => p !== current.path);
      const after = [...rest.slice(0, current.insert), current.path, ...rest.slice(current.insert)];
      if (after.join('\n') !== before.join('\n')) void reorder(current.folder, after);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    // Un toque cancelado (p. ej. el sistema pasa a desplazar la lista) no reordena nada
    const onCancel = () => setDrag(null);
    window.addEventListener('pointercancel', onCancel);

    // Con el dedo, cerca del borde superior o inferior la lista se desplaza sola
    let frame = 0;
    if (drag.touch) {
      const EDGE = 48;
      const tick = () => {
        if (list) {
          const r = list.getBoundingClientRect();
          const y = lastYRef.current;
          const speed =
            y < r.top + EDGE ? -Math.ceil((r.top + EDGE - y) / 6) : y > r.bottom - EDGE ? Math.ceil((y - (r.bottom - EDGE)) / 6) : 0;
          if (speed) {
            const before = list.scrollTop;
            list.scrollTop = before + speed;
            if (list.scrollTop !== before) moveTo(y);
          }
        }
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      cancelAnimationFrame(frame);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag]);

  // Al terminar un arrastre con el dedo, la lista vuelve a desplazarse y los paneles a moverse
  useEffect(() => {
    if (drag?.touch) return;
    holdRef.current = false;
    document.documentElement.classList.remove('gs-card-dragging');
  }, [drag?.touch]);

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
  // Botón cuadrado de solo icono para la fila de acciones
  const square =
    'gs-press w-9 h-9 shrink-0 rounded-lg border border-[var(--gs-border)] inline-flex items-center justify-center hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer';

  if (!open) {
    // Recogida: no ocupa columna; solo sobresale una pestaña del borde derecho
    return (
      <aside className="gs-glass-sidebar gs-folder-collapsed border-l relative w-0 shrink-0 overflow-visible">
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="Mostrar Carpeta madre"
          aria-label="Mostrar Carpeta madre"
          className="gs-folder-tab absolute right-0 top-1/2 -translate-y-1/2 z-30 flex flex-col items-center gap-2 py-3.5 px-1.5 rounded-l-xl border border-r-0 border-[var(--gs-border)] bg-[var(--gs-chrome-bg)] text-[var(--gs-text)] shadow-md cursor-pointer"
        >
          <Folder className="w-4 h-4 shrink-0" style={{ color: 'var(--gs-folder)' }} />
          <span className="gs-folder-tab-label text-[11px] font-semibold tracking-wide">Carpeta madre</span>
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
        {/* Siempre a la vista; sin el puente nativo (navegador) se ve desactivado */}
        <span
          className="flex"
          title={foldersBridge() ? 'Sincronización LAN: pasar Carpetas madre y proyectos entre el móvil y el PC por wifi' : 'Sincronización LAN: disponible en la aplicación instalada'}
        >
          <button
            ref={syncButton}
            type="button"
            className={`${button} disabled:opacity-40 disabled:pointer-events-none ${syncing ? 'bg-black/8 dark:bg-white/10' : ''}`}
            disabled={!foldersBridge()}
            aria-expanded={syncing}
            aria-label="Sincronización LAN"
            onClick={() => setSyncing((v) => !v)}
          >
            <Wifi className="w-3.5 h-3.5" />
          </button>
        </span>
        <button type="button" className={button} onClick={() => setOpen(false)} title="Ocultar" aria-label="Ocultar Carpeta madre">
          <PanelRightClose className="w-3.5 h-3.5" />
        </button>
      </div>

      <ul ref={listRef} className="flex-1 min-h-[72px] overflow-y-auto p-2 flex flex-col gap-0.5" onScroll={() => setMenu(null)}>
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
                    if (e.button !== 0) return;
                    // Con el dedo hay que mantener pulsado: deslizar sigue desplazando la lista
                    if (e.pointerType === 'touch') {
                      touchAtRef.current = Date.now();
                      if (path) startPress(path, dir, e.clientX, e.clientY);
                      return;
                    }
                    if (dir || ordering) return;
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
                    // En el móvil el menú lo abre la pulsación larga (sin duplicarlo con el del sistema)
                    if (pressRef.current || drag?.touch || Date.now() - touchAtRef.current < 800) return;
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
                      <Folder className="w-4 h-4 shrink-0" style={{ color: 'var(--gs-folder)' }} />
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
            )
              // En Android no hay otras aplicaciones a las que abrir ni papelera
              .filter(([label]) => !android || !String(label).startsWith('Abrir'))
              .map(([label, action]) => [android && String(label).startsWith('Mover a la papelera') ? 'Borrar…' : label, action])
              .map(([label, action]) => (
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
              <h2 className="text-base font-bold">{android ? '¿Borrar?' : '¿Mover a la papelera?'}</h2>
              <p className="text-sm break-all">
                {deleting.dir ? 'La carpeta' : 'El archivo'} «{fileName(deleting.path)}»
                {deleting.dir ? ' y todo lo que contiene' : ''}
                {android
                  ? ' se borrará del móvil definitivamente.'
                  : ' se moverá a la papelera del sistema. Podrás recuperarlo desde allí.'}
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" autoFocus className="h-8 px-4 rounded-lg border border-[var(--gs-border)] text-xs font-medium cursor-pointer" onClick={() => setDeleting(null)}>
                  Cancelar
                </button>
                <button type="button" className="h-8 px-4 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer hover:bg-red-700" onClick={() => void confirmDelete()}>
                  {android ? 'Borrar' : 'Mover a la papelera'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {name !== null &&
        createPortal(
          <div
            className="fixed inset-0 z-[85] flex items-center justify-center bg-black/35 p-4 text-[var(--gs-text)]"
            onKeyDown={(e) => e.key === 'Escape' && setName(null)}
          >
            <div role="dialog" aria-label="Carpeta nueva" className="gs-glass-popover rounded-xl w-full max-w-[380px] p-5 flex flex-col gap-3">
              <h2 className="text-base font-bold">Carpeta nueva</h2>
              <p className="text-xs text-[var(--gs-muted)] break-all">
                Se crea en <b className="text-[var(--gs-text)]">{parent || 'Carpeta madre'}</b>
              </p>
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && void create()}
                placeholder="Nombre de la carpeta"
                aria-label="Nombre de la carpeta"
                className="w-full h-9 px-3 rounded-lg border border-[var(--gs-border)] bg-transparent text-sm select-text"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" className="h-8 px-4 rounded-lg border border-[var(--gs-border)] text-xs font-medium cursor-pointer" onClick={() => setName(null)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!name.trim()}
                  className="h-8 px-4 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-bold cursor-pointer disabled:opacity-40"
                  onClick={() => void create()}
                >
                  Crear
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {newPaper &&
        createPortal(
          <div
            className="fixed inset-0 z-[85] flex items-center justify-center bg-black/35 p-4 text-[var(--gs-text)]"
            onKeyDown={(e) => e.key === 'Escape' && setNewPaper(null)}
          >
            <div role="dialog" aria-label="Papel nuevo" className="gs-glass-popover rounded-xl w-full max-w-[420px] p-5 flex flex-col gap-3">
              <h2 className="text-base font-bold">Papel nuevo</h2>
              <p className="text-xs text-[var(--gs-muted)] break-all">
                Se crea en <b className="text-[var(--gs-text)]">{parent || 'Carpeta madre'}</b>
              </p>
              <input
                autoFocus
                value={newPaper.name}
                onChange={(e) => setNewPaper({ ...newPaper, name: e.target.value })}
                onKeyDown={(e) => e.key === 'Enter' && void createPaper()}
                placeholder="Nombre del archivo"
                aria-label="Nombre del archivo"
                className="w-full h-9 px-3 rounded-lg border border-[var(--gs-border)] bg-transparent text-sm select-text"
              />
              <div role="radiogroup" aria-label="Tipo de archivo" className="grid grid-cols-2 gap-1.5">
                {(Object.keys(FORMAT_EXTENSIONS) as ExportFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    role="radio"
                    aria-checked={newPaper.fmt === fmt}
                    onClick={() => setNewPaper({ ...newPaper, fmt })}
                    className={`px-2.5 py-1.5 rounded-lg border text-left text-xs truncate cursor-pointer ${
                      newPaper.fmt === fmt
                        ? 'border-neutral-800 dark:border-neutral-200 bg-black/8 dark:bg-white/12 font-semibold'
                        : 'border-[var(--gs-border)] hover:bg-black/5 dark:hover:bg-white/8'
                    }`}
                  >
                    {FORMAT_EXTENSIONS[fmt]}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-[var(--gs-muted)]">Por defecto, el formato con el que exportas el proyecto completo.</p>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" className="h-8 px-4 rounded-lg border border-[var(--gs-border)] text-xs font-medium cursor-pointer" onClick={() => setNewPaper(null)}>
                  Cancelar
                </button>
                <button type="button" className="h-8 px-4 rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-bold cursor-pointer" onClick={() => void createPaper()}>
                  Crear
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {dups &&
        createPortal(
          <div
            className="fixed inset-0 z-[85] flex items-center justify-center bg-black/35 p-4 text-[var(--gs-text)]"
            onKeyDown={(e) => e.key === 'Escape' && setDups(null)}
          >
            <div role="alertdialog" aria-label="Archivos duplicados" className="gs-glass-popover rounded-xl w-full max-w-[460px] max-h-[80vh] p-5 flex flex-col gap-3">
              <h2 className="text-base font-bold">
                {dups.length === 1 ? '1 archivo duplicado' : `${dups.length} archivos duplicados`}
              </h2>
              <p className="text-sm">
                Tienen el mismo contenido (un 99 % o más) que otro archivo. Se queda el más antiguo y
                {android ? ' los demás se borrarán del móvil definitivamente.' : ' los demás se moverán a la papelera.'}
              </p>
              <ul className="flex flex-col gap-2 overflow-y-auto min-h-0 text-xs">
                {dups.map((d) => (
                  <li key={d.remove} className="rounded-lg border border-[var(--gs-border)] p-2 flex flex-col gap-0.5">
                    <span className="break-all text-red-600 dark:text-red-400">
                      Se elimina: {d.remove}
                    </span>
                    <span className="break-all text-[var(--gs-muted)]">
                      Se queda: {d.keep} · {Math.floor(d.similarity * 1000) / 10} % igual
                    </span>
                  </li>
                ))}
              </ul>
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" autoFocus className="h-8 px-4 rounded-lg border border-[var(--gs-border)] text-xs font-medium cursor-pointer" onClick={() => setDups(null)}>
                  Cancelar
                </button>
                <button type="button" className="h-8 px-4 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer hover:bg-red-700" onClick={() => void removeDuplicates()}>
                  Eliminar duplicados
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {versions && createPortal(<VersionsDialog groups={versions} forever={android} onRemove={(paths) => void removeVersions(paths)} onClose={() => setVersions(null)} />, document.body)}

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

      <div className="p-3 border-t border-[var(--gs-border)] flex flex-col gap-2 shrink min-h-0 max-h-[70%] overflow-y-auto">
        {/* Acciones en una fila de botones cuadrados; el nombre sale al pasar el ratón */}
        <div className="flex flex-wrap gap-1.5" role="toolbar" aria-label="Acciones de la Carpeta madre">
          <button
            type="button"
            className={square}
            onClick={() => setNewPaper({ name: '', fmt: loadCompleteFormat() })}
            title={`Papel nuevo: crea un archivo en ${parent.split('/').pop() || 'Carpeta madre'}`}
            aria-label="Papel nuevo"
          >
            <FilePlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            className={square}
            onClick={() => setName('')}
            title={`Crear carpeta en ${parent.split('/').pop() || 'Carpeta madre'}`}
            aria-label="Crear carpeta"
          >
            <FolderPlus className="w-4 h-4" />
          </button>
          <button
            type="button"
            className={`${square} disabled:opacity-40`}
            disabled={!data?.entries.some((e) => !e.dir && e.path === selected)}
            onClick={() => setEditing(selected)}
            title="Editar información del archivo seleccionado"
            aria-label="Editar información"
          >
            <FilePen className="w-4 h-4" />
          </button>
          <button
            type="button"
            className={`${square} disabled:opacity-40`}
            disabled={!data?.entries.some((e) => !e.dir && e.path === selected)}
            onClick={() => setDeleting({ path: selected, dir: false })}
            title="Mover el archivo seleccionado a la papelera"
            aria-label="Borrar archivo"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            className={`${square} disabled:opacity-40`}
            disabled={Boolean(dupScan) || !data?.entries.some((e) => !e.dir)}
            onClick={() => void scanDuplicates()}
            title="Buscar duplicados: archivos con el mismo contenido (99 % o más); se queda el más antiguo"
            aria-label="Buscar duplicados"
          >
            <CopyX className="w-4 h-4" />
          </button>
          <button
            type="button"
            className={`${square} disabled:opacity-40`}
            disabled={Boolean(dupScan) || !data?.entries.some((e) => !e.dir)}
            onClick={() => void scanVersions()}
            title={tr.versions.subtitle}
            aria-label={tr.versions.title}
          >
            <Layers className="w-4 h-4" />
          </button>
          {!android && (
            <>
              <button type="button" className={square} onClick={() => void call('open', { path: parent })} title="Abrir en Archivos" aria-label="Abrir en Archivos">
                <FolderOpen className="w-4 h-4" />
              </button>
              <button type="button" className={square} onClick={() => void call('move')} title="Cambiar ubicación de la Carpeta madre" aria-label="Cambiar ubicación">
                <FolderInput className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
        {dupScan && (
          <p className="text-xs text-[var(--gs-muted)]">
            {tr.versions.reading(dupScan.done, dupScan.total)}
          </p>
        )}
        {dupNotice && <p className="text-xs text-[var(--gs-muted)] break-words">{dupNotice}</p>}
        {ordering && <p className="text-xs text-[var(--gs-muted)]">Numerando versiones…</p>}
        {android && !storageOk && (
          <div className="rounded-lg border border-[var(--gs-border)] p-2.5 flex flex-col gap-2 text-xs">
            <p>
              Tus carpetas están dentro de la app. Para tenerlas en <b>Documentos/GuionStudio</b>, como en el PC, y
              verlas desde el gestor de archivos, permite el acceso a los archivos.
            </p>
            <button type="button" className={`${button} justify-center`} onClick={() => void requestAndroidStorage()}>
              <FolderOpen className="w-3.5 h-3.5" /> Usar Documentos/GuionStudio
            </button>
          </div>
        )}
        {error && <p className="text-xs text-red-600 break-words">{error}</p>}
        {!error && data?.notice && <p className="text-xs text-[var(--gs-muted)] break-words">{data.notice}</p>}
      </div>
      {syncing && <LanSyncDialog project={project} anchor={syncButton.current} onClose={() => setSyncing(false)} />}
    </aside>
  );
}
