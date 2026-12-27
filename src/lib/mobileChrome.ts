// Móvil: al bajar por el guion (o por la historia, la lista de medias…) la barra
// superior, las pestañas y la barra de herramientas de arriba se recogen para dejar
// la pantalla a la hoja; al subir un poco, o al llegar arriba, vuelven.
// Solo pone o quita la clase gs-chrome-hidden en <html>; las reglas están en mobile.css.
import { isPhone } from './device';

const HIDE_AFTER = 28; // px bajando seguidos para recoger
const SHOW_AFTER = 14; // px subiendo seguidos para mostrar
const TOP = 12; // cerca del principio siempre se ven

export function installMobileChrome() {
  const root = document.documentElement;
  const last = new WeakMap<Element, number>();
  let travel = 0;
  // Mientras las barras se recogen o vuelven, el panel cambia de alto y el navegador
  // puede mover su desplazamiento (al final del guion): eso no cuenta como gesto
  let quietUntil = 0;

  const setHidden = (hidden: boolean) => {
    if (root.classList.contains('gs-chrome-hidden') !== hidden) {
      root.classList.toggle('gs-chrome-hidden', hidden);
      quietUntil = performance.now() + 320;
    }
    travel = 0;
  };

  const onScroll = (e: Event) => {
    if (!isPhone()) return;
    const el = e.target;
    if (!(el instanceof HTMLElement) || !el.closest('main')) return;
    // Los cajones laterales, los menús y los diálogos se desplazan sin tocar las barras
    if (el.closest('.gs-sidebar-shell, aside, .gs-glass-popover, [role="dialog"], .gs-glass-toolbar')) return;
    const y = el.scrollTop;
    // La primera vez que se desplaza un panel, desde su principio
    const prev = last.get(el) ?? 0;
    last.set(el, y);
    if (performance.now() < quietUntil) return;
    // Con un menú o panel abierto (el corrector salta a cada error), las barras se
    // quedan como están: el panel cuelga de un botón de la barra
    if (document.querySelector('.gs-glass-popover, [role="menu"]')) return;
    if (y <= TOP) return setHidden(false);
    const d = y - prev;
    if (d === 0) return;
    // Cambio de sentido: se empieza a contar de nuevo
    if ((d > 0) !== (travel > 0)) travel = 0;
    travel += d;
    if (travel > HIDE_AFTER) setHidden(true);
    else if (travel < -SHOW_AFTER) setHidden(false);
  };

  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
  // Al abrir o cerrar el teclado (botón de teclado del editor) el panel cambia de alto
  // y el editor recoloca el cursor: ese desplazamiento tampoco es un gesto
  window.addEventListener('gs-chrome-quiet', () => {
    quietUntil = performance.now() + 700;
    travel = 0;
  });
  // Al cambiar de pestaña o de vista, o al usar el panel lateral, un menú o un
  // diálogo (desde ahí se puede abrir otro documento que quizá no se desplace y
  // dejaría las barras sin forma de volver), se vuelven a ver
  document.addEventListener(
    'click',
    (e) => {
      const t = e.target;
      if (!(t instanceof Element) || !root.classList.contains('gs-chrome-hidden')) return;
      if (
        !t.closest('main') ||
        t.closest('[role="tab"], header, aside, .gs-sidebar-shell, [role="dialog"], .gs-glass-popover')
      )
        setHidden(false);
    },
    true
  );
}
