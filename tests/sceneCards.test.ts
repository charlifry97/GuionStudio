import { describe, expect, it } from 'vitest';
import { cardAt, cardsFromText, followEdit } from '../src/lib/sceneCards';
import type { HighlightRange, SceneCards } from '../src/types/guion';
import { random, sceneOffsets, script } from './helpers';

const A = 'INT. CASA - NOCHE\n\nAna lee la carta y se sienta.\n\nANA\nNo puede ser.';
const B = 'EXT. PUERTO - DÍA\n\nLuis descarga cajas bajo la lluvia.';
const C = 'INT. BAR - NOCHE\n\nAna espera. Nadie llega.';
const TEXT = script([A, B, C]);

const ids = (c: SceneCards) => c.placed.map((p) => p.id);
const note = (c: SceneCards, i: number, notes = 'mi nota') => ({ ...c, data: { ...c.data, [c.placed[i].id]: { notes } } });
const edit = (c: SceneCards, before: string, after: string, ranges: HighlightRange[] = []) => followEdit(c, before, after, ranges);
/** Cada escena, su ficha; y todas en su sitio */
const inPlace = (c: SceneCards, text: string) => expect(c.placed.map((p) => p.offset)).toEqual(sceneOffsets(text));

describe('la ficha sigue a su escena', () => {
  it('escribir dentro de una escena no cambia ninguna ficha', () => {
    const c = cardsFromText(TEXT);
    const after = TEXT.replace('Ana lee', 'Ana abre y lee');
    const next = edit(c, TEXT, after);
    expect(ids(next)).toEqual(ids(c));
    inPlace(next, after);
  });

  it('cambiar el encabezado conserva la ficha', () => {
    const c = cardsFromText(TEXT);
    const after = TEXT.replace('EXT. PUERTO - DÍA', 'EXT. MUELLE - TARDE');
    const next = edit(c, TEXT, after);
    expect(ids(next)).toEqual(ids(c));
    inPlace(next, after);
  });

  it('corregir INT. por EXT. letra a letra conserva la ficha', () => {
    let text = TEXT;
    let c = note(cardsFromText(TEXT), 2);
    const start = ids(c);
    const at = text.indexOf('INT. BAR');
    const step = (after: string) => {
      c = edit(c, text, after);
      text = after;
      expect(c.unplaced).toEqual([]);
    };
    for (let i = 3; i > 0; i--) step(text.slice(0, at + i - 1) + text.slice(at + i));
    ['E', 'X', 'T'].forEach((ch, i) => step(text.slice(0, at + i) + ch + text.slice(at + i)));
    expect(text).toContain('EXT. BAR');
    expect(ids(c)).toEqual(start);
    inPlace(c, text);
  });

  it('borrar el encabezado entero y escribir otro conserva la ficha', () => {
    const c = note(cardsFromText(TEXT), 1);
    const empty = TEXT.replace('EXT. PUERTO - DÍA', '');
    const mid = edit(c, TEXT, empty);
    expect(mid.unplaced).toEqual([]);
    let text = empty;
    let cur = mid;
    const at = TEXT.indexOf('EXT. PUERTO');
    for (const [i, ch] of [...'INT. MUELLE'].entries()) {
      const after = text.slice(0, at + i) + ch + text.slice(at + i);
      cur = edit(cur, text, after);
      text = after;
    }
    expect(ids(cur)).toEqual(ids(c));
    inPlace(cur, text);
  });

  it('pulsar Intro antes del primer encabezado conserva las fichas', () => {
    const c = cardsFromText(TEXT);
    const next = edit(c, TEXT, `\n${TEXT}`);
    expect(ids(next)).toEqual(ids(c));
    inPlace(next, `\n${TEXT}`);
  });

  it('dividir una escena: la primera parte conserva la ficha y la segunda estrena una', () => {
    const c = cardsFromText(TEXT);
    const after = TEXT.replace('\n\nANA\n', '\n\nINT. COCINA - NOCHE\n\nANA\n');
    const next = edit(c, TEXT, after);
    expect(next.placed).toHaveLength(4);
    expect([next.placed[0].id, next.placed[2].id, next.placed[3].id]).toEqual(ids(c));
    expect(ids(c)).not.toContain(next.placed[1].id);
  });

  it('insertar una escena delante de otra no le quita la ficha', () => {
    const c = cardsFromText(TEXT);
    const after = TEXT.replace(B, `EXT. PUENTE - DÍA\n\nPasa un tren.\n\n${B}`);
    const next = edit(c, TEXT, after);
    expect([next.placed[0].id, next.placed[2].id, next.placed[3].id]).toEqual(ids(c));
  });

  it('reemplazar un nombre en todo el guion conserva todas las fichas', () => {
    const text = TEXT.replaceAll('CASA', 'CASA DE ANA').replaceAll('BAR', 'BAR DE ANA').replaceAll('PUERTO', 'PUERTO DE ANA');
    const c = cardsFromText(text);
    const next = edit(c, text, text.replaceAll(/ana/gi, 'EVA'));
    expect(ids(next)).toEqual(ids(c));
    expect(next.unplaced).toEqual([]);
  });
});

