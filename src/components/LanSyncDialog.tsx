import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Check, FileText, Folder, Laptop, Loader2, Pencil, PenLine, RefreshCw, Smartphone, UserRound, X } from 'lucide-react';
import { androidLan, isAndroidApp, isIOSApp, type LanHost } from '../lib/androidBridge';
import { baseIsEmpty, identityLabel, loadIdentity, sameAuthor, saveIdentity, type Identity } from '../lib/lanBase';
import { useI18n } from '../contexts/I18nContext';
import { DEVICE_SIGN } from './DeviceSignDialog';
import { PROFILE_DICT } from '../lib/i18nProfile';
import { openProjects } from '../lib/projectFile';
import { when } from './BackupsDialog';
import {
  allProjectPairs,
  checkLink,
  desktopLan,
  desktopTakeBase,
  forgetLink,
  formatSize,
  helloPc,
  lastLink,
  linkFor,
  pairPc,
  pcProjects,
  planAll,
  runAll,
  SYNC_FOLDERS,
  OTHER_FOLDERS,
  loadSyncFolders,
  saveSyncFolders,
  scanForPcs,
  type Direction,
  type FileChoice,
  type FileConflict,
  type FullPlan,
  type LanEvent,
  type LanStatus,
  type Transfer,
  type PcLink,
} from '../lib/lanSync';

const btn =
  'gs-press h-8 px-3 rounded-lg border border-[var(--gs-border)] bg-black/5 dark:bg-white/8 text-xs font-medium text-[var(--gs-text)] hover:bg-black/10 dark:hover:bg-white/14 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:pointer-events-none';
const btnPrimary =
  'gs-press h-8 px-3 rounded-lg bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 text-xs font-semibold hover:opacity-90 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:pointer-events-none shadow-sm';
const input =
  'w-full h-8 px-2.5 rounded-lg border border-[var(--gs-border)] bg-transparent text-sm select-text text-[var(--gs-text)]';
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

const RED = 'rgb(203,15,16)';
const BLUE = 'rgb(1,92,171)';
const YELLOW = 'rgb(245,212,9)';

// Animaciones del menú: solo transform y opacity, y solo existen mientras el menú está abierto
const STAGE_CSS = `
.gs-lan { --gs-lan-ease: cubic-bezier(0.22, 1, 0.36, 1); }
@keyframes gs-lan-ring { from { transform: scale(0.55); opacity: 0.75; } to { transform: scale(2.1); opacity: 0; } }
@keyframes gs-lan-enter-r { from { transform: translateX(36px) scale(0.8); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes gs-lan-enter-l { from { transform: translateX(-36px) scale(0.8); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes gs-lan-line { from { transform: scaleX(0); } to { transform: scaleX(1); } }
@keyframes gs-lan-pop { 0% { transform: scale(0); opacity: 0; } 60% { transform: scale(1.25); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
@keyframes gs-lan-pulse { from { transform: translateX(0); opacity: 0; } 20% { opacity: 1; } 80% { opacity: 1; } to { transform: translateX(var(--gs-lan-dist)); opacity: 0; } }
@keyframes gs-lan-bump { 0% { transform: scale(1); } 35% { transform: scale(1.14) translateY(-2px); } 100% { transform: scale(1); } }
@keyframes gs-lan-flash { from { opacity: 0.85; } to { opacity: 0; } }
@keyframes gs-lan-drop { from { transform: translateY(-14px) scale(0.7); opacity: 0; } 60% { opacity: 1; } to { transform: translateY(0) scale(0.5); opacity: 0; } }
@keyframes gs-lan-rise { from { transform: translateY(6px); opacity: 0; } to { transform: none; opacity: 1; } }
.gs-lan-ring { animation: gs-lan-ring 2.1s var(--gs-lan-ease) infinite; }
.gs-lan-enter-r { animation: gs-lan-enter-r 620ms var(--gs-lan-ease) both; }
.gs-lan-enter-l { animation: gs-lan-enter-l 620ms var(--gs-lan-ease) both; }
.gs-lan-line { animation: gs-lan-line 520ms var(--gs-lan-ease) 260ms both; }
.gs-lan-pop { animation: gs-lan-pop 520ms var(--gs-lan-ease) 620ms both; }
.gs-lan-pop-now { animation: gs-lan-pop 520ms var(--gs-lan-ease) both; }
.gs-lan-pulse { animation: gs-lan-pulse 1.5s var(--gs-lan-ease) infinite; }
.gs-lan-bump { animation: gs-lan-bump 460ms var(--gs-lan-ease); }
.gs-lan-flash { animation: gs-lan-flash 700ms var(--gs-lan-ease) both; }
.gs-lan-drop { animation: gs-lan-drop 560ms var(--gs-lan-ease) both; }
.gs-lan-rise { animation: gs-lan-rise 420ms var(--gs-lan-ease) both; }
@media (prefers-reduced-motion: reduce) {
  .gs-lan *, .gs-lan { animation: none !important; }
  .gs-lan-ring, .gs-lan-pulse, .gs-lan-drop, .gs-lan-flash { display: none; }
}
`;

type StagePhase = 'search' | 'found' | 'transfer' | 'done';

type StageProps = {
  phase: StagePhase;
  /** Quién busca: el PC en escritorio, el móvil en Android */
  seeker: 'pc' | 'movil';
  /** Hacia dónde viajan los archivos */
  to: 'pc' | 'movil';
  pcLabel: string;
  phoneLabel: string;
  file: string;
  done: number;
  total: number;
  /** Carpetas de destino y cuántos archivos ha recibido cada una (cada cambio rebota) */
  folders: [string, number][];
  summary?: string;
  /** Datos reales de la copia (bytes del archivo actual y del total); sin ellos, animación simple */
  transfer?: Transfer | null;
};

/** Velocidad real de la copia, medida sobre los últimos ~2 s */
function useSpeed(bytes: number, running: boolean) {
  const samples = useRef<{ t: number; b: number }[]>([]);
  const [speed, setSpeed] = useState(0);
  useEffect(() => {
    if (!running) {
      samples.current = [];
      setSpeed(0);
      return;
    }
    const now = performance.now();
    const list = samples.current;
    list.push({ t: now, b: bytes });
    while (list.length > 2 && now - list[0].t > 2000) list.shift();
    const first = list[0];
    if (now - first.t > 250) setSpeed(((bytes - first.b) * 1000) / (now - first.t));
  }, [bytes, running]);
  return speed;
}

