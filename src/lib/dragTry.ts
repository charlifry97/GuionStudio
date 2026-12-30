// Notar que alguien intenta arrastrar algo que no se mueve, para poder decirle dónde sí se hace.
interface Press { button: number; pointerType: string; clientX: number; clientY: number }

const FAR = 8;
/** Lo mismo que hay que mantener pulsado para coger una tarjeta que sí se mueve */
const HOLD_MS = 350;

/** Con ratón, `onTry` salta al arrastrar; con el dedo, al mantener pulsado (deslizar es desplazar la lista) */
export function watchDragTry(press: Press, onTry: () => void, page: EventTarget = window): void {
  if (press.button !== 0) return;
  const touch = press.pointerType === 'touch';
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stop = () => {
    clearTimeout(timer);
    page.removeEventListener('pointermove', move);
    page.removeEventListener('pointerup', stop);
    page.removeEventListener('pointercancel', stop);
  };
  const tried = () => {
    stop();
    onTry();
  };
  const move = (e: Event) => {
    const { clientX, clientY } = e as PointerEvent;
    if (Math.hypot(clientX - press.clientX, clientY - press.clientY) > FAR) (touch ? stop : tried)();
  };
  page.addEventListener('pointermove', move);
  page.addEventListener('pointerup', stop);
  page.addEventListener('pointercancel', stop);
  if (touch) timer = setTimeout(tried, HOLD_MS);
}
