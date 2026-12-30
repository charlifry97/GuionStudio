// Una fila con «truncate» dentro de una columna que se desplaza se encoge cuando hay muchas y su texto sale cortado: lleva «shrink-0».
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('las locaciones no se encogen cuando hay muchas', () => {
  const code = readFileSync('src/components/StructurePanel.tsx', 'utf8');
  const row = code.slice(code.indexOf('locations.map(')).match(/className="([^"]+)"/)![1];
  expect(row).toMatch(/\btruncate\b/);
  expect(row).toMatch(/\bshrink-0\b/);
});
