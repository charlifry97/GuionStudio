import { useEffect, useMemo, useRef, useState } from 'react';
import { CPI, LINE_PT, PAGE, SCRIPT_PT, TEXT_WIDTH, paginate } from '../lib/look';
import type { HighlightsPayload } from '../types/guion';

/** Ancho de la página carta en píxeles CSS (96 por pulgada). */
const PAGE_PX = PAGE.width * 96;

/**
 * Vista impresa: las mismas páginas que el PDF, con el formato estándar de guion
 * (look.ts): carta, Courier 12, 54 líneas por página, nombres centrados, número de
 * página arriba a la derecha y «(MÁS)» / «(CONT.)» en los diálogos partidos.
 */
export function PrintPreview({
  text,
  highlights,
  zoom,
  paper,
  colorMap,
  darkPaper,
}: {
  text: string;
  highlights: HighlightsPayload;
  zoom: number;
  paper: { bg: string; text: string; border: string };
  colorMap: Record<string, string | null>;
  darkPaper: boolean;
}) {
  const pages = useMemo(() => paginate(text, highlights), [text, highlights]);
  // Cabe en el ancho disponible (en el móvil la página se ve entera, más pequeña)
  const boxRef = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState(PAGE_PX);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setAvail(el.clientWidth));
    ro.observe(el);
    setAvail(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const scale = Math.max(0.2, Math.min(zoom / 100, avail / PAGE_PX));

  return (
    <div ref={boxRef} className="gs-sheet-swap w-full flex flex-col items-center gap-6 mb-10">
      {pages.map((page) => (
        <div
          key={page.number}
          className="gs-paper-surface relative rounded-sm font-script shrink-0"
          style={{
            zoom: scale,
            width: `${PAGE.width}in`,
            height: `${PAGE.height}in`,
            paddingTop: `${PAGE.top}in`,
            paddingLeft: `${PAGE.left}in`,
            paddingRight: `${PAGE.right}in`,
            backgroundColor: paper.bg,
            color: paper.text,
            borderColor: paper.border,
            fontSize: `${SCRIPT_PT}pt`,
            lineHeight: `${LINE_PT}pt`,
          }}
        >
          {page.number > 1 && (
            <div className="absolute" style={{ top: `${PAGE.number}in`, right: `${PAGE.right}in` }}>
              {page.number}.
            </div>
          )}
          {page.rows.map((row, r) => {
            if (row.cls === 'BLANK') return <div key={r} style={{ height: `${LINE_PT}pt` }} />;
            const { look } = row;
            return (
              <div
                key={r}
                data-scene={row.scene}
                className="whitespace-pre overflow-visible"
                style={{
                  height: `${LINE_PT}pt`,
                  marginLeft: `${look.indent}in`,
                  width: `${(TEXT_WIDTH - look.indent - look.right).toFixed(2)}in`,
                  maxWidth: `${Math.round((TEXT_WIDTH - look.indent - look.right) * CPI)}ch`,
                  textAlign: look.align,
                  fontWeight: look.bold ? 700 : 400,
                  fontStyle: look.italic ? 'italic' : 'normal',
                  color: (row.cls === 'MORE' ? colorMap.CHARACTER : colorMap[row.cls]) ?? paper.text,
                  borderBottom: look.rule ? '1px solid currentColor' : undefined,
                }}
              >
                {row.segs.map((seg, i) =>
                  seg.bg ? (
                    <span key={i} style={{ backgroundColor: `#${seg.bg}`, opacity: darkPaper ? 0.85 : 1, color: darkPaper ? '#1f1f1f' : undefined }}>
                      {seg.text}
                    </span>
                  ) : (
                    <span key={i}>{seg.text}</span>
                  )
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
