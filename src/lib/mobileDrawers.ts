// Cajones laterales en el móvil (solo con html.gs-phone; ver src/mobile.css).
// Funcionan con los mismos botones de la interfaz (que se conservan) y además:
// - empiezan cerrados: si un panel se abre sin que la persona lo haya pedido
//   (al arrancar, al abrir un proyecto o al cambiar de vista), se cierra solo;
// - siguen al dedo: arrastrar desde el borde izquierdo (o desde su pestaña) abre el
//   panel lateral, desde el derecho la Carpeta madre; arrastrarlos hacia su borde los
//   cierra. Al soltar se abren o cierran según lo recorrido y la velocidad;
// - tocar fuera de un cajón abierto lo cierra;
// - elegir una escena (Estructura) o una ficha (Historia) cierra el panel y deja ver el texto;
// - una pestaña en cada borde (cuando su panel está cerrado) lo abre con un toque;
// - window.gsBack(): el gesto «Atrás» de Android cierra primero menús, ventanas y paneles.
import { isPhone } from './device';

type Drawer = { side: 'left' | 'right'; open: string; hide: string; show: string };

const DRAWERS: Drawer[] = [
  {
    side: 'left',
    open: '.gs-sidebar-shell[data-open="true"]',
    hide: '[aria-label="Ocultar panel lateral"]',
    show: '[aria-label="Mostrar panel lateral"]',
  },
  {
    side: 'right',
    open: 'aside.gs-folder-panel',
    hide: '[aria-label="Ocultar Carpeta madre"]',
    show: '[aria-label="Mostrar Carpeta madre"]',
  },
];

const EDGE = 28; // px desde el borde donde empieza un arrastre para abrir
const SLOP = 10; // px antes de decidir si el gesto es horizontal o vertical

/** Lo que, al tocarlo dentro del panel izquierdo, lleva al texto: el panel se aparta */
const NAVIGATES = '[title^="Clic: ir a"], [title^="Ir a"]';
const STORY_SECTION = /^(Argumento|Sinopsis|Storyline|Logline|Personajes)/;
/** Zonas con su propio deslizamiento horizontal (visor de Medias) */
const OWN_SWIPE = '.group\\/visor, .gs-board, .gs-own-swipe';

const press = (selector: string) => (document.querySelector(selector) as HTMLElement | null)?.click();
const openPanel = (d: Drawer) => document.querySelector<HTMLElement>(d.open);

/** Última vez que la persona abrió cada cajón (botón, pestaña o gesto) */
const askedAt = new Map<Drawer, number>();
const wasOpen = new Map<Drawer, boolean>();

const CHEVRON = (dir: 'left' | 'right') =>
  `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${
    dir === 'right' ? 'm9 18 6-6-6-6' : 'm15 18-6-6 6-6'
  }"/></svg>`;

/** Pestañas de los bordes: fuera del árbol de React, fijas a la pantalla */
const tabs = new Map<Drawer, HTMLButtonElement>();

function tabFor(d: Drawer) {
  let tab = tabs.get(d);
  if (!tab) {
    tab = document.createElement('button');
    tab.type = 'button';
    tab.className = `gs-edge-tab gs-edge-tab-${d.side}`;
    tab.setAttribute('aria-label', d.side === 'left' ? 'Abrir el panel lateral' : 'Abrir la Carpeta madre');
    tab.innerHTML = CHEVRON(d.side === 'left' ? 'right' : 'left');
    tab.addEventListener('click', () => {
      if (Date.now() - lastDragEnd < 400) return; // el arrastre ya lo abrió
      askedAt.set(d, Date.now());
      press(d.show);
    });
    document.body.appendChild(tab);
    tabs.set(d, tab);
  }
  return tab;
}

/** Hay un botón para abrir ese panel y está activo (en Inicio no hay panel lateral) */
function canShow(d: (typeof DRAWERS)[number]): boolean {
  const button = document.querySelector<HTMLButtonElement>(d.show);
  return Boolean(button && !button.disabled);
}

function updateTabs() {
  for (const d of DRAWERS) {
    const visible =
      isPhone() && !openPanel(d) && canShow(d) && Boolean(document.querySelector('main'));
    if (!visible && !tabs.has(d)) continue; // en escritorio ni se crean
    const tab = tabFor(d);
    if (tab.hidden === !visible) continue;
    tab.hidden = !visible;
  }
}

