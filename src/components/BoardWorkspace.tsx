// El Tablero: una columna por acto, las secuencias como apartados y «Sin colocar» al lado.
// En «Orden actual» mover una tarjeta mueve el guion; en una prueba, solo la tarjeta.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, CopyPlus, Pencil, Plus, Redo2, Shuffle, Trash2, Undo2 } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import {
  START,
  addIdea,
  addLoose,
  applyTrial,
  arrange,
  boardOf,
  columnsOf,
  createTrial,
  diffTrial,
  editData,
  editLoose,
  moveScene,
  moveSequence,
  orderOf,
  readTrials,
  removeLoose,
  removeTrial,
  renameTrial,
  resolveTrial,
  setTrialOrder,
  type BoardCard,
} from '../lib/board';
import { turnsOf } from '../lib/actants';
import { charactersOf, cleanName, setPresent } from '../lib/characters';
import { newId } from '../lib/sceneCards';
import { isPhone } from '../lib/device';
import type { ProjectDocument, ToastMessage } from '../types/guion';
import { ModalFrame, btnPrimary, btnSecondary } from './Modals';
import type { Anchor } from './CharacterBox';
import { rectOf } from './RolesEditor';
import { SceneCardDialog } from './SceneCardDialog';

const LOOSE = 'loose';
/** Prueba que se estaba viendo en cada documento, para volver a ella */
const lastView = new Map<string, string>();

interface Target {
  column: string;
  /** Escena o encabezado detrás del que cae; START si es lo primero */
  after: string;
  /** Al mover una secuencia: la que quedará detrás */
  before?: string | null;
}
interface Drag {
  kind: 'scene' | 'seq';
  key: string;
}

const dotColor = (name: string) => {
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 360;
  return `hsl(${h} 55% 45%)`;
};

interface Person {
  id: string;
  name: string;
}
const NOBODY: Person[] = [];

const Card = memo(function Card({
  card,
  people,
  dim,
  turn,
  onPerson,
  dragging,
  onDown,
  onOpen,
  onGo,
}: {
  card: BoardCard;
  people: Person[];
  /** Fuera de lo que se está mirando */
  dim: boolean;
  /** Aquí alguien cambia de función en el modelo */
  turn: boolean;
  onPerson: (id: string, anchor: Anchor, scene: string) => void;
  dragging: boolean;
  onDown: (e: React.PointerEvent, drag: Drag) => void;
  onOpen: (id: string) => void;
  onGo: (id: string) => void;
}) {
  const { t } = useI18n();
  const color = card.data.color ?? (card.loose ? 'var(--gs-muted)' : 'rgb(245,212,9)');
  return (
    <div
      role="button"
      tabIndex={0}
      data-board-card={card.id}
      data-slot={card.id}
      title={card.loose ? undefined : t.board.cardHint}
      aria-label={[card.number, card.heading || t.board.idea, card.summary].filter(Boolean).join('. ')}
      onPointerDown={(e) => onDown(e, { kind: 'scene', key: card.id })}
      onClick={() => onOpen(card.id)}
      onDoubleClick={() => onGo(card.id)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onOpen(card.id);
      }}
      onContextMenu={(e) => isPhone() && e.preventDefault()}
      style={{ borderLeftColor: color }}
      className={`rounded-lg border-l-4 bg-white dark:bg-white/8 shadow-sm px-3 py-2 cursor-grab select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-neutral-500 ${dragging || dim ? 'opacity-30' : ''}`}
    >
      <p className="text-xs font-semibold leading-snug break-words">
        {card.number !== undefined && <span className="tabular-nums text-[var(--gs-muted)] font-medium">{card.number} </span>}
        {card.heading || t.board.idea}
      </p>
      {card.summary && <p className="mt-1 text-xs leading-relaxed line-clamp-3 break-words">{card.summary}</p>}
      <p className="mt-1.5 flex items-center gap-x-2 gap-y-0.5 flex-wrap text-[11px] text-[var(--gs-muted)]">
        {people.slice(0, 4).map(({ id, name }) => (
          <span
            key={id}
            // En el móvil el nombre es muy pequeño para tocarlo: se abre desde la ficha
            onClick={(e) => {
              if (isPhone()) return;
              e.stopPropagation();
              onPerson(id, rectOf(e.currentTarget), card.id);
            }}
            className="inline-flex items-center gap-1 capitalize cursor-pointer hover:underline"
          >
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: dotColor(name) }} />
            {name.toLowerCase()}
          </span>
        ))}
        {people.length > 4 && <span>+{people.length - 4}</span>}
        {turn && (
          <span title={t.people.turn} className="inline-flex items-center gap-1 rounded px-1 bg-[rgb(245,212,9)] text-neutral-900">
            <Shuffle aria-hidden="true" className="w-3 h-3" />
            <span className="sr-only">{t.people.turn}</span>
          </span>
        )}
        {card.data.status && <span className="font-medium">{t.board.statuses[card.data.status] ?? ''}</span>}
        {card.data.notes?.trim() && <span>{t.board.hasNotes}</span>}
        {!(card.loose && card.loose.origin === 'idea') && <span className="ml-auto tabular-nums">{t.board.pages(card.pages)}</span>}
      </p>
    </div>
  );
});