/** Escena animada: PC a la izquierda, móvil a la derecha */
function LanStage({ phase, seeker, to: chosenTo, pcLabel, phoneLabel, file, done, total, folders, summary, transfer }: StageProps) {
  const real = phase === 'transfer' && transfer ? transfer : null;
  // Dirección del archivo que viaja ahora (en la total cambia de un archivo a otro)
  const to = real ? real.to : chosenTo;
  // Fracción real del archivo que se está copiando y del total
  const fileFrac = real && real.size > 0 ? Math.min(1, real.bytes / real.size) : 0;
  const movedBytes = real ? real.doneBytes + (real.active ? real.bytes : 0) : 0;
  const speed = useSpeed(movedBytes, Boolean(real));
  const connected = phase !== 'search';
  const other = seeker === 'pc' ? 'movil' : 'pc';
  const box = (who: 'pc' | 'movil') => {
    const hidden = !connected && who === other;
    const Icon = who === 'pc' ? Laptop : Smartphone;
    return (
      <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
        {phase === 'search' && who === seeker && (
          <>
            {[0, 0.7, 1.4].map((d) => (
              <span
                key={d}
                className="gs-lan-ring absolute inset-0 rounded-full border-2"
                style={{ borderColor: BLUE, animationDelay: `${d}s` }}
              />
            ))}
          </>
        )}
        <div
          className={`relative w-14 h-14 rounded-2xl flex items-center justify-center border ${
            hidden ? 'border-dashed border-[var(--gs-border)] opacity-40' : 'border-transparent shadow-md'
          } ${connected && who === other ? (who === 'movil' ? 'gs-lan-enter-r' : 'gs-lan-enter-l') : ''}`}
          style={hidden ? undefined : { background: who === 'pc' ? BLUE : RED }}
        >
          {hidden ? (
            <span className="text-lg font-semibold text-[var(--gs-muted)]">?</span>
          ) : (
            <Icon className="w-7 h-7 text-white" />
          )}
        </div>
      </div>
    );
  };

  const pct = real && real.totalBytes > 0
    ? Math.min(100, (100 * movedBytes) / real.totalBytes)
    : total ? Math.min(100, Math.round((100 * done) / total)) : phase === 'done' ? 100 : 0;
  const goesLeft = to === 'pc';

  return (
    <div className="gs-lan flex flex-col gap-2 select-none">
      <style>{STAGE_CSS}</style>
      <div className="relative flex items-center justify-between px-1">
        {box('pc')}
        <div className="relative flex-1 h-16 mx-1">
          {connected && (
            <span
              className="gs-lan-line absolute left-0 right-0 top-1/2 -mt-[1.5px] h-[3px] rounded-full"
              style={{ background: BLUE, transformOrigin: seeker === 'pc' ? 'left' : 'right' }}
            />
          )}
          {phase === 'found' && (
            <span
              className="gs-lan-pulse absolute top-1/2 -mt-1.5 w-3 h-3 rounded-full"
              style={
                {
                  background: YELLOW,
                  left: seeker === 'pc' ? 0 : undefined,
                  right: seeker === 'pc' ? undefined : 0,
                  '--gs-lan-dist': seeker === 'pc' ? '120px' : '-120px',
                } as CSSProperties
              }
            />
          )}
          {real && real.path && (
            <>
              {/* Tramo ya recorrido por el archivo actual, desde el origen */}
              <span
                className="absolute left-0 right-0 top-1/2 -mt-[1.5px] h-[3px] rounded-full"
                style={{
                  background: YELLOW,
                  transform: `scaleX(${fileFrac})`,
                  transformOrigin: to === 'pc' ? 'right' : 'left',
                  transition: 'transform 140ms linear',
                }}
              />
              {/* El archivo real: avanza según los bytes que ya han pasado por la wifi */}
              <span key={`${real.path}-${real.count}`} className="absolute inset-y-0 left-0 right-6 pointer-events-none">
                <span
                  className="absolute top-1/2 -mt-3 left-0 w-full"
                  style={{
                    transform: `translateX(${(to === 'pc' ? 1 - fileFrac : fileFrac) * 100}%)`,
                    transition: 'transform 140ms linear',
                  }}
                >
                  <FileText className="w-6 h-6 drop-shadow" style={{ color: RED, fill: 'white' }} />
                </span>
              </span>
            </>
          )}
          {phase === 'transfer' &&
            !real &&
            [0, 0.5, 1].map((d) => (
              <span
                key={d}
                className="gs-lan-pulse absolute top-1/2 -mt-3"
                style={
                  {
                    animationDelay: `${d}s`,
                    left: goesLeft ? undefined : 0,
                    right: goesLeft ? 0 : undefined,
                    '--gs-lan-dist': goesLeft ? '-120px' : '120px',
                  } as CSSProperties
                }
              >
                <FileText className="w-6 h-6" style={{ color: RED, fill: 'white' }} />
              </span>
            ))}
          {(phase === 'found' || phase === 'done') && (
            <span
              key={phase}
              className={`${phase === 'done' ? 'gs-lan-pop-now' : 'gs-lan-pop'} absolute left-1/2 top-1/2 -ml-4 -mt-4 w-8 h-8 rounded-full flex items-center justify-center shadow`}
              style={{ background: YELLOW }}
            >
              <Check className="w-5 h-5" style={{ color: '#1a1a1a' }} strokeWidth={3} />
            </span>
          )}
        </div>
        {box('movil')}
      </div>
      <div className="flex justify-between text-[11px] text-[var(--gs-muted)] gap-2">
        <span className="truncate max-w-[45%]">{pcLabel || 'PC'}</span>
        <span className="truncate max-w-[45%] text-right">{connected ? phoneLabel || 'Móvil' : ''}</span>
      </div>
      <p key={phase} className="gs-lan-rise text-sm font-semibold text-center">
        {phase === 'search'
          ? seeker === 'pc'
            ? 'Buscando el móvil…'
            : 'Buscando el PC…'
          : phase === 'found'
            ? '¡Conectados!'
            : phase === 'transfer'
              ? to === 'pc'
                ? 'Pasando archivos al PC…'
                : 'Pasando archivos al móvil…'
              : 'Sincronización terminada'}
      </p>
      {(phase === 'transfer' || phase === 'done') && (
        <>
          <div className="h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
            <div
              className={`h-full w-full rounded-full transition-transform ${real ? 'duration-150' : 'duration-500'}`}
              style={{
                background: `linear-gradient(90deg, ${BLUE}, ${RED})`,
                transform: `scaleX(${pct / 100})`,
                transformOrigin: 'left',
                transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
          </div>
          {real ? (
            <div className="text-[11px] text-[var(--gs-muted)] flex flex-col gap-0.5">
              <p className="flex justify-between gap-2">
                <span className="truncate text-[var(--gs-text)]" title={real.path}>
                  {real.path.split('/').pop()}
                </span>
                <span className="shrink-0 tabular-nums">
                  {formatSize(real.bytes)} de {formatSize(real.size)}
                </span>
              </p>
              <p className="flex justify-between gap-2 tabular-nums">
                <span>
                  {formatSize(movedBytes)} de {formatSize(real.totalBytes)}
                  {speed > 0 ? ` · ${formatSize(speed)}/s` : ''}
                </span>
                <span>
                  {real.count}/{real.total} archivos
                </span>
              </p>
            </div>
          ) : (
            <p className="text-[11px] text-[var(--gs-muted)] flex justify-between gap-2">
              <span className="truncate">{phase === 'done' ? summary : file}</span>
              <span className="shrink-0 tabular-nums">{total ? `${done}/${total}` : `${done}`}</span>
            </p>
          )}
        </>
      )}
      {folders.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {folders.map(([name, count]) => (
            <span key={name} className="gs-lan-rise relative">
              <span
                key={count}
                className="gs-lan-bump relative inline-flex items-center gap-1 h-6 px-2 rounded-md border border-[var(--gs-border)] text-[11px] overflow-hidden"
              >
                <span key={`f${count}`} className="gs-lan-flash absolute inset-0" style={{ background: YELLOW }} />
                <Folder className="relative w-3 h-3" style={{ color: BLUE }} />
                <span className="relative">{name}</span>
                <span className="relative tabular-nums text-[var(--gs-muted)]">{count}</span>
              </span>
              <span key={`d${count}`} className="gs-lan-drop absolute left-1/2 -ml-2 -top-3 pointer-events-none">
                <FileText className="w-4 h-4" style={{ color: RED }} />
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Carpeta de destino que se ilumina: la primera parte de la ruta */
const folderOf = (path: string) => (path.includes('/') ? path.split('/')[0] : 'Carpeta madre');

function useFolderBumps() {
  const [folders, setFolders] = useState<[string, number][]>([]);
  const bump = useCallback((path: string) => {
    const name = folderOf(path);
    setFolders((prev) => {
      const i = prev.findIndex(([n]) => n === name);
      if (i < 0) return [...prev, [name, 1]];
      const next = [...prev];
      next[i] = [name, prev[i][1] + 1];
      return next;
    });
  }, []);
  const reset = useCallback(() => setFolders([]), []);
  return { folders, bump, reset };
}

/** Menú flotante «Sincronización LAN», anclado al botón de la Carpeta madre */
export function LanSyncDialog({
  project,
  anchor,
  onClose,
}: {
  project: string;
  anchor: HTMLElement | null;
  onClose: () => void;
}) {
  const { lang } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ visibility: 'hidden' });

  useLayoutEffect(() => {
    const place = () => {
      const w = Math.min(400, window.innerWidth - 16);
      const r = anchor?.getBoundingClientRect() ?? new DOMRect(window.innerWidth - 8, window.innerHeight - 8, 0, 0);
      const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
      const above = r.top > window.innerHeight - r.bottom;
      setStyle(
        above
          ? { left, width: w, bottom: window.innerHeight - r.top + 8, maxHeight: r.top - 16, transformOrigin: 'bottom right' }
          : { left, width: w, top: r.bottom + 8, maxHeight: window.innerHeight - r.bottom - 16, transformOrigin: 'top right' }
      );
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !anchor?.contains(t)) onClose();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, [onClose, anchor]);

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label="Sincronización LAN"
      className="gs-glass-popover gs-pop fixed z-[90] rounded-xl p-4 flex flex-col gap-3 overflow-y-auto text-[var(--gs-text)] select-none"
      style={style}
    >
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-sm font-semibold">Sincronización LAN</h2>
        <button type="button" className={`${btn} group w-8 !px-0`} onClick={onClose} aria-label="Cerrar" title="Cerrar">
          <X className="w-[18px] h-[18px] shrink-0 transition-transform duration-200 group-hover:rotate-90" strokeWidth={2.25} />
        </button>
      </div>
      {isIOSApp() && !androidLan() ? (
        // App de Apple antigua, sin el módulo de red: no puede sincronizar
        <p className="text-sm text-[var(--gs-muted)]">
          Esta versión de la app no tiene la Sincronización LAN. Actualízala; mientras tanto, pasa tus archivos con la app
          Archivos (carpeta GuionStudio) o AirDrop.
        </p>
      ) : isAndroidApp() || isIOSApp() ? (
        <PhoneSide project={project} onClose={onClose} />
      ) : (
        <DesktopSide />
      )}
      {(!isIOSApp() || androidLan()) && (
        <div className="pt-3 border-t border-[var(--gs-border)] flex flex-col gap-1.5">
          <button type="button" className={`${btn} self-start`} onClick={() => { onClose(); window.dispatchEvent(new Event(DEVICE_SIGN)); }}>
            <PenLine className="w-3.5 h-3.5" /> {PROFILE_DICT[lang].device.menu}
          </button>
          <p className="text-[11px] text-[var(--gs-muted)]">{PROFILE_DICT[lang].device.lanHint}</p>
        </div>
      )}
    </div>,
    document.body
  );
}

/** «Nombre del dispositivo · nombre del autor»: solo se sincroniza si el autor coincide */
function IdentityEditor({ identity, onChange }: { identity: Identity; onChange: (i: Identity) => void }) {
  const [draft, setDraft] = useState(identity);
  const [open, setOpen] = useState(!identity.author.trim());
  useEffect(() => setDraft(identity), [identity]);
  const commit = () => {
    if (draft.device !== identity.device || draft.author !== identity.author) onChange(draft);
  };
  return (
    <div className="rounded-lg border border-[var(--gs-border)] p-2.5 flex flex-col gap-2">
      <div className="flex items-center gap-2 text-xs">
        <UserRound className="w-3.5 h-3.5 shrink-0" />
        <span className="flex-1 truncate">
          <b>Tú:</b> {identityLabel(draft)}
        </span>
        <button type="button" className={`${btn} h-7`} onClick={() => setOpen(!open)}>
          <Pencil className="w-3 h-3" /> {open ? 'Listo' : 'Cambiar'}
        </button>
      </div>
      {open && (
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[11px] text-[var(--gs-muted)]">
            Dispositivo
            <input
              className={input}
              value={draft.device}
              onChange={(e) => setDraft({ ...draft, device: e.target.value })}
              onBlur={commit}
              onKeyDown={(e) => e.key === 'Enter' && commit()}
            />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[var(--gs-muted)]">
            Autor
            <input
              className={input}
              value={draft.author}
              placeholder="Tu nombre"
              onChange={(e) => setDraft({ ...draft, author: e.target.value })}
              onBlur={commit}
              onKeyDown={(e) => e.key === 'Enter' && commit()}
            />
          </label>
        </div>
      )}
      {!draft.author.trim() && (
        <p className="text-[11px] text-amber-600">Escribe tu nombre de autor: solo se sincroniza con el mismo autor.</p>
      )}
    </div>
  );
}

// ── PC: el servidor está abierto mientras el menú lo está ──
function DesktopSide() {
  const { t } = useI18n();
  const [status, setStatus] = useState<LanStatus | null>(null);
  const [events, setEvents] = useState<LanEvent[]>([]);
  const [error, setError] = useState('');
  const [identity, setIdentity] = useState<Identity>(() => loadIdentity());
  const [received, setReceived] = useState<number | null>(null);
  const [stopped, setStopped] = useState(false);
  const [phase, setPhase] = useState<StagePhase>('search');
  const [phone, setPhone] = useState('');
  const [flow, setFlow] = useState({ to: 'pc' as 'pc' | 'movil', done: 0, total: 0, file: '', summary: '' });
  const { folders, bump, reset } = useFolderBumps();
  const [showLog, setShowLog] = useState(false);
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const last = useRef(0);
  const taking = useRef(false);
  const [oldPhone, setOldPhone] = useState(false);

  const add = useCallback(
    (s: LanStatus) => {
      setStatus(s);
      // Bytes reales que el servidor del PC está recibiendo o enviando
      setTransfer(s.transfer ?? null);
      if (s.transfer?.active) setPhase('transfer');
      const fresh = s.events ?? [];
      if (!fresh.length) return;
      last.current = fresh[fresh.length - 1].n;
      setEvents((prev) => [...prev, ...fresh].slice(-100));
      for (const e of fresh) {
        if (e.device) {
          setPhone(`${e.device}${e.author ? ` · ${e.author}` : ''}`);
          setPhase((p) => (p === 'search' ? 'found' : p));
        }
        if (e.kind === 'old') setOldPhone(true);
        if (e.kind === 'start') {
          reset();
          setFlow({ to: e.to ?? 'pc', done: 0, total: e.total ?? 0, file: '', summary: '' });
          setPhase('transfer');
        }
        if (e.kind === 'file' && e.path) {
          const path = e.path;
          setFlow((f) => ({ ...f, to: e.to ?? f.to, done: f.done + 1, file: path }));
          bump(path);
          setPhase('transfer');
        }
        if (e.kind === 'fin') {
          setFlow((f) => ({ ...f, done: f.total || f.done, summary: e.text }));
          setPhase('done');
        }
      }
      // El móvil mandó la base y terminó: se guarda aquí y el servidor se cierra
      if (s.incomingBase && fresh.some((e) => e.kind === 'fin') && !taking.current) {
        taking.current = true;
        desktopTakeBase()
          .then((n) => {
            setReceived(n ?? 0);
            setStopped(true);
          })
          .catch((e) => setError(errorText(e)))
          .finally(() => (taking.current = false));
      }
    },
    [bump, reset]
  );

  const start = useCallback(() => {
    setStopped(false);
    setReceived(null);
    setEvents([]);
    setError('');
    setPhase('search');
    setPhone('');
    setOldPhone(false);
    reset();
    last.current = 0;
    // Primero se escribe lo que esté abierto: el móvil compara con lo que hay en disco
    openProjects
      .flush()
      .then(() => desktopLan('lan-start', 0, loadIdentity()))
      .then((s) => {
        add(s);
        // Primera vez: el nombre del dispositivo es el del equipo
        if (!loadIdentity().device && s.identity.device) {
          const filled = { ...loadIdentity(), device: s.identity.device };
          saveIdentity(filled);
          setIdentity(filled);
        }
      })
      .catch((e) => {
        setError(errorText(e));
        setStopped(true);
      });
  }, [add, reset]);

  useEffect(() => {
    start();
    return () => void desktopLan('lan-stop').catch(() => {});
  }, [start]);

  useEffect(() => {
    if (stopped) return;
    const timer = window.setInterval(() => {
      desktopLan('lan-status', last.current)
        .then(add)
        .catch((e) => {
          setError(errorText(e));
          setStopped(true);
        });
    }, phase === 'transfer' ? 150 : 700); // durante la copia, a ritmo de la transferencia real
    return () => window.clearInterval(timer);
  }, [add, stopped, phase]);

  const changeIdentity = (i: Identity) => {
    saveIdentity(i);
    setIdentity(loadIdentity());
    desktopLan('lan-identity', last.current, loadIdentity())
      .then(add)
      .catch((e) => setError(errorText(e)));
  };

  const forget = () =>
    desktopLan('lan-forget', last.current)
      .then(add)
      .catch((e) => setError(errorText(e)));
  const code = status?.code ?? '';
  const addresses = status?.addresses ?? [];
  const paired = status?.paired ?? [];

  return (
    <>
      {!error && (
        <LanStage
          phase={phase}
          seeker="pc"
          to={flow.to}
          pcLabel={identityLabel(identity)}
          phoneLabel={phone}
          file={flow.file}
          done={flow.done}
          total={flow.total}
          folders={folders}
          summary={flow.summary}
          transfer={transfer}
        />
      )}
      {error && <p className="text-sm text-red-600 break-words">{error}</p>}
      {oldPhone && <Warning>{t.lanMerge.oldPhone}</Warning>}
      <IdentityEditor identity={identity} onChange={changeIdentity} />
      {received !== null ? (
        <div className="gs-lan-rise rounded-lg border border-[var(--gs-border)] p-3 flex flex-col gap-2">
          <p className="text-sm">
            <b>Base recibida:</b> {received} proyectos recientes, borradores y diccionario. Recarga para verlos en Inicio
            (guarda antes lo que tengas abierto).
          </p>
          <div className="flex gap-2 justify-end">
            <button type="button" className={btn} onClick={start}>
              Otra sincronización
            </button>
            <button type="button" className={btnPrimary} onClick={() => window.location.reload()}>
              Recargar ahora
            </button>
          </div>
        </div>
      ) : (
        !error &&
        phase === 'search' && (
          <div className="rounded-lg border border-[var(--gs-border)] p-3 flex flex-col items-center gap-1">
            <span className="text-[11px] text-[var(--gs-muted)]">Código para el móvil</span>
            <span className="text-3xl font-semibold tracking-[0.25em] tabular-nums select-text">
              {code ? `${code.slice(0, 3)} ${code.slice(3)}` : '······'}
            </span>
            <span className="text-[11px] text-[var(--gs-muted)] text-center select-text">
              {addresses.length ? `IP ${addresses.join(', ')} · puerto ${status?.port ?? ''}` : 'Este PC no está en ninguna red'}
            </span>
            <span className="text-[11px] text-[var(--gs-muted)] text-center">
              Conecta el PC a la wifi del móvil y abre allí Carpeta madre → Sincronización LAN.
            </span>
          </div>
        )
      )}
      {stopped && error && (
        <button type="button" className={btn} onClick={start}>
          <RefreshCw className="w-3.5 h-3.5" /> Reintentar
        </button>
      )}
      <div className="flex items-center gap-2 text-[11px] text-[var(--gs-muted)]">
        <span className="flex-1 truncate">{paired.length ? `Emparejado: ${paired.join(', ')}` : 'Ningún móvil emparejado'}</span>
        <button type="button" className={`${btn} h-7`} onClick={() => setShowLog(!showLog)}>
          {showLog ? 'Ocultar registro' : 'Registro'}
        </button>
        {paired.length > 0 && (
          <button type="button" className={`${btn} h-7`} onClick={() => void forget()}>
            Olvidar
          </button>
        )}
      </div>
      {showLog && (
        <ul className="max-h-28 overflow-y-auto rounded-lg border border-[var(--gs-border)] p-2 text-[11px] flex flex-col gap-0.5 select-text">
          {events.map((e) => (
            <li key={e.n} className={e.kind === 'error' ? 'text-red-600' : e.kind === 'ok' || e.kind === 'fin' ? 'font-semibold' : ''}>
              {e.text}
            </li>
          ))}
        </ul>
      )}
      <p className="text-[10px] text-[var(--gs-muted)]">
        El PC solo acepta conexiones con este menú abierto. Lo que el móvil borre aquí va a la papelera.
      </p>
    </>
  );
}

const Warning = ({ children }: { children: string }) => (
  <p className="flex gap-2 text-xs" role="status">
    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
    <span>{children}</span>
  </p>
);

const CHOICES: FileChoice[] = ['pc', 'movil', 'los-dos', 'despues'];

/** Archivos distintos en los dos equipos: con cuál quedarse */
function ConflictList({
  conflicts,
  choices,
  onChange,
}: {
  conflicts: FileConflict[];
  choices: Record<string, FileChoice>;
  onChange: (next: Record<string, FileChoice>) => void;
}) {
  const { t, lang } = useI18n();
  const pick = (keys: string[], choice: FileChoice) => onChange({ ...choices, ...Object.fromEntries(keys.map((k) => [k, choice])) });
  const row = (keys: string[], label: string, current?: FileChoice) => (
    <div role="group" aria-label={label} className="grid grid-cols-4 gap-1">
      {CHOICES.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={current === c}
          onClick={() => pick(keys, c)}
          className={`gs-press min-h-8 px-1 rounded-md border text-[11px] cursor-pointer ${
            current === c ? 'border-transparent bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 font-semibold' : 'border-[var(--gs-border)]'
          }`}
        >
          {t.lanMerge.choices[c]}
        </button>
      ))}
    </div>
  );
  return (
    <section className="rounded-lg border border-[var(--gs-border)] p-2.5 flex flex-col gap-2.5">
      <div>
        <p className="text-xs font-semibold">{t.lanMerge.differ(conflicts.length)}</p>
        <p className="text-[11px] text-[var(--gs-muted)]">{t.lanMerge.differNote}</p>
      </div>
      <ul className="max-h-56 overflow-y-auto flex flex-col gap-2.5">
        {conflicts.map((c) => (
          <li key={c.key} className="flex flex-col gap-1">
            <span className="text-xs break-all">{c.key}</span>
            <span className="text-[11px] text-[var(--gs-muted)]">
              {t.lanMerge.choices.pc}: {when(c.pc.mtime, lang)}, {formatSize(c.pc.size)} · {t.lanMerge.choices.movil}: {when(c.phone.mtime, lang)},{' '}
              {formatSize(c.phone.size)}
              {c.reason ? ` · ${t.lanMerge.reasons[c.reason]}` : ''}
            </span>
            {row([c.key], c.key, choices[c.key] ?? 'despues')}
          </li>
        ))}
      </ul>
      {conflicts.length > 1 && (
        <div className="pt-2 border-t border-[var(--gs-border)] flex flex-col gap-1">
          <span className="text-[11px] text-[var(--gs-muted)]">{t.lanMerge.all}</span>
          {row(conflicts.map((c) => c.key), t.lanMerge.all)}
        </div>
      )}
    </section>
  );
}

// ── Móvil: busca el PC, se empareja y sincroniza ──
type Step = 'find' | 'author' | 'pair' | 'setup' | 'review' | 'run' | 'done';

function PhoneSide({ project, onClose }: { project: string; onClose: () => void }) {
  const { t } = useI18n();
  const [choices, setChoices] = useState<Record<string, FileChoice>>({});
  const [identity, setIdentity] = useState<Identity>(() => loadIdentity());
  const [step, setStep] = useState<Step>('find');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hosts, setHosts] = useState<LanHost[]>([]);
  const [networks, setNetworks] = useState<string[]>([]);
  const [manualIp, setManualIp] = useState(lastLink()?.ip ?? '');
  const [host, setHost] = useState<LanHost | null>(null);
  const [code, setCode] = useState('');
  const [link, setLink] = useState<PcLink | null>(null);
  const [projects, setProjects] = useState<string[]>([]);
  // Por defecto, sincronización total: todos los proyectos y toda la base, en las dos direcciones
  const [scope, setScope] = useState<'actual' | 'todos'>('todos');
  const [remoteProject, setRemoteProject] = useState(project);
  const [direction, setDirection] = useState<Direction>('total');
  const [removeExtra, setRemoveExtra] = useState(false);
  const [includeBase, setIncludeBase] = useState(true);
  // Carpetas de la Carpeta madre que se trasladan (se recuerda la elección)
  const [syncFolders, setSyncFolders] = useState<string[]>(() => loadSyncFolders());
  const toggleFolder = (name: string) =>
    setSyncFolders((prev) => {
      const next = prev.includes(name) ? prev.filter((f) => f !== name) : [...prev, name];
      saveSyncFolders(next);
      return next;
    });
  const [plan, setPlan] = useState<FullPlan | null>(null);
  const [progress, setProgress] = useState({ done: 0, total: 0, path: '' });
  const [transfer, setTransfer] = useState<Transfer | null>(null);
  const [result, setResult] = useState<Awaited<ReturnType<typeof runAll>> | null>(null);
  const { folders, bump, reset } = useFolderBumps();

  // Primera vez: el nombre del dispositivo es el del móvil
  useEffect(() => {
    if (identity.device) return;
    void androidLan()
      ?.deviceName()
      .then(({ name }) => {
        const filled = { ...loadIdentity(), device: name };
        saveIdentity(filled);
        setIdentity(filled);
      })
      .catch(() => {});
  }, [identity.device]);

  const changeIdentity = (i: Identity) => {
    saveIdentity(i);
    setIdentity(loadIdentity());
  };

  const guard = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const scan = useCallback(
    () =>
      guard(async () => {
        const found = await scanForPcs();
        setHosts(found.hosts);
        setNetworks(found.networks);
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    void scan();
  }, [scan]);

  const openSetup = async (l: PcLink) => {
    setLink(l);
    setProjects(await pcProjects(l));
    setStep('setup');
  };

  const proceed = async (h: LanHost) => {
    const saved = linkFor(h.id);
    if (saved) {
      try {
        await openSetup(await checkLink(saved, h.ip));
        return;
      } catch (e) {
        if (/autor/i.test(errorText(e))) throw e;
        forgetLink(h.id); // el PC lo olvidó: hay que volver a emparejar
      }
    }
    setCode('');
    setStep('pair');
  };

  const choose = (h: LanHost) =>
    guard(async () => {
      setHost(h);
      if (!loadIdentity().author.trim()) throw new Error('Escribe tu nombre de autor antes de conectar');
      if (h.author !== undefined && !sameAuthor(h.author, loadIdentity().author)) {
        setStep('author');
        return;
      }
      await proceed(h);
    });

  const adoptAuthor = () =>
    guard(async () => {
      if (!host) return;
      changeIdentity({ ...loadIdentity(), author: host.author ?? '' });
      await proceed(host);
    });

  const connectManual = () => guard(async () => choose(await helloPc(manualIp.trim())));

  const pair = () =>
    guard(async () => {
      if (!host) return;
      await openSetup(await pairPc(host, code));
    });

  const compare = () =>
    guard(async () => {
      if (!link) return;
      // Se compara con lo que hay en disco: antes se escribe lo que esté abierto
      await openProjects.flush();
      setChoices({});
      const pairs =
        scope === 'todos'
          ? await allProjectPairs(link, direction)
          : [{ remote: remoteProject.trim() || project, local: project }];
      setPlan(await planAll(link, direction, { projects: pairs, removeExtra, includeBase, folders: syncFolders }));
      setStep('review');
    });

  const run = () =>
    guard(async () => {
      if (!link || !plan) return;
      reset();
      setProgress({ done: 0, total: 0, path: '' });
      setStep('run');
      try {
        setResult(
          await runAll(
            link,
            plan,
            (done, total, path, rel) => {
              setProgress({ done, total, path });
              if (rel) bump(rel);
            },
            setTransfer,
            choices
          )
        );
        setStep('done');
      } catch (e) {
        setStep('review');
        throw e;
      }
    });

  const toPc = direction === 'movil-pc';
  const total = direction === 'total';
  const target = toPc ? 'el PC' : 'el móvil';
  const fileCount = (plan?.projects ?? []).reduce((n, p) => n + p.copy.length + p.mkdirs.length + p.remove.length, 0);
  const conflicts = (plan?.projects ?? []).flatMap((p) => p.conflicts ?? []);
  const merges = (plan?.projects ?? []).flatMap((p) => (p.merges ?? []).map((m) => ({ project: p.localProject, ...m })));
  const others = (plan?.projects ?? []).reduce((n, p) => n + (p.merges?.length ?? 0) + (p.renames?.length ?? 0) + (p.conflicts?.length ?? 0), 0);
  const nothing = plan && !fileCount && !others && (!plan.base || baseIsEmpty(plan.base));
  const stagePhase: StagePhase =
    step === 'run' ? 'transfer' : step === 'done' ? 'done' : step === 'setup' || step === 'review' ? 'found' : 'search';

  return (
    <div className="flex flex-col gap-3 text-sm">
      <LanStage
        phase={stagePhase}
        seeker="movil"
        to={toPc ? 'pc' : 'movil'}
        pcLabel={link ? `${link.name}${link.author ? ` · ${link.author}` : ''}` : host ? host.name : 'PC'}
        phoneLabel={identityLabel(identity)}
        file={progress.path}
        done={progress.done}
        total={progress.total}
        folders={step === 'run' || step === 'done' ? folders : []}
        summary={result?.summary}
        transfer={transfer}
      />

      {(step === 'find' || step === 'author') && <IdentityEditor identity={identity} onChange={changeIdentity} />}

      {step === 'find' && (
        <>
          <div className="flex items-center gap-2">
            <span className="flex-1 text-xs">
              Activa el <b>punto de acceso wifi</b>, conecta el PC y abre allí Carpeta madre → Sincronización LAN.
            </span>
            <button type="button" className={btn} disabled={busy} onClick={() => void scan()}>
              {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />} Buscar
            </button>
          </div>
          <ul className="flex flex-col gap-1.5">
            {hosts.map((h) => (
              <li key={h.ip} className="gs-lan-rise">
                <button type="button" className={`${btn} w-full justify-start h-auto py-2`} disabled={busy} onClick={() => void choose(h)}>
                  <Laptop className="w-4 h-4 shrink-0" />
                  <span className="flex flex-col items-start min-w-0">
                    <span className="font-semibold truncate">
                      {h.name}
                      {h.author ? ` · ${h.author}` : ''}
                    </span>
                    <span className="text-[var(--gs-muted)]">{h.ip}</span>
                  </span>
                  <span className="ml-auto text-[var(--gs-muted)]">
                    {h.author !== undefined && !sameAuthor(h.author, identity.author)
                      ? 'otro autor'
                      : linkFor(h.id)
                        ? 'emparejado'
                        : ''}
                  </span>
                </button>
              </li>
            ))}
            {!hosts.length && !busy && (
              <li className="text-xs text-[var(--gs-muted)]">
                No se encuentra ningún PC{networks.length ? ` en ${networks.join(', ')}` : ''}.
              </li>
            )}
          </ul>
          <div className="flex gap-2">
            <input
              className={input}
              inputMode="decimal"
              placeholder="IP del PC (la muestra el PC)"
              value={manualIp}
              onChange={(e) => setManualIp(e.target.value)}
            />
            <button type="button" className={btn} disabled={busy || !manualIp.trim()} onClick={() => void connectManual()}>
              Conectar
            </button>
          </div>
        </>
      )}

      {step === 'author' && host && (
        <>
          <p className="flex gap-2 text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>
              {host.author ? (
                <>
                  El autor de <b>{host.name}</b> es «{host.author}» y aquí es «{identity.author}». Solo se sincroniza con el
                  mismo autor.
                </>
              ) : (
                <>
                  <b>{host.name}</b> no tiene nombre de autor. Escríbelo en el PC (el mismo que aquí) y vuelve a intentarlo.
                </>
              )}
            </span>
          </p>
          <div className="flex gap-2 justify-end flex-wrap">
            <button type="button" className={btn} onClick={() => setStep('find')}>
              Atrás
            </button>
            {host.author && (
              <button type="button" className={btnPrimary} disabled={busy} onClick={() => void adoptAuthor()}>
                Usar «{host.author}» aquí
              </button>
            )}
          </div>
        </>
      )}

      {step === 'pair' && host && (
        <>
          <p className="text-xs">
            Escribe el código de 6 cifras que muestra <b>{host.name}</b>.
          </p>
          <input
            className={`${input} text-center text-2xl tracking-[0.3em] h-12`}
            inputMode="numeric"
            autoFocus
            maxLength={7}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/[^\d ]/g, ''))}
            onKeyDown={(e) => e.key === 'Enter' && void pair()}
          />
          <div className="flex gap-2 justify-end">
            <button type="button" className={btn} onClick={() => setStep('find')}>
              Atrás
            </button>
            <button type="button" className={btnPrimary} disabled={busy || code.replace(/\D/g, '').length !== 6} onClick={() => void pair()}>
              Emparejar
            </button>
          </div>
        </>
      )}

      {step === 'setup' && link && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['actual', 'Este proyecto', 'Su Carpeta madre'],
                ['todos', 'Todos', 'Carpetas madre y base'],
              ] as const
            ).map(([value, title, sub]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setScope(value);
                  setIncludeBase(value === 'todos');
                }}
                className={`${btn} h-auto py-2 flex-col ${scope === value ? 'ring-2 ring-[var(--gs-text)]' : ''}`}
              >
                <span className="font-semibold">{title}</span>
                <span className="text-[var(--gs-muted)]">{sub}</span>
              </button>
            ))}
          </div>
          {scope === 'actual' && (
            <label className="flex flex-col gap-1">
              <span className="text-[11px] text-[var(--gs-muted)]">Proyecto en el PC</span>
              <input className={input} list="gs-lan-projects" value={remoteProject} onChange={(e) => setRemoteProject(e.target.value)} />
              <datalist id="gs-lan-projects">
                {projects.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
              {!projects.includes(remoteProject.trim()) && (
                <span className="text-[11px] text-[var(--gs-muted)]">No existe en el PC: se creará su Carpeta madre.</span>
              )}
            </label>
          )}
          <button
            type="button"
            onClick={() => {
              setDirection('total');
              setRemoveExtra(false);
            }}
            className={`${btn} h-auto py-2 flex-col ${total ? 'ring-2 ring-[var(--gs-text)]' : ''}`}
          >
            <span className="flex items-center gap-1 font-semibold">
              <Smartphone className="w-4 h-4" />⇄<Laptop className="w-4 h-4" /> Sincronización total
            </span>
            <span className="text-[var(--gs-muted)] whitespace-normal text-center">{t.lanMerge.totalNote}</span>
          </button>
          <div className="grid grid-cols-2 gap-2">
            {(['movil-pc', 'pc-movil'] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDirection(d)}
                className={`${btn} h-auto py-2 ${direction === d ? 'ring-2 ring-[var(--gs-text)]' : ''}`}
              >
                {d === 'movil-pc' ? <Smartphone className="w-4 h-4" /> : <Laptop className="w-4 h-4" />}→
                {d === 'movil-pc' ? <Laptop className="w-4 h-4" /> : <Smartphone className="w-4 h-4" />}
                <span className="font-semibold">{d === 'movil-pc' ? 'Solo móvil → PC' : 'Solo PC → móvil'}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2 text-[11px] text-[var(--gs-muted)]">
              <span className="flex-1">Carpetas que se trasladan</span>
              <button type="button" className="underline cursor-pointer" onClick={() => { const all = [...SYNC_FOLDERS, OTHER_FOLDERS]; saveSyncFolders(all); setSyncFolders(all); }}>
                Todas
              </button>
              <button type="button" className="underline cursor-pointer" onClick={() => { saveSyncFolders([]); setSyncFolders([]); }}>
                Ninguna
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[...SYNC_FOLDERS, OTHER_FOLDERS].map((name) => {
                const on = syncFolders.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleFolder(name)}
                    className={`gs-press h-7 px-2.5 rounded-md border text-[11px] inline-flex items-center gap-1 cursor-pointer ${
                      on ? 'border-transparent text-white' : 'border-[var(--gs-border)] text-[var(--gs-muted)] line-through'
                    }`}
                    style={on ? { background: BLUE } : undefined}
                  >
                    <Folder className="w-3 h-3" />
                    {name === OTHER_FOLDERS ? 'Otras y sueltos' : name}
                  </button>
                );
              })}
            </div>
            {syncFolders.includes('Referencias') && (
              <span className="text-[11px] text-[var(--gs-muted)]">Referencias (Medias) guarda fotos y vídeos: suele ser lo que más pesa.</span>
            )}
          </div>
          <label className="flex items-start gap-2 text-xs">
            <input type="checkbox" checked={includeBase} onChange={(e) => setIncludeBase(e.target.checked)} className="mt-0.5" />
            <span>Incluir la base: proyectos recientes, borradores, diccionario personal y ajustes</span>
          </label>
          {!total && (
            <label className="flex items-start gap-2 text-xs">
              <input type="checkbox" checked={removeExtra} onChange={(e) => setRemoveExtra(e.target.checked)} className="mt-0.5" />
              <span>
                Borrar en {target} lo que no esté en {toPc ? 'el móvil' : 'el PC'}
              </span>
            </label>
          )}
          <div className="flex gap-2 justify-end">
            <button type="button" className={btn} onClick={() => setStep('find')}>
              Cambiar de PC
            </button>
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => void compare()}>
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Comparar
            </button>
          </div>
        </>
      )}

      {step === 'review' && plan && (
        <>
          <p className="text-xs font-semibold">
            {total ? 'Sincronización total' : toPc ? 'Móvil → PC' : 'PC → móvil'} ·{' '}
            {new Set(plan.projects.map((p) => p.remoteProject)).size}{' '}
            {new Set(plan.projects.map((p) => p.remoteProject)).size === 1 ? 'Carpeta madre' : 'Carpetas madre'}
            {plan.base ? ' + base' : ''}
          </p>
          {plan.oldPc && <Warning>{t.lanMerge.oldPc}</Warning>}
          {merges.length > 0 && (
            <ul className="rounded-lg border border-[var(--gs-border)] p-2.5 text-xs flex flex-col gap-1">
              {merges.map((m) => (
                <li key={`${m.project}/${m.path}`}>
                  <span className="font-semibold break-words">
                    {t.lanMerge.joins}: {m.project}
                  </span>
                  <span className="block text-[11px] text-[var(--gs-muted)]">
                    {t.lanMerge.joinsLine(m.result.fromA, m.result.fromB, m.result.project.pending?.length ?? 0)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {conflicts.length > 0 && <ConflictList conflicts={conflicts} choices={choices} onChange={setChoices} />}
          {!nothing && (
            <p className="text-[11px] text-[var(--gs-muted)] flex flex-wrap gap-x-3 gap-y-0.5">
              {Object.entries(
                plan.projects
                  .flatMap((p) => p.copy)
                  .reduce<Record<string, { n: number; size: number }>>((acc, f) => {
                    const top = f.path.includes('/') ? f.path.split('/')[0] : 'Sueltos';
                    acc[top] = { n: (acc[top]?.n ?? 0) + 1, size: (acc[top]?.size ?? 0) + f.size };
                    return acc;
                  }, {})
              )
                .sort((a, b) => b[1].size - a[1].size)
                .map(([top, v]) => (
                  <span key={top}>
                    {top}: {v.n} · {formatSize(v.size)}
                  </span>
                ))}
            </p>
          )}
          {nothing ? (
            <p className="text-xs">
              Todo está ya igual en los dos dispositivos{syncFolders.length < SYNC_FOLDERS.length + 1 ? ' (en las carpetas elegidas)' : ''}.
            </p>
          ) : !fileCount && !plan.projects.some((p) => p.remade?.length || p.renames?.length) && (!plan.base || baseIsEmpty(plan.base)) ? null : (
            <ul className="max-h-56 overflow-y-auto rounded-lg border border-[var(--gs-border)] p-2 text-[11px] flex flex-col gap-0.5 select-text">
              {plan.base && !baseIsEmpty(plan.base) && (
                <>
                  <li className="font-semibold pt-1">Base de proyectos</li>
                  {plan.base.changes.map((c, i) => (
                    <li key={`b${i}`} className="flex gap-2">
                      <span className={`shrink-0 w-16 ${c.isNew ? '' : 'text-amber-600 font-semibold'}`}>
                        {c.isNew ? 'nuevo' : total ? 'actualiza' : 'sobrescribe'}
                      </span>
                      {total && (
                        <span className="shrink-0 text-[var(--gs-muted)]">
                          {plan.baseToPhone?.includes(c) ? '→ móvil' : '→ PC'}
                        </span>
                      )}
                      <span className="flex-1 break-all">
                        {c.kind === 'borrador' ? 'Borrador: ' : ''}
                        {c.name}
                        {c.olderThanTarget && <span className="text-red-600"> (en {target} es más reciente)</span>}
                      </span>
                    </li>
                  ))}
                  {plan.base.removed.map((r, i) => (
                    <li key={`br${i}`} className="flex gap-2 text-red-600">
                      <span className="shrink-0 w-16 font-semibold">borra</span>
                      <span className="break-all">
                        {r.kind === 'borrador' ? 'Borrador: ' : ''}
                        {r.name}
                      </span>
                    </li>
                  ))}
                  {plan.base.words > 0 && <li>+ {plan.base.words} palabras en el diccionario personal</li>}
                  {plan.base.dropped.length > 0 && (
                    <li className="text-amber-600">Solo caben 8 recientes: quedan fuera {plan.base.dropped.join(', ')}</li>
                  )}
                </>
              )}
              {plan.projects
                .filter((p) => p.copy.length || p.mkdirs.length || p.remove.length || p.remade?.length || p.renames?.length)
                .map((p) => (
                  <li key={`${p.remoteProject}-${p.direction}`} className="flex flex-col gap-0.5">
                    <span className="font-semibold pt-1">
                      {p.remoteProject}
                      {total ? (p.direction === 'movil-pc' ? ' → PC' : ' → móvil') : ''} · {p.copy.length} archivos
                      {p.remove.length ? `, ${p.remove.length} borrados` : ''}
                    </span>
                    {p.copy.slice(0, 200).map((f) => (
                      <span key={f.path} className="flex gap-2">
                        <span className={`shrink-0 w-16 ${f.isNew ? '' : 'text-amber-600 font-semibold'}`}>
                          {f.isNew ? 'nuevo' : total ? t.lanMerge.changed : 'sobrescribe'}
                        </span>
                        <span className="flex-1 break-all">{f.path}</span>
                        <span className="shrink-0 text-[var(--gs-muted)]">{formatSize(f.size)}</span>
                      </span>
                    ))}
                    {[
                      ...(p.remade ?? []).map((x) => [t.lanMerge.remade, x.path]),
                      ...(p.renames ?? []).map((x) => [t.lanMerge.renamed, `${x.from} → ${x.to}`]),
                    ].map(([what, path]) => (
                      <span key={`${what}-${path}`} className="flex gap-2">
                        <span className="shrink-0 w-16">{what}</span>
                        <span className="flex-1 break-all">{path}</span>
                      </span>
                    ))}
                    {p.mkdirs.slice(0, 50).map((d) => (
                      <span key={`d-${d}`} className="flex gap-2">
                        <span className="shrink-0 w-16">carpeta</span>
                        <span className="break-all">{d}</span>
                      </span>
                    ))}
                    {p.remove.slice(0, 200).map((r) => (
                      <span key={`r-${r.path}`} className="flex gap-2 text-red-600">
                        <span className="shrink-0 w-16 font-semibold">borra</span>
                        <span className="break-all">
                          {r.path}
                          {r.dir ? '/' : ''}
                        </span>
                      </span>
                    ))}
                  </li>
                ))}
            </ul>
          )}
          {plan.skipped.map((s) => (
            <p key={s.project} className="text-[11px] text-amber-600">
              Se omite «{s.project}»: {s.error}
            </p>
          ))}
          {removeExtra && !nothing && (
            <p className="text-[11px] text-red-600">
              {toPc ? 'Lo borrado en el PC irá a su papelera.' : 'Lo borrado en el móvil se elimina definitivamente.'}
            </p>
          )}
          <div className="flex gap-2 justify-end">
            <button type="button" className={btn} onClick={() => setStep('setup')}>
              Atrás
            </button>
            {!nothing && (
              <button type="button" className={btnPrimary} disabled={busy} onClick={() => void run()}>
                Sincronizar ahora
              </button>
            )}
          </div>
        </>
      )}

      {step === 'done' && result && (
        <>
          {result.merged.length > 0 && (
            <ul className="rounded-lg border border-[var(--gs-border)] p-2.5 text-xs flex flex-col gap-1">
              {result.merged.map((m) => (
                <li key={m.project}>
                  <span className="font-semibold break-words">{m.project}</span>
                  <span className="block text-[11px] text-[var(--gs-muted)]">{t.lanMerge.joinsLine(m.fromPhone, m.fromPc, m.pending)}</span>
                </li>
              ))}
            </ul>
          )}
          {result.merged.some((m) => m.pending) && <Warning>{t.lanMerge.decide}</Warning>}
          {result.later > 0 && <p className="text-xs">{t.lanMerge.later(result.later)}</p>}
          {result.baseApplied && !toPc && <p className="text-xs">Recarga para ver los proyectos recibidos en Inicio.</p>}
          {result.baseApplied && (toPc || total) && <p className="text-xs">En el PC aparecerá «Recargar ahora».</p>}
          <div className="flex gap-2 justify-end flex-wrap">
            <button type="button" className={btn} onClick={() => setStep('setup')}>
              Otra sincronización
            </button>
            {result.baseApplied && !toPc ? (
              <button type="button" className={btnPrimary} onClick={() => window.location.reload()}>
                Recargar ahora
              </button>
            ) : (
              <button type="button" className={btnPrimary} onClick={onClose}>
                Cerrar
              </button>
            )}
          </div>
        </>
      )}

      {error && <p className="text-xs text-red-600 break-words">{error}</p>}
    </div>
  );
}
