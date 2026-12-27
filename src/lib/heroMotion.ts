import { useEffect, type RefObject } from 'react';

/**
 * Movimiento de las tarjetas «hero» (Inicio, Sesiones recuperables): al acercar
 * el ratón la tarjeta se inclina y se desplaza hacia él como atraída por un imán,
 * y sus colores también lo siguen. Escribe --hx/--hy (colores) y --mx/--my (imán)
 * en el elemento; solo se redibuja mientras el movimiento no se ha asentado.
 */
export function useHeroMotion(ref: RefObject<HTMLElement | null>, enabled = true) {
  useEffect(() => {
    const hero = ref.current;
    if (!enabled || !hero || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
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
  }, [ref, enabled]);
}
