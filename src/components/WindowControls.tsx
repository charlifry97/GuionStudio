import { Minus, Square, X } from 'lucide-react';

type Bridge = { postMessage: (msg: string) => void };

const bridge = (): Bridge | undefined =>
  (window as unknown as { webkit?: { messageHandlers?: { gs?: Bridge } } }).webkit?.messageHandlers?.gs;

/** Arrastrar la ventana desde la barra y doble clic para maximizar. */
export function handleWindowDrag(e: React.MouseEvent) {
  const native = bridge();
  if (!native || e.button !== 0) return;
  if ((e.target as HTMLElement).closest('button, input, select, textarea, a, [role="dialog"], [role="menu"]')) return;
  if (e.detail === 2) return native.postMessage('maximize');
  const { clientX, clientY } = e;
  const stop = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', stop);
  };
  const move = (m: MouseEvent) => {
    if (Math.hypot(m.clientX - clientX, m.clientY - clientY) < 4) return;
    stop();
    native.postMessage('drag');
  };
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', stop);
}

export function WindowControls() {
  const native = bridge();
  if (!native) return null;
  const items = [
    ['minimize', 'Minimizar', Minus],
    ['maximize', 'Maximizar', Square],
    ['close', 'Cerrar', X],
  ] as const;
  return (
    <div className="flex items-center gap-1 shrink-0 pl-2 border-l border-[var(--gs-border)]">
      {items.map(([id, label, Icon]) => (
        <button
          key={id}
          type="button"
          title={label}
          aria-label={label}
          onClick={() => native.postMessage(id)}
          className={`gs-press w-8 h-8 rounded-full flex items-center justify-center cursor-pointer text-[var(--gs-text)] ${
            id === 'close' ? 'hover:bg-red-600 hover:text-white' : 'hover:bg-black/8 dark:hover:bg-white/10'
          }`}
        >
          <Icon className={id === 'maximize' ? 'w-3 h-3' : 'w-4 h-4'} />
        </button>
      ))}
    </div>
  );
}
