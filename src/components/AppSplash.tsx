import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const PAPER = { back: '#d9d3c3', side: '#e7e2d4', bottom: '#dfd9c9', flap: '#f1eee5' };
const EASE = 'cubic-bezier(0.45, 0, 0.2, 1)';

type Mode = 'idle' | 'outro';

/** Mensajes al lanzador: GNOME (webkit) o Mac/Windows (pywebview, solo «quit») */
export const post = (msg: string) => {
  const w = window as unknown as {
    webkit?: { messageHandlers?: { gs?: { postMessage: (m: string) => void } } };
    pywebview?: { api?: { quit?: () => unknown } };
  };
  if (w.webkit?.messageHandlers?.gs) w.webkit.messageHandlers.gs.postMessage(msg);
  else if (msg === 'quit') void w.pywebview?.api?.quit?.();
};

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Sobre a pantalla completa al cerrar el programa. */
export function AppSplash() {
  const [mode, setMode] = useState<Mode>('idle');
  const inside = useRef<HTMLDivElement>(null);
  const pocket = useRef<HTMLDivElement>(null);
  const flap = useRef<HTMLDivElement>(null);

  // Python llama a esta función cuando se pide cerrar la ventana
  useEffect(() => {
    const w = window as unknown as { gsGoodbye?: () => void };
    w.gsGoodbye = () => (still() ? post('quit') : setMode('outro'));
    return () => {
      delete w.gsGoodbye;
    };
  }, []);

  useLayoutEffect(() => {
    if (mode === 'idle') return;
    const anims: Animation[] = [];
    const run = (el: Element | null, frames: Keyframe[], duration: number, delay = 0, easing = EASE) => {
      // Cada animación mantiene su estado final; antes de empezar no altera nada
      anims.push(el!.animate(frames, { duration, delay, easing, fill: 'forwards' }));
      return anims[anims.length - 1];
    };

    // A la inversa: sube el sobre, se cierra la tapa y se cierra el programa
    run(pocket.current, [{ transform: 'translateY(102%)' }, { transform: 'none' }], 800);
    flap.current!.style.opacity = '0';
    run(
      flap.current,
      [
        { transform: 'rotateX(160deg)', opacity: 0 },
        { opacity: 1, offset: 0.4 },
        { transform: 'rotateX(0deg)', opacity: 1 },
      ],
      700,
      700
    );
    inside.current!.style.opacity = '0';
    run(inside.current, [{ opacity: 0 }, { opacity: 1 }], 200, 1200).onfinish = () => post('quit');
    return () => {
      anims.forEach((a) => a.cancel());
    };
  }, [mode]);

  if (mode === 'idle') return null;
  const layer = (color: string, clip: string) => (
    <div className="absolute inset-0" style={{ backgroundColor: color, clipPath: clip }} />
  );

  return createPortal(
    <div className="fixed inset-0 z-[200] overflow-hidden select-none" aria-hidden="true">
      <div className="absolute inset-0" style={{ perspective: '1600px' }}>
        <div ref={inside} className="absolute inset-0" style={{ backgroundColor: PAPER.back }} />
        <div
          ref={pocket}
          className="absolute inset-0"
          style={{ transform: 'translateY(102%)' }}
        >
          {layer(PAPER.side, 'polygon(0 0, 52% 54%, 0 100%)')}
          {layer(PAPER.side, 'polygon(100% 0, 48% 54%, 100% 100%)')}
          {layer(PAPER.bottom, 'polygon(0 100%, 50% 48%, 100% 100%)')}
        </div>
        <div ref={flap} className="absolute left-0 right-0 top-0 h-[56%] origin-top">
          <div className="w-full h-full" style={{ filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.18))' }}>
            {layer(PAPER.flap, 'polygon(0 0, 100% 0, 50% 100%)')}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
