import { describe, expect, it } from 'vitest';
import { addIdea, applyTrial, arrange, boardOf, columnsOf, createTrial, diffTrial, editLoose, moveScene, moveSequence, orderOf, readTrials, removeLoose, resolveTrial, setTrialOrder } from '../src/lib/board';
import { createDocFromProject } from '../src/lib/documents';
import { applyScriptEdit, redoScript, undoScript } from '../src/lib/scriptEdits';
import { parseImportedFile, serializeProject } from '../src/lib/storage';
import type { ProjectDocument } from '../src/types/guion';
import { random, sceneHeadings } from './helpers';

const HEADING = 'INT. POR DEFINIR - DÍA';
const TEXT = `Lema inicial.

ACTO I

SECUENCIA 1

INT. CASA - NOCHE

Ana lee.

ANA
No.

INT. BAR - NOCHE

Luis bebe.

SECUENCIA 2

EXT. PUERTO - DÍA

Barcos.

ACTO II

INT. CASA - NOCHE

Ana vuelve.`;
const open = (text = TEXT): ProjectDocument => createDocFromProject(parseImportedFile(text, 'x.txt').project);
const idAt = (d: ProjectDocument, i: number) => d.cards.placed[i].id;
const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean).sort();
const names = (d: ProjectDocument) => sceneHeadings(d.content);

describe('columnas', () => {
  it('un acto por columna, con sus secuencias dentro', () => {
    const d = open();
    const cols = columnsOf(d, orderOf(d));
    expect(cols.map((c) => [c.label, c.groups.map((g) => [g.label, g.scenes.length])])).toEqual([
      ['ACTO I', [['SECUENCIA 1', 2], ['SECUENCIA 2', 1]]],
      ['ACTO II', [['', 1]]],
    ]);
  });
  it('sin actos, una sola columna', () => {
    const d = open('INT. A - DÍA\n\nUno.\n\nINT. B - DÍA\n\nDos.');
    expect(columnsOf(d, orderOf(d))).toMatchObject([{ key: null, groups: [{ key: null, scenes: [idAt(d, 0), idAt(d, 1)] }] }]);
  });
  it('lo que va antes del primer acto tiene su columna solo si hay escenas', () => {
    const d = open('INT. A - DÍA\n\nUno.\n\nACTO I\n\nINT. B - DÍA\n\nDos.');
    expect(columnsOf(d, orderOf(d)).map((c) => c.key === null)).toEqual([true, false]);
  });
  it('un guion vacío tiene una columna vacía donde soltar', () => {
    const d = open('');
    expect(columnsOf(d, orderOf(d))).toHaveLength(1);
  });
});

describe('mover en el orden actual', () => {
  it('una escena cambia de acto con sus resaltados y su ficha', () => {
    let d = open();
    const at = d.content.indexOf('Ana lee');
    d = { ...d, highlights: { ...d.highlights, ranges: [{ category: 'Tema', start: at, end: at + 7 }] } };
    const id = idAt(d, 0);
    const order = moveScene(orderOf(d), id, idAt(d, 3));
    const r = arrange(d, order, HEADING);
    expect(names(r)).toEqual(['INT. BAR - NOCHE', 'EXT. PUERTO - DÍA', 'INT. CASA - NOCHE', 'INT. CASA - NOCHE']);
    expect(r.cards.placed[3].id).toBe(id);
    const [h] = r.highlights.ranges;
    expect(r.content.slice(h.start, h.end)).toBe('Ana lee');
    expect(lines(r.content)).toEqual(lines(TEXT));
    const back = undoScript(r);
    expect([back.content, back.highlights.ranges, back.cards.placed]).toEqual([d.content, d.highlights.ranges, d.cards.placed]);
    expect(redoScript(back).content).toBe(r.content);
  });
  it('una secuencia va a otro acto con todas sus escenas', () => {
    const d = open();
    const [act1, act2] = columnsOf(d, orderOf(d));
    const r = arrange(d, moveSequence(orderOf(d), act1.groups[0].key!, act2.key, null), HEADING);
    expect(columnsOf(r, orderOf(r)).map((c) => c.groups.map((g) => [g.label, g.scenes.length]))).toEqual([[['SECUENCIA 2', 1]], [['', 1], ['SECUENCIA 1', 2]]]);
  });
  it('una secuencia se pone delante de otra', () => {
    const d = open();
    const [act1] = columnsOf(d, orderOf(d));
    const r = arrange(d, moveSequence(orderOf(d), act1.groups[1].key!, act1.key, act1.groups[0].key), HEADING);
    expect(columnsOf(r, orderOf(r))[0].groups.map((g) => g.label)).toEqual(['SECUENCIA 2', 'SECUENCIA 1']);
  });
  it('dejarla donde estaba no cambia nada', () => {
    const d = open();
    expect(arrange(d, orderOf(d), HEADING)).toBe(d);
  });
});

