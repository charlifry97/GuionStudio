import { expect, it } from 'vitest';
import { buildEditLayout, sheetFor } from '../src/lib/editLayout';
import { classify } from '../src/lib/parser';

const text = 'INT. CASA DE LA PLAYA - NOCHE\n\nAna mira el mar durante un buen rato y no dice absolutamente nada a nadie de los que esperan.\n\nANA\n(muy bajo, casi para ella)\nNo pienso volver a esa casa mientras siga allí todo lo que dejamos aquella noche.\n\nCORTE A:';
const rows = (cols: number) => buildEditLayout(text, classify(text), cols).display.split('\n').map((r) => r.trimEnd());

it('al 100 % es un A4 a tamaño real, con 60 letras por línea', () => {
  const s = sheetFor(1200, 100);
  expect(s.fontPx).toBe(16);
  expect(s.width).toBeCloseTo((210 / 25.4) * 96, 1);
  expect(s.minHeight).toBeCloseTo((297 / 25.4) * 96, 1);
  expect([s.left, s.text]).toEqual([15, 60]);
});

it('la letra mide lo que dice el tamaño y la hoja nunca pasa del sitio que hay', () => {
  for (const room of [280, 344, 500, 700, 793, 1000, 1800])
    for (const zoom of [70, 85, 100, 130, 200]) {
      const s = sheetFor(room, zoom);
      expect(s.fontPx).toBeCloseTo(16 * (zoom / 100));
      expect(s.width).toBeLessThanOrEqual(room);
      // Margen a los dos lados: a la izquierda cabe el número de escena
      expect(s.left).toBeGreaterThanOrEqual(5);
      expect((s.left + s.text + 1) * s.fontPx * 0.6).toBeLessThanOrEqual(s.width);
    }
});

it('el texto se recoloca al ancho que hay sin perder ni una letra', () => {
  for (const cols of [10, 22, 40, 59, 60]) {
    const layout = buildEditLayout(text, classify(text), cols);
    for (const r of rows(cols)) expect(r.length).toBeLessThanOrEqual(cols);
    expect(Array.from({ length: text.length }, (_, i) => layout.display[layout.toDisplay[i]]).join('')).toBe(text);
  }
});

it('sin decir ancho sale como la página impresa', () => {
  expect(buildEditLayout(text, classify(text)).display).toBe(buildEditLayout(text, classify(text), 60).display);
  expect(rows(60).find((r) => r.includes('No pienso'))).toMatch(/^ {10}No/);
});
