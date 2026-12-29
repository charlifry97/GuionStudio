import { describe, expect, it } from 'vitest';
import { createDocFromProject } from '../src/lib/documents';
import { MAX_UNDO, applyScriptEdit, invertPieces, mapByPieces, redoScript, reorderScene, undoScript } from '../src/lib/scriptEdits';
import { parseImportedFile } from '../src/lib/storage';
import type { ProjectDocument } from '../src/types/guion';
import { random, sceneOffsets, script } from './helpers';

const A = 'INT. BAR - NOCHE\n\nAna espera.';
const B = 'EXT. PUERTO - DÍA\n\nLuis trabaja.';
const doc = (content: string, ranges: { category: string; start: number; end: number }[] = []) => {
  const { project } = parseImportedFile(content, 'x.txt');
  return createDocFromProject({ ...project, highlights: { ...project.highlights, ranges } });
};
const withNote = (d: ProjectDocument, id: string, notes: string) => ({ ...d, cards: { ...d.cards, data: { ...d.cards.data, [id]: { notes } } } });
const state = (d: ProjectDocument) => ({ content: d.content, ranges: d.highlights.ranges, placed: d.cards.placed, unplaced: d.cards.unplaced });
const marked = (d: ProjectDocument) => d.highlights.ranges.map((r) => d.content.slice(r.start, r.end));
const mark = (d: ProjectDocument, word: string): ProjectDocument => {
  const start = d.content.indexOf(word);
  return { ...d, highlights: { ...d.highlights, ranges: [...d.highlights.ranges, { category: 'Acción', start, end: start + word.length }] } };
};
const lines = (t: string) => t.split('\n').filter((l) => l.trim()).sort();

describe('mover escenas', () => {
  const text = `${script([A, B, A, 'INT. TREN - DÍA\n\nTúnel.'])}\n`;

  it('mover y deshacer deja guion, resaltados y fichas idénticos', () => {
    const d = mark(mark(doc(text), 'Luis'), 'Túnel');
    const moved = reorderScene(d, 1, 2);
    expect(moved.content).not.toBe(text);
    expect(marked(moved).sort()).toEqual(['Luis', 'Túnel']);
    expect(state(undoScript(moved))).toEqual(state(d));
    expect(state(redoScript(undoScript(moved)))).toEqual(state(moved));
  });

  it('un movimiento de varios puestos es un solo paso de deshacer', () => {
    expect(reorderScene(doc(text), 0, 3).undoStack).toHaveLength(1);
  });

  it('mover una de dos escenas idénticas lleva su ficha', () => {
    const d = doc(`${script([A, A, B])}\n`);
    const [first, second, third] = d.cards.placed.map((c) => c.id);
    expect(reorderScene(d, 0, 1).cards.placed.map((c) => c.id)).toEqual([second, first, third]);
    expect(reorderScene(d, 0, 2).cards.placed.map((c) => c.id)).toEqual([second, third, first]);
  });

  it('la última escena sin salto final no se pega a la siguiente', () => {
    const d = doc(script([A, B]));
    const moved = reorderScene(d, 1, -1);
    expect(sceneOffsets(moved.content)).toHaveLength(2);
    expect(moved.cards.placed.map((c) => c.offset)).toEqual(sceneOffsets(moved.content));
    expect(lines(moved.content)).toEqual(lines(d.content));
    expect(undoScript(moved).content).toBe(d.content);
  });

  it('resaltar después de mover y deshacer conserva el resaltado', () => {
    const moved = mark(reorderScene(doc(text), 1, 1), 'trabaja');
    expect(marked(undoScript(moved))).toEqual(['trabaja']);
  });
});