describe('sin colocar', () => {
  it('una escena retirada sale con su texto y vuelve entera con sus resaltados', () => {
    let d = open();
    const at = d.content.indexOf('Luis bebe');
    d = { ...d, highlights: { ...d.highlights, ranges: [{ category: 'Tema', start: at, end: at + 4 }] } };
    const id = idAt(d, 1);
    const order = orderOf(d);
    const out = arrange(d, order.filter((k) => k !== id), HEADING);
    expect(out.content).not.toContain('Luis bebe');
    expect(out.cards.unplaced).toMatchObject([{ id, heading: 'INT. BAR - NOCHE', text: 'INT. BAR - NOCHE\n\nLuis bebe.', origin: 'removed' }]);
    expect(out.highlights.ranges).toEqual([]);
    const back = arrange(out, order, HEADING);
    expect(back.content.trimEnd()).toBe(d.content);
    expect(back.highlights.ranges).toEqual(d.highlights.ranges);
    expect(back.cards.placed[1].id).toBe(id);
    expect(back.cards.unplaced).toEqual([]);
  });
  it('una idea colocada estrena un encabezado provisional y su texto', () => {
    const d = addIdea(open(), 'x1', 'Ella miente al policía.');
    expect(d.content).toBe(TEXT);
    const order = orderOf(d);
    const r = arrange(d, [...order.slice(0, 3), 'x1', ...order.slice(3)], HEADING);
    expect(r.content).toContain(`${HEADING}\n\nElla miente al policía.\n\n`);
    expect(r.cards.placed.some((c) => c.id === 'x1')).toBe(true);
    expect(undoScript(r).cards.unplaced.map((u) => u.id)).toEqual(['x1']);
  });
  it('una idea que parece acto o escena no rompe las fichas', () => {
    const d = addIdea(open(), 'x1', 'ACTO de valor\n\nINT. OTRA - DÍA\n\nAlgo.');
    const r = arrange(d, [...orderOf(d), 'x1'], HEADING);
    const offs = r.cards.placed.map((c) => c.offset);
    expect(new Set(offs).size).toBe(offs.length);
    expect(r.cards.placed).toHaveLength(names(r).length);
    expect(r.content).toContain('ACTO de valor');
  });
  it('deshacer el guion no se lleva las ideas creadas o cambiadas después', () => {
    const edited = applyScriptEdit(open(), TEXT.replace('Barcos', 'Barcas'));
    let d = editLoose(addIdea(edited, 'x1', 'Uno'), 'x1', { text: 'Dos' });
    d = undoScript(d);
    expect(d.content).toBe(TEXT);
    expect(d.cards.unplaced.map((u) => u.text)).toEqual(['Dos']);
    expect(removeLoose(d, 'x1').cards.unplaced).toEqual([]);
    expect(redoScript(removeLoose(d, 'x1')).cards.unplaced).toEqual([]);
  });
});