describe('escenas que desaparecen', () => {
  it('una escena con texto pasa a unplaced con su texto y sus resaltados', () => {
    const c = cardsFromText(TEXT);
    const s = TEXT.indexOf('cajas');
    const after = TEXT.replace(`${B}\n\n`, '');
    const next = edit(c, TEXT, after, [{ category: 'Acción', start: s, end: s + 5 }]);
    expect(ids(next)).toEqual([c.placed[0].id, c.placed[2].id]);
    inPlace(next, after);
    expect(next.unplaced).toHaveLength(1);
    const [gone] = next.unplaced;
    expect(gone).toMatchObject({ id: c.placed[1].id, heading: 'EXT. PUERTO - DÍA', text: B, origin: 'removed' });
    expect(gone.ranges.map((r) => gone.text.slice(r.start, r.end))).toEqual(['cajas']);
  });

  it('la que empieza igual que la siguiente también se retira entera', () => {
    const text = script([A, C, B]); // INT. … INT. …
    const c = cardsFromText(text);
    const next = edit(c, text, script([C, B]));
    expect(ids(next)).toEqual(ids(c).slice(1));
    expect(next.unplaced.map((u) => u.text)).toEqual([A]);
  });

  it('seleccionar una escena y escribir encima no pierde su texto', () => {
    const c = cardsFromText(TEXT);
    const next = edit(c, TEXT, TEXT.replace(B, 'x'));
    expect(next.unplaced.map((u) => u.text)).toEqual([B]);
  });

  it('pegar otra escena encima no hereda la ficha', () => {
    const c = note(cardsFromText(TEXT), 1);
    const next = edit(c, TEXT, TEXT.replace(B, 'INT. HOSPITAL - DÍA\n\nMarta firma los papeles del alta.'));
    expect(next.placed[1].id).not.toBe(c.placed[1].id);
    expect(next.unplaced.map((u) => u.id)).toEqual([c.placed[1].id]);
  });

  it('borrar un encabezado vacío no deja nada en unplaced', () => {
    const text = `${TEXT}\n\nINT. `;
    const typed = `${text}X`;
    const c = cardsFromText(typed);
    expect(c.placed).toHaveLength(4);
    const next = edit(c, typed, TEXT);
    expect(next.placed).toHaveLength(3);
    expect(next.unplaced).toEqual([]);
  });

  it('cortar y pegar en otro sitio recupera la ficha y sus notas', () => {
    const c = note(cardsFromText(TEXT), 0);
    const cut = script([B, C]);
    const mid = edit(c, TEXT, cut);
    const next = edit(mid, cut, script([B, C, A]));
    expect(ids(next)).toEqual([c.placed[1].id, c.placed[2].id, c.placed[0].id]);
    expect(next.unplaced).toEqual([]);
    expect(next.data[c.placed[0].id].notes).toBe('mi nota');
  });

  it.each([0, 1])('de dos escenas con el mismo encabezado retira la correcta (%i)', (gone) => {
    const twins = ['INT. BAR - NOCHE\n\nAna pide un café.', 'INT. BAR - NOCHE\n\nLuis paga la cuenta.'];
    const text = script([...twins, B]);
    const c = cardsFromText(text);
    const next = edit(c, text, script([twins[1 - gone], B]));
    expect(ids(next)).toEqual([c.placed[1 - gone].id, c.placed[2].id]);
    expect(next.unplaced.map((u) => u.text)).toEqual([twins[gone]]);
  });

  it('borrar todo el guion y pegarlo recupera todas las fichas', () => {
    const c = note(cardsFromText(TEXT), 1);
    const next = edit(edit(c, TEXT, ''), '', TEXT);
    expect(next.placed).toEqual(c.placed);
    expect(next.unplaced).toEqual([]);
  });

  it('abrir otra versión une por encabezado y guarda solo las que tienen notas', () => {
    const text = script([A, B, C, 'INT. TREN - DÍA\n\nTúnel.']);
    const c = note(note(cardsFromText(text), 0), 1);
    const other = script([C.replace('Nadie llega', 'Llega Luis'), A.replace('se sienta', 'llora')]);
    const next = followEdit(c, text, other, [], 'replace');
    expect(ids(next)).toEqual([c.placed[2].id, c.placed[0].id]);
    expect(next.unplaced.map((u) => [u.id, u.text])).toEqual([[c.placed[1].id, B]]);
  });
});

