import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Type } from 'lucide-react';

export type FormatOption = { id: string; label: string; onSelect: () => void };

/**
 * En el móvil, los botones de formato (Acción, Escena, Personaje…) caben en uno solo
 * que abre un menú con todas las opciones.
 */
export function FormatMenuButton({ options, disabled }: { options: FormatOption[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({});

  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const r = button.current.getBoundingClientRect();
    const width = 200;
    setStyle({
      top: r.bottom + 6,
      left: Math.max(8, Math.min(r.left, window.innerWidth - width - 8)),
      width,
      maxHeight: window.innerHeight - r.bottom - 16,
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      const t = e.target as Node;
      if (!menu.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        // No quitar el foco al texto: el formato se aplica a la línea donde está el cursor
        onPointerDown={(e) => e.preventDefault()}
        onClick={() => setOpen((v) => !v)}
        className={`gs-press h-8 px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-35 disabled:pointer-events-none ${
          open ? 'bg-black/10 dark:bg-white/14' : 'hover:bg-black/8 dark:hover:bg-white/10'
        } text-[var(--gs-text)]`}
      >
        <Type className="w-3.5 h-3.5" /> Formato <ChevronDown className={`w-3 h-3 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            className="gs-glass-popover gs-pop fixed z-[80] rounded-xl p-1 flex flex-col overflow-y-auto text-sm text-[var(--gs-text)]"
            style={{ ...style, transformOrigin: 'top left' }}
          >
            {options.map((o) => (
              <button
                key={o.id}
                type="button"
                role="menuitem"
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => {
                  o.onSelect();
                  setOpen(false);
                }}
                className="gs-menu-item text-left rounded-lg px-3 py-2.5 hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
              >
                {o.label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </>
  );
}