function check() {
  if (!isPhone()) {
    updateTabs();
    return;
  }
  for (const d of DRAWERS) {
    const open = Boolean(openPanel(d));
    if (open && !wasOpen.get(d) && Date.now() - (askedAt.get(d) ?? 0) > 800) press(d.hide);
    wasOpen.set(d, Boolean(openPanel(d)));
  }
  updateTabs();
}

// ── Arrastre con el dedo ──

type Drag = {
  d: Drawer;
  mode: 'open' | 'close';
  x: number;
  y: number;
  t: number;
  engaged: boolean;
  el: HTMLElement | null;
  width: number;
  dx: number;
};

let drag: Drag | null = null;
let lastDragEnd = 0;

/** Desplazamiento del panel (px) según lo arrastrado: 0 = abierto del todo */
function offsetFor(g: Drag) {
  const w = g.width;
  const sign = g.d.side === 'left' ? -1 : 1;
  if (g.mode === 'open') {
    const pulled = Math.max(0, Math.min(w, g.d.side === 'left' ? g.dx : -g.dx));
    return sign * (w - pulled);
  }
  const pushed = Math.max(0, Math.min(w, g.d.side === 'left' ? -g.dx : g.dx));
  return sign * pushed;
}

// La posición va en una variable CSS de <html> (src/mobile.css): React no la pisa al repintar el panel
const root = () => document.documentElement;

function place(side: Drawer['side'], x: number, animate: boolean) {
  root().style.setProperty('--gs-drag-x', `${x}px`);
  root().classList.add(`gs-drag-${side}`);
  root().classList.toggle('gs-drag-settle', animate);
}

function release() {
  root().classList.remove('gs-drag-left', 'gs-drag-right', 'gs-drag-settle');
  root().style.removeProperty('--gs-drag-x');
}

/** Arrastrando una tarjeta (StructurePanel): los paneles no se mueven ni se cierran */
const cardDragging = () => document.documentElement.classList.contains('gs-card-dragging');
/** Al soltar una tarjeta llega un «clic» que no es elegir una escena */
let lastCardDragEnd = 0;
let wasCardDragging = false;
new MutationObserver(() => {
  const now = cardDragging();
  if (wasCardDragging && !now) lastCardDragEnd = Date.now();
  wasCardDragging = now;
}).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

function onTouchStart(e: TouchEvent) {
  if (!isPhone() || e.touches.length !== 1 || cardDragging()) return;
  const touch = e.touches[0];
  const target = e.target as Element;
  const W = window.innerWidth;
  drag = null;
  for (const d of DRAWERS) {
    const open = openPanel(d);
    if (open && open.contains(target)) {
      drag = { d, mode: 'close', x: touch.clientX, y: touch.clientY, t: Date.now(), engaged: false, el: open, width: open.offsetWidth, dx: 0 };
      return;
    }
  }
  for (const d of DRAWERS) {
    if (openPanel(d) || !canShow(d)) continue;
    const onTab = target.closest?.(`.gs-edge-tab-${d.side}`);
    // El visor de Medias cambia de foto deslizando: ahí el borde no abre paneles (la pestaña sí)
    const ownSwipe = target.closest?.(OWN_SWIPE);
    const atEdge = !ownSwipe && (d.side === 'left' ? touch.clientX < EDGE : touch.clientX > W - EDGE);
    if (onTab || atEdge) {
      drag = { d, mode: 'open', x: touch.clientX, y: touch.clientY, t: Date.now(), engaged: false, el: null, width: Math.min(W * 0.86, 360), dx: 0 };
      return;
    }
  }
}

function onTouchMove(e: TouchEvent) {
  const g = drag;
  if (!g) return;
  if (cardDragging()) {
    drag = null; // se cogió una tarjeta: el gesto es suyo
    return;
  }
  const touch = e.touches[0];
  const dx = touch.clientX - g.x;
  const dy = touch.clientY - g.y;
  if (!g.engaged) {
    if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return;
    // Un gesto vertical es desplazar la lista: el panel no se mueve
    if (Math.abs(dy) > Math.abs(dx)) {
      drag = null;
      return;
    }
    const towardOpen = g.d.side === 'left' ? dx > 0 : dx < 0;
    if ((g.mode === 'open') !== towardOpen) {
      drag = null;
      return;
    }
    g.engaged = true;
    if (g.mode === 'open') {
      // Primero la posición y después abrirlo: aparece ya bajo el dedo
      g.dx = dx;
      place(g.d.side, offsetFor(g), false);
      askedAt.set(g.d, Date.now());
      press(g.d.show);
    }
  }
  e.preventDefault(); // que el arrastre no desplace la página ni seleccione texto
  g.dx = dx;
  if (!g.el || !g.el.isConnected) g.el = openPanel(g.d);
  if (g.el) g.width = g.el.offsetWidth || g.width;
  place(g.d.side, offsetFor(g), false);
}

