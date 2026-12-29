// En el móvil (html.gs-phone), ningún menú desplegable se sale de la pantalla:
// cada vez que aparece o cambia uno, se desplaza (con la propiedad CSS «translate»,
// sumada a la que ya tuviera) y, si no cabe, se limita su ancho y su alto con scroll.
// Los menús están pensados para escritorio; así no hay que tocar cada componente.
import { isPhone } from './device';

const SELECTOR = '.gs-glass-popover, [role="menu"]';
const MARGIN = 8;

function fit(el: HTMLElement) {
  // Las ventanas, los cuadros que suben desde abajo y los avisos (aria-live) tienen su propia colocación
  if (!el.isConnected || el.closest('.gs-modal-backdrop, .gs-sheet-up') || el.closest('[aria-live]')) return;
  // Volver al estado original antes de medir
  const original = el.dataset.gsFitTranslate ?? getComputedStyle(el).translate;
  el.dataset.gsFitTranslate = original;
  el.style.translate = original === 'none' ? '' : original;

  const W = window.innerWidth;
  const H = window.innerHeight;
  if (el.offsetWidth > W - 2 * MARGIN) {
    el.style.maxWidth = `${W - 2 * MARGIN}px`;
    el.style.width = `${W - 2 * MARGIN}px`;
  }
  const r = el.getBoundingClientRect();
  let dx = 0;
  if (r.left < MARGIN) dx = MARGIN - r.left;
  else if (r.right > W - MARGIN) dx = W - MARGIN - r.right;
  let dy = 0;
  if (r.top < MARGIN) dy = MARGIN - r.top;
  const top = r.top + dy;
  if (r.bottom + dy > H - MARGIN) {
    el.style.maxHeight = `${Math.max(120, H - MARGIN - top)}px`;
    el.style.overflowY = 'auto';
  }
  if (dx || dy) {
    const [x = '0px', y = '0px'] = original === 'none' ? [] : original.split(' ');
    el.style.translate = `calc(${x} + ${Math.round(dx)}px) calc(${y} + ${Math.round(dy)}px)`;
  }
}

const fitAll = () => {
  if (!isPhone()) return;
  document.querySelectorAll<HTMLElement>(SELECTOR).forEach(fit);
};

export function installMobilePopovers() {
  let queued = false;
  const schedule = () => {
    if (queued || !isPhone()) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      fitAll();
    });
  };
  // En escritorio no se vigila nada
  const observer = new MutationObserver(schedule);
  const watch = () => {
    observer.disconnect();
    if (isPhone()) observer.observe(document.body, { childList: true, subtree: true });
  };
  window.addEventListener('gs-device', watch);
  watch();
  // Al terminar la animación de apertura (que escala el menú) se mide de nuevo
  document.addEventListener('animationend', (e) => {
    const el = e.target as HTMLElement;
    if (isPhone() && el.matches?.(SELECTOR)) fit(el);
  });
  window.addEventListener('resize', schedule);
}
