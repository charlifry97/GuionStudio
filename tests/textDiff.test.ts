import { expect, it } from 'vitest';
import { diffWords } from '../src/lib/textDiff';

const plain = (list: { text: string; changed: boolean }[]) => list.map((s) => (s.changed ? `[${s.text}]` : s.text)).join('');

it('marca solo las palabras distintas', () => {
  const [a, b] = diffWords('Ana entra despacio y\nve a Luis.', 'Ana entra corriendo y\nve a Luis.');
  expect([plain(a), plain(b)]).toEqual(['Ana entra [despacio] y\nve a Luis.', 'Ana entra [corriendo] y\nve a Luis.']);
});
it('con textos iguales, vacíos o enormes conserva cada texto entero', () => {
  expect(diffWords('igual', 'igual')).toEqual([[{ text: 'igual', changed: false }], [{ text: 'igual', changed: false }]]);
  const long = Array.from({ length: 9000 }, (_, i) => `a${i}`).join(' ');
  const other = Array.from({ length: 9000 }, (_, i) => `b${i}`).join(' ');
  for (const [x, y] of [['', 'algo'], [long, other], ['uno dos', 'dos  uno']]) {
    const [a, b] = diffWords(x, y);
    expect(a.map((s) => s.text).join('')).toBe(x);
    expect(b.map((s) => s.text).join('')).toBe(y);
  }
});