describe('deshacer y rehacer', () => {
  const text = script([A, B]);

  it('borrar una escena y deshacer la devuelve con sus notas', () => {
    const d = doc(text);
    const id = d.cards.placed[1].id;
    const cut = applyScriptEdit(withNote(d, id, 'clave'), A);
    expect(cut.cards.unplaced).toHaveLength(1);
    const back = undoScript(cut);
    expect(back.content).toBe(text);
    expect(back.cards.placed).toEqual(d.cards.placed);
    expect(back.cards.unplaced).toEqual([]);
    expect(back.cards.data[id].notes).toBe('clave');
  });

  it('una nota escrita después de un cambio sobrevive a deshacer', () => {
    const d = doc(text);
    const id = d.cards.placed[0].id;
    const later = withNote(applyScriptEdit(d, `${text} Más.`), id, 'nueva');
    expect(undoScript(later).cards.data[id].notes).toBe('nueva');
  });

  it('rehacer repite exactamente el cambio', () => {
    const edited = applyScriptEdit(doc(text), text.replace('espera', 'espera sola'));
    expect(state(redoScript(undoScript(edited)))).toEqual(state(edited));
  });

  it('pushUndo: false no añade un paso ni borra rehacer', () => {
    const undone = undoScript(applyScriptEdit(doc(text), `${text}!`));
    const quiet = applyScriptEdit(undone, `${text}?`, { pushUndo: false });
    expect(quiet.undoStack).toHaveLength(0);
    expect(quiet.redoStack).toHaveLength(1);
    expect(quiet.modified).toBe(true);
  });

  it('sin cambios devuelve el mismo documento', () => {
    const d = doc(text);
    expect(applyScriptEdit(d, text)).toBe(d);
    expect(undoScript(d)).toBe(d);
    expect(redoScript(d)).toBe(d);
    expect(reorderScene(d, 0, -1)).toBe(d);
  });

  it('guarda como mucho MAX_UNDO pasos', () => {
    let d = doc('');
    for (let i = 0; i < MAX_UNDO + 20; i++) d = applyScriptEdit(d, `${d.content}a`);
    expect(d.undoStack).toHaveLength(MAX_UNDO);
  });
});

describe('los resaltados vuelven con el texto', () => {
  const text = script([A, B]);
  const both = () => mark(mark(doc(text), 'espera'), 'Luis trabaja');
  it.each([
    ['borrar una escena', A],
    ['borrar una palabra', text.replace('espera', '')],
    ['borrarlo todo', ''],
    ['reemplazar en varios sitios', text.replaceAll('a', 'o')],
  ])('%s y deshacer', (_name, after) => {
    const d = both();
    const edited = applyScriptEdit(d, after);
    expect(undoScript(edited).highlights.ranges).toEqual(d.highlights.ranges);
    expect(redoScript(undoScript(edited)).highlights.ranges).toEqual(edited.highlights.ranges);
  });

  it('conserva lo resaltado después de borrar', () => {
    const later = mark(applyScriptEdit(mark(doc(text), 'Luis'), A), 'espera');
    expect(marked(undoScript(later)).sort()).toEqual(['Luis', 'espera']);
  });

  it('cortar y pegar una escena conserva sus resaltados', () => {
    const cut = applyScriptEdit(both(), `${B}`);
    expect(marked(applyScriptEdit(cut, script([B, A]))).sort()).toEqual(['Luis trabaja', 'espera']);
  });
});

it('invertPieces deshace mapByPieces', () => {
  const pieces = [{ start: 5, end: 9 }, { start: 0, end: 5 }, { start: 9, end: 12 }];
  const ranges = [{ category: 'x', start: 3, end: 7 }];
  expect(mapByPieces(ranges, pieces)).toEqual([{ category: 'x', start: 0, end: 2 }, { category: 'x', start: 7, end: 9 }]);
  expect(mapByPieces(mapByPieces(ranges, pieces), invertPieces(pieces))).toEqual(ranges);
});

it('al azar: deshacer todo vuelve al principio y mover no pierde líneas', () => {
  for (let seed = 1; seed <= 200; seed++) {
    const rnd = random(seed);
    const pick = (n: number) => Math.floor(rnd() * n);
    const start = doc(script(['ACTO 1: UNO', A, B, A, 'ACTO 2: DOS', B, 'INT. TREN - DÍA\n\nTúnel.']));
    let d = start;
    for (let i = 0; i < 30; i++) {
      const at = pick(d.content.length + 1);
      if (rnd() < 0.4) {
        const moved = reorderScene(d, pick(8), pick(5) - 2);
        expect(lines(moved.content), `semilla ${seed}`).toEqual(lines(d.content));
        expect(moved.cards.placed.length).toBe(d.cards.placed.length);
        d = moved;
      } else if (rnd() < 0.5) d = applyScriptEdit(d, d.content.slice(0, at) + 'nuevo ' + d.content.slice(at));
      else d = applyScriptEdit(d, d.content.slice(0, at) + d.content.slice(at + pick(60)));
      const offsets = d.cards.placed.map((c) => c.offset);
      for (const o of sceneOffsets(d.content)) expect(offsets, `semilla ${seed}`).toContain(o);
    }
    while (d.undoStack.length) d = undoScript(d);
    expect({ content: d.content, placed: d.cards.placed, unplaced: d.cards.unplaced }).toEqual({ content: start.content, placed: start.cards.placed, unplaced: [] });
  }
});