function onTouchEnd() {
  const g = drag;
  drag = null;
  if (!g || !g.engaged) return;
  lastDragEnd = Date.now();
  if (!(g.el ?? openPanel(g.d))) {
    release();
    return;
  }
  const velocity = Math.abs(g.dx) / Math.max(1, Date.now() - g.t); // px/ms
  const sign = g.d.side === 'left' ? -1 : 1;
  const travelled = g.mode === 'open' ? g.width - Math.abs(offsetFor(g)) : Math.abs(offsetFor(g));
  const decided = travelled > g.width * 0.33 || (velocity > 0.45 && travelled > 24);
  const endOpen = g.mode === 'open' ? decided : !decided;
  place(g.d.side, endOpen ? 0 : sign * g.width, true);
  window.setTimeout(() => {
    if (!endOpen) press(g.d.hide);
    window.setTimeout(release, endOpen ? 0 : 50);
  }, 250);
}

// ── «Atrás» de Android ──

/** Cierra lo que esté abierto, de más reciente a más antiguo. Devuelve si cerró algo. */
function back(): boolean {
  const escape = () => {
    const opts = { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true };
    (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', opts));
    window.dispatchEvent(new KeyboardEvent('keydown', opts));
  };
  const outside = () => {
    const main = document.querySelector('main') ?? document.body;
    main.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    main.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  };
  const menu = [...document.querySelectorAll<HTMLElement>('.gs-glass-popover, [role="menu"]')].find(
    // Los avisos (ToastHost, con aria-live) no son menús: «Atrás» no los cuenta
    (m) => m.offsetWidth > 0 && !m.closest('.gs-modal-backdrop') && !m.closest('[aria-live]')
  );
  if (menu) {
    escape();
    outside();
    return true;
  }
  if (document.querySelector('.gs-modal-backdrop, [role="alertdialog"]')) {
    escape();
    return true;
  }
  for (const d of [...DRAWERS].reverse()) {
    if (openPanel(d)) {
      press(d.hide);
      return true;
    }
  }
  return false;
}

export function installMobileDrawers() {
  (window as unknown as { gsBack?: () => boolean }).gsBack = back;

  document.addEventListener('touchstart', onTouchStart, { capture: true, passive: true });
  document.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });
  document.addEventListener('touchend', onTouchEnd, { capture: true, passive: true });
  document.addEventListener('touchcancel', onTouchEnd, { capture: true, passive: true });

  document.addEventListener(
    'click',
    (e) => {
      const target = e.target as Element;
      for (const d of DRAWERS) if (target.closest?.(d.show)) askedAt.set(d, Date.now());
      if (!isPhone() || Date.now() - lastDragEnd < 400 || cardDragging() || Date.now() - lastCardDragEnd < 500) return;

      // Elegir una escena o una ficha en el panel izquierdo: el panel se aparta del texto
      const left = openPanel(DRAWERS[0]);
      if (left?.contains(target)) {
        const button = target.closest('button');
        if (button && (button.matches(NAVIGATES) || STORY_SECTION.test(button.textContent?.trim() ?? ''))) {
          window.setTimeout(() => press(DRAWERS[0].hide), 160);
        }
        return;
      }

      // Un toque fuera de un cajón abierto, dentro del área de trabajo, lo cierra
      if (!target.closest('main') || target.closest('[role="dialog"]')) return;
      for (const d of DRAWERS) {
        const open = openPanel(d);
        if (open && !open.contains(target) && !target.closest(d.hide) && !target.closest(d.show)) press(d.hide);
      }
    },
    true
  );

  // Vigilar el DOM solo en el móvil y como mucho una vez por fotograma: al escribir
  // en el editor cambian muchos nodos y no hace falta revisar los paneles en cada uno
  let queued = false;
  const scheduleCheck = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      check();
    });
  };
  const observer = new MutationObserver(scheduleCheck);
  const watch = () => {
    observer.disconnect();
    if (isPhone())
      observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-open'] });
    check();
  };
  window.addEventListener('gs-device', watch);
  watch();
}