const Bar = () => <div aria-hidden="true" data-drop-bar className="h-1 -my-0.5 rounded-full bg-[rgb(1,92,171)] dark:bg-[rgb(110,168,236)]" />;

export function BoardWorkspace({
  doc,
  onUpdate,
  onOpenScene,
  onUndo,
  onRedo,
  canNumber,
  onNumber,
  notify,
  focus,
  onFocusEnd,
  onOpenPerson,
  onOpenModel,
}: {
  doc: ProjectDocument;
  onUpdate: (change: (doc: ProjectDocument) => ProjectDocument) => void;
  onOpenScene: (offset: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  /** ¿Hay encabezados numerados que ya no siguen el orden? */
  canNumber: (content: string) => boolean;
  onNumber: () => void;
  notify: (message: string, opts?: Omit<ToastMessage, 'id' | 'message'>) => void;
  /** Personaje cuyas escenas se miran: las demás se atenúan */
  focus: string | null;
  onFocusEnd: () => void;
  onOpenPerson: (id: string, anchor: Anchor, scene?: string) => void;
  onOpenModel: (scene: string) => void;
}) {
  const { t } = useI18n();
  const b = t.board;
  const trials = useMemo(() => readTrials(doc.cards), [doc.cards]);
  const [view, setView] = useState(() => lastView.get(doc.id) ?? '');
  const trial = trials[view];
  const trialId = trial ? view : '';
  const [open, setOpen] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'new' | 'rename' | 'apply' | 'delete' | null>(null);
  const [name, setName] = useState('');
  const pick = (id: string) => {
    lastView.set(doc.id, id);
    setView(id);
  };

  const order = useMemo(
    () => (trial ? resolveTrial(doc, trial) : orderOf(doc)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc.content, doc.cards, trial]
  );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cards = useMemo(() => boardOf(doc), [doc.content, doc.cards]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const columns = useMemo(() => columnsOf(doc, order), [doc.content, doc.cards, order]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const people = useMemo(() => charactersOf(doc), [doc.content, doc.cards, doc.extra]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const turns = useMemo(() => turnsOf(doc), [doc.content, doc.cards, doc.extra]);
  /** Quién está en cada tarjeta: los que hablan y, detrás, los apuntados a mano */
  const inCard = useMemo(() => {
    const names = new Map(people.flatMap((c) => [c.name, ...c.aliases].map((n) => [n, c] as const)));
    const byId = new Map(people.map((c) => [c.id, c]));
    return new Map(
      [...cards].map(([id, c]) => {
        const speak = c.characters.map((n) => names.get(cleanName(n))).filter((x) => x !== undefined);
        const cast = (Array.isArray(c.data.cast) ? c.data.cast : []).map((x) => byId.get(x)).filter((x) => x !== undefined);
        return [id, [...new Set([...speak, ...cast])] as Person[]];
      })
    );
  }, [cards, people]);
  const focused = people.find((c) => c.id === focus);
  const looseIds = useMemo(() => {
    const shown = new Set(order);
    const out = trial ? trial.out.filter((k) => cards.has(k) && !cards.get(k)!.loose) : [];
    return [...out, ...doc.cards.unplaced.map((u) => u.id)].filter((k) => !shown.has(k));
  }, [order, trial, cards, doc.cards.unplaced]);

  // ── Deshacer ──
  // En el orden actual se deshace el guion; en una prueba, sus propios movimientos
  const [past, setPast] = useState<Record<string, { back: string[][]; next: string[][] }>>({});
  const steps = past[trialId] ?? { back: [], next: [] };
  const canUndo = trial ? steps.back.length > 0 : doc.undoStack.length > 0;
  const canRedo = trial ? steps.next.length > 0 : doc.redoStack.length > 0;
  const go = (undo: boolean) => {
    if (!trial) {
      if (undo) onUndo();
      else onRedo();
      return;
    }
    const from = undo ? steps.back : steps.next;
    const to = from[from.length - 1];
    if (!to) return;
    const back = undo ? steps.back.slice(0, -1) : [...steps.back, order];
    const next = undo ? [...steps.next, order] : steps.next.slice(0, -1);
    setPast({ ...past, [trialId]: { back, next } });
    onUpdate((d) => setTrialOrder(d, trialId, to));
  };

  const setOrder = (next: string[]) => {
    if (next.length === order.length && next.every((k, i) => k === order[i])) return;
    if (trial) {
      setPast({ ...past, [trialId]: { back: [...steps.back.slice(-79), order], next: [] } });
      onUpdate((d) => setTrialOrder(d, trialId, next));
    } else {
      onUpdate((d) => arrange(d, next, b.provisional));
    }
  };

  /** Lleva la tarjeta detrás de `after`, o a «Sin colocar» */
  const place = (key: string, after: string | typeof LOOSE) => {
    if (after === LOOSE) {
      if (!order.includes(key)) return;
      setOrder(order.filter((k) => k !== key));
      if (!trial) notify(b.retired, { actionLabel: t.common.undo, onAction: onUndo });
      return;
    }
    setOrder(moveScene(order.includes(key) ? order : [...order, key], key, after));
  };
  /** Al final de un acto o secuencia */
  const moveToEnd = (key: string, place_: string) => {
    if (place_ === LOOSE) return place(key, LOOSE);
    const group = columns.flatMap((c) => c.groups.map((g) => ({ id: g.key ?? c.key ?? '', scenes: g.scenes }))).find((g) => g.id === place_);
    const last = group?.scenes.filter((k) => k !== key).pop();
    place(key, last ?? (place_ || START));
  };

  // ── Arrastrar ──
  const boardRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const targetRef = useRef<Target | null>(null);
  const dropped = useRef(false);
  const stop = useRef<(() => void) | null>(null);
  const live = useRef({ place, order, setOrder });
  live.current = { place, order, setOrder };
  useEffect(() => () => stop.current?.(), []);

  const findTarget = (d: Drag, x: number, y: number): Target | null => {
    const lists = [...(boardRef.current?.querySelectorAll<HTMLElement>('[data-column]') ?? [])];
    const list = lists.find((el) => {
      const r = el.getBoundingClientRect();
      return x >= r.left - 6 && x <= r.right + 6;
    });
    if (!list) return null;
    const column = list.dataset.column!;
    if (column === LOOSE) return d.kind === 'scene' ? { column, after: LOOSE } : null;
    const first = column || START;
    const slots = [...list.querySelectorAll<HTMLElement>('[data-slot]')].filter((el) => el.dataset.slot !== d.key);
    const middle = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    };
    if (d.kind === 'scene') {
      const above = slots.filter((el) => middle(el) < y);
      return { column, after: above.length ? above[above.length - 1].dataset.slot! : first };
    }
    const next = slots.filter((el) => el.dataset.seq !== undefined).find((el) => middle(el) > y);
    const at = next ? slots.indexOf(next) : slots.length;
    return { column, after: slots[at - 1]?.dataset.slot ?? first, before: next?.dataset.slot ?? null };
  };

  const begin = (d: Drag, el: HTMLElement, x0: number, y0: number, touch: boolean) => {
    const r = el.getBoundingClientRect();
    const ghost = el.cloneNode(true) as HTMLDivElement;
    ghost.removeAttribute('data-slot');
    ghost.removeAttribute('data-board-card');
    ghost.setAttribute('aria-hidden', 'true');
    Object.assign(ghost.style, {
      position: 'fixed', left: '0', top: '0', width: `${r.width}px`, zIndex: '60', pointerEvents: 'none',
      boxShadow: '0 12px 30px rgba(0,0,0,.22)', cursor: 'grabbing', background: 'var(--gs-board-ghost)',
    });
    document.body.appendChild(ghost);
    ghostRef.current = ghost;
    let [x, y] = [x0, y0];
    const draw = () => {
      ghost.style.transform = `translate(${r.left + x - x0}px, ${r.top + y - y0}px) rotate(1.2deg)`;
      const next = findTarget(d, x, y);
      const old = targetRef.current;
      if (next?.column === old?.column && next?.after === old?.after && next?.before === old?.before) return;
      targetRef.current = next;
      setTarget(next);
    };
    setDrag(d);
    document.documentElement.classList.add('gs-card-dragging');
    draw();
    const move = (e: PointerEvent) => {
      [x, y] = [e.clientX, e.clientY];
      draw();
    };
    // Cerca de los bordes el Tablero se desplaza solo
    let frame = 0;
    const push = (pos: number, from: number, to: number) => (pos < from + 48 ? -Math.ceil((from + 48 - pos) / 5) : pos > to - 48 ? Math.ceil((pos - to + 48) / 5) : 0);
    const tick = () => {
      const board = boardRef.current;
      if (board) {
        const area = board.getBoundingClientRect();
        const list = document.elementsFromPoint(x, y).find((n): n is HTMLElement => n instanceof HTMLElement && n.dataset.column !== undefined);
        const [dx, dy] = [push(x, area.left, area.right), list ? push(y, list.getBoundingClientRect().top, list.getBoundingClientRect().bottom) : 0];
        if (dx) board.scrollLeft += dx;
        if (dy && list) list.scrollTop += dy;
        if (dx || dy) draw();
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const hold = (e: TouchEvent) => e.preventDefault();
    const finish = (drop: boolean) => {
      stop.current = null;
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('touchmove', hold);
      window.removeEventListener('keydown', key, true);
      document.documentElement.classList.remove('gs-card-dragging');
      ghost.remove();
      const to = targetRef.current;
      targetRef.current = null;
      setTarget(null);
      setDrag(null);
      dropped.current = true;
      window.setTimeout(() => (dropped.current = false), 0);
      if (!drop || !to) return;
      if (d.kind === 'scene') live.current.place(d.key, to.after);
      else live.current.setOrder(moveSequence(live.current.order, d.key, to.column || null, to.before ?? null));
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      finish(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
    if (touch) window.addEventListener('touchmove', hold, { passive: false });
    stop.current = cancel;
  };

  // Con ratón se coge al moverla; con el dedo, al mantenerla pulsada (así deslizar desplaza)
  const beginRef = useRef(begin);
  beginRef.current = begin;
  const onDown = useCallback((e: React.PointerEvent, d: Drag) => {
    if (e.button !== 0) return;
    const el = e.currentTarget as HTMLElement;
    const [x0, y0] = [e.clientX, e.clientY];
    let [x, y] = [x0, y0];
    const touch = e.pointerType === 'touch';
    let timer = 0;
    const clear = () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', clear);
      window.removeEventListener('pointercancel', clear);
    };
    const move = (ev: PointerEvent) => {
      [x, y] = [ev.clientX, ev.clientY];
      const far = Math.hypot(x - x0, y - y0);
      if (touch ? far > 8 : far > 5) {
        clear();
        if (!touch) beginRef.current(d, el, x0, y0, false);
      }
    };
    if (touch)
      timer = window.setTimeout(() => {
        clear();
        navigator.vibrate?.(12);
        beginRef.current(d, el, x, y, true);
      }, 350);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', clear);
    window.addEventListener('pointercancel', clear);
  }, []);

  // Las tarjetas se deslizan hasta su nuevo sitio
  const spots = useRef(new Map<string, { x: number; y: number }>());
  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const now = new Map<string, { x: number; y: number }>();
    for (const el of board.querySelectorAll<HTMLElement>('[data-slot]')) {
      const list = el.closest<HTMLElement>('[data-column]')!;
      now.set(el.dataset.slot!, { x: list.offsetLeft, y: el.offsetTop });
      const was = spots.current.get(el.dataset.slot!);
      const at = now.get(el.dataset.slot!)!;
      if (still || !was || (was.x === at.x && Math.abs(was.y - at.y) < 1)) continue;
      el.animate([{ transform: `translate(${was.x - at.x}px, ${was.y - at.y}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
    spots.current = now;
  }, [order, looseIds]);

  // ── Abrir ──
  // Un clic abre la ficha y dos van a la escena: se espera un instante para distinguirlos
  const clickTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(clickTimer.current), []);
  const openCard = useCallback((id: string) => {
    if (dropped.current) return;
    window.clearTimeout(clickTimer.current);
    clickTimer.current = window.setTimeout(() => setOpen(id), 230);
  }, []);
  const goRef = useRef<(id: string) => void>(() => undefined);
  goRef.current = (id) => {
    window.clearTimeout(clickTimer.current);
    const at = doc.cards.placed.find((c) => c.id === id);
    if (at) onOpenScene(at.offset);
    else setOpen(id);
  };
  const goTo = useCallback((id: string) => goRef.current(id), []);

  const personRef = useRef(onOpenPerson);
  personRef.current = onOpenPerson;
  const openPerson = useCallback((id: string, anchor: Anchor, scene: string) => {
    if (!dropped.current) personRef.current(id, anchor, scene);
  }, []);

  const newIdea = () => {
    const id = newId();
    onUpdate((d) => addIdea(d, id, ''));
    setOpen(id);
  };
  /** Una idea que se deja en blanco no se queda */
  const closeCard = () => {
    const card = open ? cards.get(open) : undefined;
    if (card?.loose?.origin === 'idea' && !card.loose.text.trim() && !card.data.notes?.trim()) onUpdate((d) => removeLoose(d, card.id));
    setOpen(null);
  };

  // Ctrl+Z y Ctrl+Mayús+Z, salvo si se está escribiendo en la ficha
  const goKeys = useRef(go);
  goKeys.current = go;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k !== 'z' && k !== 'y') return;
      if ((e.target as HTMLElement).closest?.('input, textarea, [contenteditable], [role=dialog]')) return;
      e.preventDefault();
      goKeys.current(k === 'z' && !e.shiftKey);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const diff = useMemo(
    () => (trial ? diffTrial(doc, trial) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc.content, doc.cards, trial]
  );
  const unchanged = trial ? orderOf(doc).join('\n') === order.join('\n') : true;
  const apply = () => {
    const next = applyTrial(doc, trialId, b.provisional);
    onUpdate((d) => applyTrial(d, trialId, b.provisional));
    setDialog(null);
    pick('');
    const numbers = canNumber(next.content);
    notify(b.applied, {
      ...(numbers ? { actionLabel: b.number, onAction: onNumber, secondaryLabel: t.common.undo, onSecondary: onUndo } : { actionLabel: t.common.undo, onAction: onUndo }),
      duration: 10000,
    });
  };

  const card = open ? cards.get(open) : undefined;
  const placeOf = (id: string) => {
    for (const c of columns) for (const g of c.groups) if (g.scenes.includes(id)) return g.key ?? c.key ?? '';
    return LOOSE;
  };
  const iconBtn = `${btnSecondary} !px-0 w-9`;
  const column = 'shrink-0 w-[17rem] h-full flex flex-col rounded-xl bg-black/4 dark:bg-white/5 gs-board-column';
  const barAt = (col: string, after: string) => target?.column === col && target.after === after && <Bar />;
  const cardOf = (id: string) => {
    const c = cards.get(id);
    const who = inCard.get(id) ?? NOBODY;
    return c ? <Card card={c} people={who} dim={Boolean(focused) && !who.some((x) => x.id === focus)} turn={turns.has(id)} onPerson={openPerson} dragging={drag?.key === id} onDown={onDown} onOpen={openCard} onGo={goTo} /> : null;
  };
  const scenesOf = (list: { scenes: string[] }[]) => list.reduce((n, g) => n + g.scenes.length, 0);

  return (
    <section className="gs-board flex-1 min-w-0 h-full flex flex-col" aria-label={b.title}>
      <div className="shrink-0 px-3 py-2 flex flex-wrap items-center gap-2 border-b border-[var(--gs-border)]">
        <button type="button" className={iconBtn} disabled={!canUndo} onClick={() => go(true)} aria-label={t.common.undo} title={t.common.undo}>
          <Undo2 className="w-4 h-4" />
        </button>
        <button type="button" className={iconBtn} disabled={!canRedo} onClick={() => go(false)} aria-label={t.common.redo} title={t.common.redo}>
          <Redo2 className="w-4 h-4" />
        </button>
        <select
          aria-label={b.orderLabel}
          value={trialId}
          onChange={(e) => pick(e.target.value)}
          className="h-9 max-w-[14rem] px-2.5 rounded-lg border border-[var(--gs-border)] bg-black/5 dark:bg-white/8 text-xs font-medium text-[var(--gs-text)] cursor-pointer"
        >
          <option value="">{b.current}</option>
          {Object.entries(trials).map(([id, x]) => (
            <option key={id} value={id}>
              {x.name}
            </option>
          ))}
        </select>
        {trial && (
          <>
            <button type="button" className={iconBtn} aria-label={b.rename} title={b.rename} onClick={() => { setName(trial.name); setDialog('rename'); }}>
              <Pencil className="w-4 h-4" />
            </button>
            <button type="button" className={iconBtn} aria-label={b.deleteTrial} title={b.deleteTrial} onClick={() => setDialog('delete')}>
              <Trash2 className="w-4 h-4" />
            </button>
          </>
        )}
        <button type="button" className={btnSecondary} onClick={() => { setName(b.trialName(Object.keys(trials).length + 1)); setDialog('new'); }}>
          <CopyPlus className="w-4 h-4" /> {b.tryOther}
        </button>
        {trial && (
          <>
            <span className="text-xs text-[var(--gs-muted)]" role="status">
              {unchanged ? b.sameAsScript : b.trialNote}
            </span>
            <button type="button" className={`${btnPrimary} ml-auto`} disabled={unchanged} onClick={() => setDialog('apply')}>
              <Check className="w-4 h-4" /> {b.apply}
            </button>
          </>
        )}
      </div>

      {focused && (
        <div className="shrink-0 px-3 py-1.5 flex items-center gap-3 border-b border-[var(--gs-border)] bg-[rgb(245,212,9)]/15 text-sm">
          <p className="min-w-0 font-semibold break-words" role="status">{t.people.focus(focused.name)}</p>
          <button type="button" className={`${btnSecondary} !h-8 ml-auto`} onClick={onFocusEnd}>{t.people.focusEnd}</button>
        </div>
      )}
      <div ref={boardRef} className="gs-board-scroll flex-1 min-h-0 overflow-x-auto overflow-y-hidden flex gap-3 p-3">
        {columns.map((c) => (
          <div key={c.key ?? START} className={column}>
            <header className="shrink-0 px-3 pt-2.5 pb-2 flex items-baseline gap-2">
              <h2 className="flex-1 min-w-0 text-xs font-bold break-words">{c.label || (columns.length > 1 ? b.noAct : b.script)}</h2>
              <span className="text-[11px] tabular-nums text-[var(--gs-muted)]">{b.scenes(scenesOf(c.groups))}</span>
            </header>
            <div data-column={c.key ?? ''} className="relative flex-1 min-h-0 overflow-y-auto px-2 pb-3 flex flex-col gap-2">
              {barAt(c.key ?? '', c.key ?? START)}
              {c.groups.map((g) => (
                <div key={g.key ?? 'none'} className="contents">
                  {g.key && (
                    <>
                      <h3
                        data-slot={g.key}
                        data-seq=""
                        title={b.sequenceHint}
                        onPointerDown={(e) => onDown(e, { kind: 'seq', key: g.key! })}
                        className={`mt-1 px-2 py-1.5 rounded-md text-xs font-semibold border-l-4 border-[rgb(1,92,171)] bg-[rgb(1,92,171)]/8 dark:bg-[rgb(110,168,236)]/15 cursor-grab select-none break-words ${drag?.key === g.key ? 'opacity-35' : ''}`}
                      >
                        {g.label}
                      </h3>
                      {barAt(c.key ?? '', g.key)}
                    </>
                  )}
                  {g.scenes.map((id) => (
                    <div key={id} className="contents">
                      {cardOf(id)}
                      {barAt(c.key ?? '', id)}
                    </div>
                  ))}
                </div>
              ))}
              {!scenesOf(c.groups) && !drag && <p className="px-2 py-4 text-xs text-[var(--gs-muted)]">{b.emptyAct}</p>}
            </div>
          </div>
        ))}
        <div className={`${column} gs-board-loose border border-dashed border-[var(--gs-muted)]/50`}>
          <header className="shrink-0 px-3 pt-2 pb-2 flex items-center gap-2">
            <h2 className="flex-1 min-w-0 text-xs font-bold">{b.loose}</h2>
            <button type="button" className={`${btnSecondary} !h-8 !px-2.5`} onClick={newIdea}>
              <Plus className="w-3.5 h-3.5" /> {b.idea}
            </button>
          </header>
          <div data-column={LOOSE} className={`relative flex-1 min-h-0 overflow-y-auto px-2 pb-3 flex flex-col gap-2 rounded-b-xl ${target?.column === LOOSE ? 'bg-[rgb(1,92,171)]/10' : ''}`}>
            {looseIds.map((id) => (
              <div key={id} className="contents">
                {cardOf(id)}
              </div>
            ))}
            {!looseIds.length && <p className="px-2 py-4 text-xs leading-relaxed text-[var(--gs-muted)]">{b.emptyLoose}</p>}
          </div>
        </div>
      </div>

      {card && (
        <SceneCardDialog
          key={card.id}
          card={card}
          columns={columns}
          place={placeOf(card.id)}
          onData={(patch) => onUpdate((d) => editData(d, card.id, patch))}
          onText={card.loose?.origin === 'idea' ? (text) => onUpdate((d) => editLoose(d, card.id, { text })) : undefined}
          onMove={(to) => moveToEnd(card.id, to)}
          onOpenScene={card.loose ? undefined : () => goTo(card.id)}
          people={people}
          onPresent={(id, on) => onUpdate((d) => setPresent(d, card.id, id, on))}
          onOpenPerson={(id, anchor) => onOpenPerson(id, anchor, card.id)}
          onOpenModel={card.loose ? undefined : () => onOpenModel(card.id)}
          onDelete={
            card.loose
              ? () => {
                  const { loose, data } = card;
                  onUpdate((d) => removeLoose(d, card.id));
                  setOpen(null);
                  notify(b.removed, {
                    actionLabel: t.common.undo,
                    onAction: () => onUpdate((d) => editData(addLoose(d, loose!), loose!.id, data)),
                  });
                }
              : undefined
          }
          onClose={closeCard}
        />
      )}

      {(dialog === 'new' || dialog === 'rename') && (
        <ModalFrame title={dialog === 'new' ? b.tryOther : b.rename} subtitle={dialog === 'new' ? b.tryNote : undefined} onClose={() => setDialog(null)} maxWidth="max-w-sm">
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = name.trim();
              if (!clean) return;
              if (dialog === 'rename') onUpdate((d) => renameTrial(d, trialId, clean));
              else {
                const id = newId();
                onUpdate((d) => createTrial(d, id, clean, trial));
                pick(id);
              }
              setDialog(null);
            }}
          >
            <input
              autoFocus
              aria-label={b.nameLabel}
              value={name}
              maxLength={60}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-black/5 dark:bg-white/8 border border-[var(--gs-border)] text-sm focus:outline-none focus:ring-2 focus:ring-neutral-500/40"
            />
            <div className="flex justify-end gap-2">
              <button type="button" className={btnSecondary} onClick={() => setDialog(null)}>{t.common.cancel}</button>
              <button type="submit" className={btnPrimary} disabled={!name.trim()}>{dialog === 'new' ? b.create : b.rename}</button>
            </div>
          </form>
        </ModalFrame>
      )}
      {dialog === 'apply' && diff && (
        <ModalFrame title={b.apply} subtitle={trial?.name} onClose={() => setDialog(null)} maxWidth="max-w-sm">
          <ul className="text-sm leading-relaxed list-disc pl-5">
            {diff.moved > 0 && <li>{b.willMove(diff.moved)}</li>}
            {diff.removed > 0 && <li>{b.willRemove(diff.removed)}</li>}
            {diff.added > 0 && <li>{b.willAdd(diff.added)}</li>}
            {!diff.moved && !diff.removed && !diff.added && <li>{b.willReorder}</li>}
          </ul>
          <p className="mt-3 text-xs text-[var(--gs-muted)]">{b.applyNote}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={() => setDialog(null)}>{t.common.cancel}</button>
            <button type="button" autoFocus className={btnPrimary} onClick={apply}>{b.apply}</button>
          </div>
        </ModalFrame>
      )}
      {dialog === 'delete' && trial && (
        <ModalFrame title={b.deleteTrial} subtitle={trial.name} onClose={() => setDialog(null)} maxWidth="max-w-sm">
          <p className="text-sm">{b.deleteNote}</p>
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={() => setDialog(null)}>{t.common.cancel}</button>
            <button type="button" autoFocus className={btnPrimary} onClick={() => { onUpdate((d) => removeTrial(d, trialId)); setDialog(null); pick(''); }}>
              {b.deleteTrial}
            </button>
          </div>
        </ModalFrame>
      )}
    </section>
  );
}