describe('al azar', () => {
  it('cada escena tiene una ficha y ninguna nota se pierde', () => {
    const chunks = [A, B, C, 'INT. BAR - NOCHE', 'INT. ', '\n', '\n\n', 'ACTO 2: LA CAÍDA\n', 'Texto suelto.', 'E', 'INT. BAR - NOCHE\n\nAna espera. Nadie llega.\n\n'];
    for (let seed = 1; seed <= 300; seed++) {
      const rnd = random(seed);
      const pick = (n: number) => Math.floor(rnd() * n);
      let text = script([A, B, C, B]);
      let c = cardsFromText(text);
      for (let i = 0; i < 40; i++) {
        if (c.placed.length && rnd() < 0.3) c = note(c, pick(c.placed.length), `n${i}`);
        const noted = Object.keys(c.data);
        const lines = [0, ...[...text.matchAll(/\n/g)].map((m) => m.index + 1), text.length];
        const at = rnd() < 0.7 ? lines[pick(lines.length)] : pick(text.length + 1);
        const to = rnd() < 0.5 ? at : rnd() < 0.5 ? Math.min(text.length, at + pick(4)) : Math.max(at, lines[pick(lines.length)]);
        const after = text.slice(0, at) + (rnd() < 0.6 ? chunks[pick(chunks.length)] : '') + text.slice(to);
        c = edit(c, text, after);
        text = after;
        const where = `semilla ${seed}, paso ${i}`;
        const scenes = sceneOffsets(text);
        for (const o of scenes) expect(c.placed.filter((p) => p.offset === o).length, where).toBe(1);
        const all = [...c.placed, ...c.unplaced].map((p) => p.id);
        expect(new Set(all).size, where).toBe(all.length);
        for (const id of noted) expect(all, where).toContain(id);
        for (const p of c.placed) expect(p.offset <= text.length && p.offset >= 0, where).toBe(true);
      }
    }
    // Recorre 300 historias al azar: con el equipo ocupado tarda más de lo normal
  }, 30000);
});

describe('rapidez', () => {
  const para = 'Ana cruza la sala despacio, mira la ventana y vuelve a sentarse sin decir una sola palabra.';
  const big = script(Array.from({ length: 150 }, (_, i) => `INT. LUGAR ${i} - DÍA\n\n${Array(7).fill(para).join('\n\n')}\n\nANA\nNo digas nada ${i}.`));
  const median = (list: number[]) => list.sort((a, b) => a - b)[Math.floor(list.length / 2)];
  const time = (at: number, ch: string) => {
    let text = big;
    let c = cardsFromText(big);
    const out: number[] = [];
    for (let i = 0; i < 200; i++) {
      const after = text.slice(0, at + i) + ch + text.slice(at + i);
      const t0 = performance.now();
      c = edit(c, text, after);
      out.push(performance.now() - t0);
      text = after;
    }
    return median(out);
  };

  it('escribir va fluido con 150 escenas', () => {
    expect(time(big.indexOf('No digas nada 75'), 'x')).toBeLessThan(2);
    expect(time(big.indexOf('LUGAR 75'), 'X')).toBeLessThan(16);
  });
});

it('cardAt encuentra la ficha de una posición', () => {
  const c = cardsFromText(TEXT);
  expect(cardAt(c, 0)).toEqual(c.placed[0]);
  expect(cardAt(c, 3)).toBeUndefined();
});