describe('probar otro orden', () => {
  const trial = (d: ProjectDocument) => createTrial(d, 't1', 'Prueba');
  const change = (d: ProjectDocument, f: (o: string[]) => string[]) => setTrialOrder(d, 't1', f(readTrials(d.cards).t1.order));
  it('no toca el guion hasta aplicar, y se deshace de una vez', () => {
    let d = addIdea(trial(open()), 'x1', 'Idea');
    const [a, b] = [idAt(d, 0), idAt(d, 1)];
    d = change(d, (o) => [...moveScene(o, a, null).filter((k) => k !== b), 'x1']);
    expect(d.content).toBe(TEXT);
    expect(diffTrial(d, readTrials(d.cards).t1)).toEqual({ moved: 1, removed: 1, added: 1 });
    const r = applyTrial(d, 't1', HEADING);
    expect(names(r)).toEqual(['EXT. PUERTO - DÍA', 'INT. CASA - NOCHE', 'INT. CASA - NOCHE', HEADING]);
    expect(r.undoStack).toHaveLength(1);
    expect(undoScript(r).content).toBe(TEXT);
    expect(diffTrial(r, readTrials(r.cards).t1)).toEqual({ moved: 0, removed: 0, added: 0 });
  });
  it('las escenas nuevas salen detrás de la que las precede y las borradas desaparecen', () => {
    let d = trial(open());
    const [a, b, c, e] = d.cards.placed.map((x) => x.id);
    d = change(d, (o) => moveScene(o, a, null));
    d = applyScriptEdit(d, d.content.replace('Ana lee.\n\nANA\nNo.', 'Ana lee.\n\nANA\nNo.\n\nINT. PATIO - DÍA\n\nLlueve.'));
    const added = d.cards.placed[1].id;
    const scenes = () => resolveTrial(d, readTrials(d.cards).t1).filter((k) => d.cards.placed.some((x) => x.id === k));
    expect(scenes()).toEqual([b, c, e, a, added]);
    d = applyScriptEdit(d, d.content.replace('INT. BAR - NOCHE\n\nLuis bebe.\n\n', ''));
    expect(scenes()).toEqual([c, e, a, added]);
  });
  it('renombrar un acto no descoloca la prueba', () => {
    let d = trial(open());
    const c = idAt(d, 2);
    d = change(d, (o) => moveScene(o, c, null));
    d = applyScriptEdit(d, d.content.replace('ACTO II', 'ACTO II - La huida'));
    const cols = columnsOf(d, resolveTrial(d, readTrials(d.cards).t1));
    expect(cols.map((x) => x.groups.flatMap((g) => g.scenes).length)).toEqual([2, 2]);
  });
  it('se guardan en el archivo y lo dañado se descarta', () => {
    const d = trial(open());
    const again = createDocFromProject(JSON.parse(JSON.stringify(serializeProject(d))));
    expect(readTrials(again.cards)).toEqual(readTrials(d.cards));
    expect(readTrials({ ...d.cards, trials: { mal: { name: 3 }, otro: null, t1: readTrials(d.cards).t1 } })).toEqual(readTrials(d.cards));
    expect(readTrials({ ...d.cards, trials: 'x' })).toEqual({});
  });
});

describe('las tarjetas', () => {
  it('traen número, quién habla, páginas y resumen', () => {
    const d = open();
    const info = boardOf(d);
    expect(info.get(idAt(d, 0))).toMatchObject({ heading: 'INT. CASA - NOCHE', number: 1, summary: 'Ana lee.', characters: ['ANA'] });
    expect(info.get(idAt(d, 0))!.pages).toBeGreaterThan(0);
    const own = { ...d, cards: { ...d.cards, data: { [idAt(d, 0)]: { summary: 'Mi resumen' } } } };
    expect(boardOf(own).get(idAt(d, 0))).toMatchObject({ summary: 'Mi resumen', ownSummary: true });
  });
});

it('al azar: mover, retirar, devolver y aplicar no pierde ninguna línea, y deshacer lo deja idéntico', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const rnd = random(seed);
    const pick = <T,>(l: T[]): T => l[Math.floor(rnd() * l.length)];
    const text = Array.from({ length: 3 + Math.floor(rnd() * 8) }, (_, i) =>
      pick([`ACTO ${i}`, `SECUENCIA ${i}`, 'INT. BAR - NOCHE\n\nAlgo.', `EXT. MAR ${i} - DÍA\n\nOlas ${i}.`, `INT. CASA - DÍA\n\nANA\nHola ${i}.`])
    ).join(pick(['\n\n', '\n', '\n\n\n'])) + pick(['', '\n', '\n\n']);
    const start = open((rnd() < 0.3 ? 'Antes de nada.\n\n' : '') + text);
    let d = start;
    const all = () => lines([d.content, ...d.cards.unplaced.map((u) => u.text)].join('\n'));
    const before = all();
    for (let k = 0; k < 12; k++) {
      const order = orderOf(d);
      const ids = d.cards.placed.map((c) => c.id);
      const r = rnd();
      if (r < 0.5 && ids.length) d = arrange(d, moveScene(order, pick(ids), rnd() < 0.2 ? null : pick(order)), HEADING);
      else if (r < 0.75 && ids.length) { const id = pick(ids); d = arrange(d, order.filter((x) => x !== id), HEADING); }
      else if (d.cards.unplaced.length) { const at = Math.floor(rnd() * (order.length + 1)); d = arrange(d, [...order.slice(0, at), pick(d.cards.unplaced).id, ...order.slice(at)], HEADING); }
      expect(all()).toEqual(before);
      expect(d.cards.placed.map((c) => c.offset)).toEqual([...new Set(d.cards.placed.map((c) => c.offset))]);
      expect(d.cards.placed).toHaveLength(names(d).length);
    }
    while (d.undoStack.length) d = undoScript(d);
    expect(d.content).toBe(start.content);
    expect(d.cards.placed).toEqual(start.cards.placed);
    expect(d.cards.unplaced).toEqual([]);
  }
});
