import { useState, useRef, useEffect, useLayoutEffect } from 'react';
import {
  ListTree,
  ListOrdered,
  ClipboardList,
  Users,
  MapPin,
  IdCard,
} from 'lucide-react';
import { LEVELS, outlineParents, sceneSynopsis } from '../lib/parser';
import { StructureResizer } from './PanelResizer';
import { watchDragTry } from '../lib/dragTry';
import { useI18n } from '../contexts/I18nContext';
import { rectOf } from './RolesEditor';
import type { Anchor } from './CharacterBox';
import type { OutlineItem, SidebarTab } from '../types/guion';

interface StructurePanelProps {
  text: string;
  outline: OutlineItem[];
  characters: string[];
  locations: string[];
  onSceneActivate: (line: number) => void;
  /** Mueve un elemento varias posiciones entre sus hermanos (negativo = arriba) */
  onReorderOutlineItem: (index: number, steps: number) => void;
  /** Han intentado mover una escena en la Escaleta: eso se hace en el Tablero */
  onMoveInEscaleta: () => void;
  /** Numera de nuevo actos y secuencias según su orden actual */
  onRenumber: () => void;
  onJumpToTerm: (term: string) => void;
  /** Abre la ficha del personaje junto a su nombre */
  onOpenPerson: (name: string, anchor: Anchor) => void;
}

const TABS: ReadonlyArray<{ key: SidebarTab; label: string; Icon: typeof ListTree }> = [
  { key: 'outline', label: 'Estructura', Icon: ListTree },
  { key: 'escaleta', label: 'Escaleta', Icon: ClipboardList },
  { key: 'characters', label: 'Personajes', Icon: Users },
  { key: 'locations', label: 'Locaciones', Icon: MapPin },
];

