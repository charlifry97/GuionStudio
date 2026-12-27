import { useRef } from 'react';

const STRUCTURE_KEY = 'guionstudio.structureWidth.v1';
export const STRUCTURE_DEFAULT = 272;
const STRUCTURE_MIN = 220;
const STRUCTURE_MAX = 560;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Ancho del panel izquierdo (Estructura / Desarrollo de la historia), compartido por ambas vistas. */
export function applyStructureWidth(width?: number) {
  let value = width;
  if (value === undefined) {
    const saved = Number(localStorage.getItem(STRUCTURE_KEY));
    value = Number.isFinite(saved) && saved > 0 ? saved : STRUCTURE_DEFAULT;
  }
  value = clamp(Math.round(value), STRUCTURE_MIN, STRUCTURE_MAX);
  document.documentElement.style.setProperty('--gs-structure-w', `${value}px`);
  return value;
}

export function saveStructureWidth(width: number) {
  try {
    localStorage.setItem(STRUCTURE_KEY, String(applyStructureWidth(width)));
  } catch {
    // sin almacenamiento: el ancho dura hasta cerrar
  }
}

export const structureWidthLimits = { min: STRUCTURE_MIN, max: STRUCTURE_MAX };

/**
 * Borde arrastrable de un panel lateral. `edge` es el lado del panel donde está:
 * en un panel a la izquierda, el borde derecho; en uno a la derecha, el izquierdo.
 * Doble clic: vuelve al tamaño automático o al de siempre.
 */
export function PanelResizer({
  edge,
  width,
  min,
  max,
  onResize,
  onEnd,
  onReset,
  label,
}: {
  edge: 'left' | 'right';
  width: () => number;
  min: number;
  max: number;
  onResize: (width: number) => void;
  onEnd: (width: number) => void;
  onReset: () => void;
  label: string;
}) {
  const last = useRef(0);
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      title={`${label}\nDoble clic: tamaño automático`}
      onDoubleClick={onReset}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        const startX = e.clientX;
        const start = width();
        last.current = start;
        let moved = false;
        document.documentElement.classList.add('gs-resizing');
        const move = (ev: PointerEvent) => {
          const dx = ev.clientX - startX;
          if (!moved && Math.abs(dx) < 3) return;
          moved = true;
          last.current = clamp(start + (edge === 'right' ? dx : -dx), min, max);
          onResize(last.current);
        };
        const up = () => {
          document.documentElement.classList.remove('gs-resizing');
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', up);
          window.removeEventListener('pointercancel', up);
          // Un clic sin mover no fija el tamaño
          if (moved) onEnd(last.current);
        };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      }}
      className={`group absolute top-0 bottom-0 z-20 w-2 cursor-col-resize touch-none ${edge === 'right' ? '-right-1' : '-left-1'}`}
    >
      <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-[rgb(1,92,171)] opacity-0 transition-opacity duration-150 group-hover:opacity-60 group-active:opacity-100" />
    </div>
  );
}

/** Borde del panel izquierdo; el ancho lo comparten Estructura y Desarrollo de la historia. */
export function StructureResizer() {
  return (
    <PanelResizer
      edge="right"
      label="Cambiar el ancho del panel"
      width={() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--gs-structure-w')) || STRUCTURE_DEFAULT}
      {...structureWidthLimits}
      onResize={(w) => applyStructureWidth(w)}
      onEnd={saveStructureWidth}
      onReset={() => saveStructureWidth(STRUCTURE_DEFAULT)}
    />
  );
}