export function StructurePanel({
  text,
  outline,
  characters,
  locations,
  onSceneActivate,
  onReorderOutlineItem,
  onMoveInEscaleta,
  onRenumber,
  onJumpToTerm,
  onOpenPerson,
}: StructurePanelProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<SidebarTab>('outline');
  // Las tarjetas se deslizan hasta su nuevo sitio con un movimiento continuo y
  // suave, sin rebotes. Se mide dónde se ven en ese instante (aunque estén a
  // mitad de una animación), así que si se reordenan otra vez siguen desde ahí.
  const listRef = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  // Cambia al soltar una tarjeta arrastrada, para que todas se asienten suavemente
  const [settle, setSettle] = useState(0);
  const visualTops = () => {
    const list = listRef.current;
    const map = new Map<string, number>();
    if (!list) return map;
    const base = list.getBoundingClientRect().top - list.scrollTop;
    list.querySelectorAll<HTMLElement>('[data-card]').forEach((el) => {
      map.set(el.dataset.card!, el.getBoundingClientRect().top - base);
    });
    return map;
  };
  useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const before = positions.current;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const cards = Array.from(list.querySelectorAll<HTMLElement>('[data-card]'));
    // Sin animaciones en curso se lee la posición real de cada tarjeta
    cards.forEach((el) => el.getAnimations().forEach((a) => a.cancel()));
    const after = visualTops();
    cards.forEach((el) => {
      const from = before.get(el.dataset.card!);
      const to = after.get(el.dataset.card!);
      if (still || from === undefined || to === undefined || Math.abs(from - to) < 1) return;
      el.animate([{ transform: `translateY(${from - to}px)` }, { transform: 'translateY(0)' }], {
        duration: 560 + Math.min(Math.abs(from - to), 400) * 0.6,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      });
    });
    positions.current = after;
  }, [outline, activeTab, settle]);
  const seen = new Map<string, number>();


  // ── Arrastrar tarjetas ──
  // Se arrastra la tarjeta con todo lo que contiene (un acto lleva sus secuencias y
  // escenas). Solo cae entre sus hermanas; las demás se apartan con suavidad y, al
  // soltar, todo se desliza a su sitio desde donde se ve.
  const parents = outlineParents(outline);
  const blockEnd = (idx: number) => {
    let j = idx + 1;
    while (j < outline.length && LEVELS[outline[j].type] > LEVELS[outline[idx].type]) j++;
    return j;
  };
  const draggedRef = useRef(false);
  const [drag, setDrag] = useState<{
    idx: number;
    startY: number;
    dy: number;
    active: boolean;
    shifts: number[]; // desplazamiento de cada tarjeta mientras se arrastra
    steps: number;
    /** Arrastre con el dedo: la lista no se desplaza y se mueve sola cerca de sus bordes */
    touch?: boolean;
    /** scrollTop de la lista al empezar, para sumar lo que se desplace mientras se arrastra */
    scroll0?: number;
  } | null>(null);

  // ── Con el dedo: mantener pulsado coge la tarjeta ──
  // Si el dedo se mueve antes, es desplazar la lista (no se arrastra nada). Al cogerla
  // vibra un instante y se levanta; con ratón todo sigue como siempre.
  const LONG_PRESS_MS = 350;
  const pressRef = useRef<{ timer: number; idx: number; x: number; y: number; lastY: number } | null>(null);
  const lastYRef = useRef(0);
  /** Desde que se coge la tarjeta hasta soltarla, la lista no se desplaza con el dedo */
  const holdRef = useRef(false);

  const cancelPress = () => {
    if (pressRef.current) window.clearTimeout(pressRef.current.timer);
    pressRef.current = null;
  };

  const startPress = (idx: number, x: number, y: number) => {
    cancelPress();
    const timer = window.setTimeout(() => {
      const pending = pressRef.current;
      pressRef.current = null;
      if (!pending) return;
      navigator.vibrate?.(12);
      holdRef.current = true;
      document.documentElement.classList.add('gs-card-dragging');
      lastYRef.current = pending.lastY;
      setDrag({
        idx: pending.idx,
        startY: pending.lastY,
        dy: 0,
        active: true,
        shifts: outline.map(() => 0),
        steps: 0,
        touch: true,
        scroll0: listRef.current?.scrollTop ?? 0,
      });
    }, LONG_PRESS_MS);
    pressRef.current = { timer, idx, x, y, lastY: y };
  };

  // Mientras se espera la pulsación larga: moverse o soltar la anula
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const pending = pressRef.current;
      if (!pending || e.pointerType !== 'touch') return;
      pending.lastY = e.clientY;
      if (Math.hypot(e.clientX - pending.x, e.clientY - pending.y) > 8) cancelPress();
    };
    const onEnd = () => cancelPress();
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
  }, []);

  useEffect(() => {
    if (!drag) return;
    const cards = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-card]') ?? []);
    if (cards.length !== outline.length) return;
    // Medidas sin desplazamientos: cada tarjeta, con su hueco inferior
    const tops = cards.map((el) => el.offsetTop);
    const gap = cards.length > 1 ? tops[1] - (tops[0] + cards[0].offsetHeight) : 4;
    const blockSpan = (i: number) => {
      const end = blockEnd(i) - 1;
      return { top: tops[i], bottom: tops[end] + cards[end].offsetHeight + gap };
    };
    const siblings = outline
      .map((_, i) => i)
      .filter((i) => outline[i].type === outline[drag.idx].type && parents[i] === parents[drag.idx]);
    const p = siblings.indexOf(drag.idx);
    const own = blockSpan(drag.idx);
    const size = own.bottom - own.top;
    const list = listRef.current;

    const moveTo = (clientY: number) => {
      // Lo que se haya desplazado la lista durante un arrastre con el dedo también cuenta
      const scrolled = drag.touch && list ? list.scrollTop - (drag.scroll0 ?? 0) : 0;
      const dy = clientY - drag.startY + scrolled;
      if (!drag.active && Math.abs(dy) < 5) return;
      const center = (own.top + own.bottom) / 2 + dy;
      const others = siblings.filter((i) => i !== drag.idx);
      const q = others.filter((i) => {
        const b = blockSpan(i);
        return (b.top + b.bottom) / 2 < center;
      }).length;
      const shifts = outline.map(() => 0);
      const end = blockEnd(drag.idx);
      for (let i = drag.idx; i < end; i++) shifts[i] = dy;
      // Las hermanas que quedan del otro lado se apartan lo que mide el bloque arrastrado
      const moveBlock = (s: number, by: number) => {
        for (let i = s; i < blockEnd(s); i++) shifts[i] = by;
      };
      if (q > p) siblings.slice(p + 1, q + 1).forEach((s) => moveBlock(s, -size));
      if (q < p) siblings.slice(q, p).forEach((s) => moveBlock(s, size));
      setDrag({ ...drag, dy, active: true, shifts, steps: q - p });
    };
    const onMove = (e: PointerEvent) => {
      lastYRef.current = e.clientY;
      moveTo(e.clientY);
    };
    const onUp = () => {
      const current = drag;
      if (!current.active) {
        setDrag(null);
        return;
      }
      draggedRef.current = true;
      window.setTimeout(() => (draggedRef.current = false), 0);
      // Punto de partida de la animación: donde se ve cada tarjeta al soltar
      positions.current = visualTops();
      setDrag(null);
      if (current.steps) onReorderOutlineItem(current.idx, current.steps);
      setSettle((n) => n + 1);
    };
    // El sistema canceló el gesto (p. ej. para desplazar): nada se reordena
    const onCancel = () => {
      if (drag.active) {
        draggedRef.current = true;
        window.setTimeout(() => (draggedRef.current = false), 0);
        positions.current = visualTops();
        setSettle((n) => n + 1);
      }
      setDrag(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);

    // Con el dedo: la lista no se desplaza bajo la tarjeta, y cerca de sus bordes
    // se desplaza sola para llevar la tarjeta más arriba o más abajo
    let frame = 0;
    if (drag.touch) {
      const EDGE = 56;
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
  }, [drag, outline]);

  // Fuera de un arrastre con el dedo, la clase desaparece (la usan los gestos de los paneles)
  useEffect(() => {
    if (drag?.touch) return;
    holdRef.current = false;
    document.documentElement.classList.remove('gs-card-dragging');
  }, [drag?.touch]);
  const scenes = outline.filter((item) => item.type === 'SCENE');

  const counts: Record<SidebarTab, number> = {
    outline: outline.length,
    escaleta: scenes.length,
    characters: characters.length,
    locations: locations.length,
  };

  const activeTabIdx = TABS.findIndex((tb) => tb.key === activeTab);
  const activeMeta = TABS[activeTabIdx];
  const tabLabel = (key: SidebarTab) => t.structure.tabs[key];

  return (
    <aside className="gs-glass-sidebar relative border-r w-[var(--gs-structure-w,272px)] shrink-0 flex flex-col h-full min-h-0 select-none">
      <StructureResizer />
      {/* Segmented switcher with spring sliding indicator */}
      <div className="p-2.5 pb-1.5">
        <div className="relative grid grid-cols-4 p-1 rounded-lg bg-black/6 dark:bg-white/8">
          <span
            aria-hidden="true"
            className="gs-seg-thumb absolute top-1 bottom-1 left-1 rounded-md bg-white dark:bg-white/16 shadow-sm pointer-events-none"
            style={{
              width: 'calc((100% - 8px) / 4)',
              transform: `translateX(${activeTabIdx * 100}%)`,
            }}
          />
          {TABS.map(({ key, Icon }) => {
            const active = activeTab === key;
            const label = tabLabel(key);
            return (
              <button
                key={key}
                type="button"
                title={label}
                aria-label={label}
                onClick={() => setActiveTab(key)}
                className={`relative z-10 h-8 rounded-md flex items-center justify-center transition-colors cursor-pointer ${
                  active
                    ? 'text-[var(--gs-text)]'
                    : 'text-[var(--gs-muted)] hover:text-[var(--gs-text)]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 transition-transform duration-200 ${
                    active ? 'scale-110' : 'hover:scale-105'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </div>

      {/* Heading */}
      <div className="px-3.5 py-2 flex items-center gap-2 border-b border-[var(--gs-border)]">
        <h2 className="flex-1 text-xs font-semibold text-[var(--gs-text)]">{tabLabel(activeMeta.key)}</h2>
        {activeTab === 'outline' && outline.length > 0 && (
          <button
            type="button"
            onClick={onRenumber}
            title="Numerar de nuevo actos, secuencias y escenas según su orden actual"
            className="gs-press h-6 px-2 rounded-md border border-[var(--gs-border)] text-[11px] font-medium inline-flex items-center gap-1 text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
          >
            <ListOrdered className="w-3.5 h-3.5" /> Numerar
          </button>
        )}
        <span className="text-xs text-[var(--gs-muted)] tabular-nums">
          {counts[activeTab]}
        </span>
      </div>

      {/* Body with animated panel transition */}
      <div
        ref={listRef}
        key={activeTab}
        className={`gs-panel-swap flex-1 overflow-y-auto p-2 flex flex-col gap-1 ${drag?.active ? 'gs-dragging' : ''}`}
      >
        {activeTab === 'outline' && (
          <>
            {outline.length === 0 ? (
              <p className="text-xs text-[var(--gs-muted)] px-2.5 py-6 leading-relaxed">
                {t.structure.emptyOutlinePrefix}
                <span className="font-script">{t.structure.actExample}</span>
                {t.structure.emptyOutlineMid1}
                <span className="font-script">{t.structure.seqExample}</span>
                {t.structure.emptyOutlineMid2}
                <span className="font-script">{t.structure.sceneExample}</span>
                {t.structure.emptyOutlineEnd}
              </p>
            ) : (
              outline.map((item, idx) => {
                const isBold = item.type === 'ACT' || item.type === 'SEQ';
                const typeTag = t.structure.typeTag[item.type];

                const base = `${item.type}-${item.text}`;
                seen.set(base, (seen.get(base) ?? 0) + 1);
                const cardKey = `${base}-${seen.get(base)}`;
                const accent =
                  item.type === 'ACT' ? 'rgb(203,15,16)' : item.type === 'SEQ' ? 'rgb(1,92,171)' : 'rgb(245,212,9)';

                return (
                  <div
                    key={cardKey}
                    data-card={cardKey}
                    style={{
                      borderLeftColor: accent,
                      animationDelay: `${Math.min(idx * 55, 440)}ms`,
                      ...(drag?.active
                        ? {
                            transform: `translateY(${drag.shifts[idx] ?? 0}px)`,
                            transition: idx >= drag.idx && idx < blockEnd(drag.idx) ? 'none' : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
                            ...(idx >= drag.idx && idx < blockEnd(drag.idx)
                              ? {
                                  position: 'relative',
                                  zIndex: 10,
                                  boxShadow: '0 10px 26px rgba(0,0,0,0.16)',
                                  cursor: 'grabbing',
                                  // Con el dedo la tarjeta se levanta un poco, para que se note que está cogida
                                  ...(drag.touch ? { scale: '1.03' } : {}),
                                }
                              : {}),
                          }
                        : {}),
                    }}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      // Con el dedo hay que mantener pulsado; así deslizar sigue desplazando la lista
                      if (e.pointerType === 'touch') {
                        startPress(idx, e.clientX, e.clientY);
                        return;
                      }
                      setDrag({ idx, startY: e.clientY, dy: 0, active: false, shifts: [], steps: 0 });
                    }}
                    onContextMenu={(e) => {
                      // La pulsación larga del móvil no debe abrir el menú del sistema
                      if (pressRef.current || drag?.touch) e.preventDefault();
                    }}
                    onMouseEnter={(e) => {
                      // Altura real del título, para desplegarlo hasta ahí con suavidad
                      const title = e.currentTarget.querySelector<HTMLElement>('.gs-outline-title');
                      if (title) title.style.setProperty('--gs-full', `${title.scrollHeight}px`);
                    }}
                    className={`gs-card gs-outline-card group shrink-0 rounded-lg flex items-center gap-1 pr-2 py-1.5 border-l-4 bg-[var(--gs-card-bg)] ${
                      item.type === 'ACT' ? '' : item.type === 'SEQ' ? 'ml-3' : 'ml-6'
                    } pl-2 cursor-grab active:cursor-grabbing`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (!draggedRef.current) onSceneActivate(item.line);
                      }}
                      title={t.structure.dragHint}
                      className="flex-1 min-w-0 text-left flex flex-col gap-0.5 cursor-[inherit] transition-transform duration-150 group-hover:translate-x-0.5"
                    >
                      <span
                        className={`text-xs text-[var(--gs-text)] ${
                          isBold ? 'font-semibold' : 'font-normal'
                        } gs-outline-title break-words`}
                      >
                        {item.text}
                      </span>
                      <span className="text-[11px] text-[var(--gs-muted)] tabular-nums">
                        {typeTag}
                        {item.type === 'SCENE' && ` ${scenes.findIndex((s) => s.line === item.line) + 1}`} · L{item.line}
                      </span>
                    </button>
                  </div>
                );
              })
            )}
          </>
        )}

        {activeTab === 'escaleta' && (
          <>
            {scenes.length === 0 ? (
              <p className="text-xs text-[var(--gs-muted)] px-2.5 py-6 leading-relaxed">
                {t.structure.emptyEscaleta}
              </p>
            ) : (
              scenes.map((scene, i) => {
                const synopsis = sceneSynopsis(text, outline, scene);
                return (
                  <button
                    key={`esc-${scene.text}-${i}`}
                    data-card={`esc-${scene.text}-${i}`}
                    type="button"
                    onPointerDown={(e) => {
                      draggedRef.current = false;
                      watchDragTry(e, () => {
                        // Al soltar no debe contar además como un clic
                        draggedRef.current = true;
                        onMoveInEscaleta();
                      });
                    }}
                    onContextMenu={(e) => {
                      if (draggedRef.current) e.preventDefault();
                    }}
                    onClick={() => {
                      if (!draggedRef.current) onSceneActivate(scene.line);
                      draggedRef.current = false;
                    }}
                    onMouseEnter={(e) => {
                      // Altura real de la sinopsis, para desplegarla hasta ahí con suavidad
                      const body = e.currentTarget.querySelector<HTMLElement>('.gs-synopsis');
                      if (body) body.style.setProperty('--gs-full', `${body.scrollHeight}px`);
                    }}
                    style={{ borderLeftColor: 'rgb(245,212,9)', animationDelay: `${Math.min(i * 55, 440)}ms` }}
                    className="gs-card gs-escaleta-card group shrink-0 text-left rounded-lg border-l-4 bg-[var(--gs-card-bg)] px-2.5 py-2 flex flex-col gap-0.5 cursor-pointer"
                  >
                    <span className="text-[11px] text-[var(--gs-muted)] tabular-nums">
                      {t.structure.scenePrefix} {String(i + 1).padStart(2, '0')} · L{scene.line}
                    </span>
                    <span className="text-xs font-semibold text-[var(--gs-text)] leading-snug">
                      {scene.text}
                    </span>
                    <span className="gs-synopsis text-xs text-[var(--gs-muted)] leading-snug">{synopsis}</span>
                  </button>
                );
              })
            )}
          </>
        )}

        {activeTab === 'characters' && (
          <>
            {characters.length === 0 ? (
              <p className="text-xs text-[var(--gs-muted)] px-2.5 py-6 leading-relaxed">
                {t.structure.emptyCharacters}
              </p>
            ) : (
              characters.map((name, i) => (
                <div key={name} className="flex items-center">
                <button
                  type="button"
                  onClick={() => onJumpToTerm(name)}
                  title={t.structure.jumpNextTitle}
                  style={{ animationDelay: `${Math.min(i * 22, 220)}ms` }}
                  className="gs-menu-item gs-press flex-1 min-w-0 text-left rounded-lg px-2.5 py-2 hover:bg-black/6 dark:hover:bg-white/8 hover:translate-x-1 text-xs font-semibold text-[var(--gs-text)] truncate cursor-pointer"
                >
                  {name}
                </button>
                <button
                  type="button"
                  aria-label={`${t.people.card}: ${name}`}
                  title={t.people.card}
                  onClick={(e) => onOpenPerson(name, rectOf(e.currentTarget))}
                  className="gs-press shrink-0 w-9 h-9 rounded-lg inline-flex items-center justify-center text-[var(--gs-muted)] hover:text-[var(--gs-text)] hover:bg-black/6 dark:hover:bg-white/8 cursor-pointer"
                >
                  <IdCard className="w-4 h-4" />
                </button>
                </div>
              ))
            )}
          </>
        )}

        {activeTab === 'locations' && (
          <>
            {locations.length === 0 ? (
              <p className="text-xs text-[var(--gs-muted)] px-2.5 py-6 leading-relaxed">
                {t.structure.emptyLocations}
              </p>
            ) : (
              locations.map((name, i) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => onJumpToTerm(name)}
                  title={t.structure.jumpNextTitle}
                  style={{ animationDelay: `${Math.min(i * 22, 220)}ms` }}
                  className="gs-menu-item gs-press shrink-0 text-left rounded-lg px-2.5 py-2 hover:bg-black/6 dark:hover:bg-white/8 hover:translate-x-1 text-xs text-[var(--gs-text)] truncate cursor-pointer"
                >
                  {name}
                </button>
              ))
            )}
          </>
        )}
      </div>
    </aside>
  );
}
