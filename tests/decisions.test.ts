import { describe, expect, it } from 'vitest';
import { adopt, current, decide, decideAll, readPending } from '../src/lib/decisions';
import { createDocFromProject } from '../src/lib/documents';
import { mergeProjects } from '../src/lib/merge';
import { applyScriptEdit, redoScript, reorderScene, undoScript } from '../src/lib/scriptEdits';
import { parseImportedFile, serializeProject } from '../src/lib/storage';
import type { GuionProjectFile, ProjectDocument } from '../src/types/guion';
import { sceneHeadings, script } from './helpers';

const A = 'INT. BAR - NOCHE\n\nAna espera.';
const B = 'EXT. PUERTO - DÍA\n\nLuis trabaja.';
const C = 'INT. TREN - DÍA\n\nPasa un túnel.';
const base = (): ProjectDocument =>
  createDocFromProject({ ...parseImportedFile(`${script([A, B, C])}\n`, 'x.txt').project, title: 'La casa' });
const merged = (f: (d: ProjectDocument) => ProjectDocument, g: (d: ProjectDocument) => ProjectDocument) => {
  const d = base();
  const [o, a, b] = [d, f(d), g(d)].map(serializeProject);
  return createDocFromProject(mergeProjects(o, a, b, { a: { from: 'PC', at: 1 }, b: { from: 'Móvil', at: 2 } }).project);
};
const swap = (from: string, to: string) => (d: ProjectDocument) => applyScriptEdit(d, d.content.replace(from, to));
const mark = (word: string) => (d: ProjectDocument) => {
  const start = d.content.indexOf(word);
  return { ...d, highlights: { ...d.highlights, ranges: [{ category: 'Acción', start, end: start + word.length }] } };
};
const same = () => merged(swap('espera', 'entra'), (d) => mark('baila')(swap('Ana espera', 'Nadie: solo Eva baila sin parar')(d)));
const marked = (d: ProjectDocument) => d.highlights.ranges.map((r) => d.content.slice(r.start, r.end));

describe('una escena', () => {
  it('quedarse con la que está puesta', () => {
    const d = same();
    const r = decide(d, d.pending[0].id, 'a');
    expect(r.content).toBe(d.content);
    expect(r.pending).toEqual([]);
    expect(serializeProject(r)).not.toHaveProperty('pending');
  });

  it('quedarse con la otra: misma ficha, sus resaltados y el resto igual', () => {
    const d = same();
    const r = decide(d, d.pending[0].id, 'b');
    expect(r.content).toBe(d.content.replace('Ana entra', 'Nadie: solo Eva baila sin parar'));
    expect(r.cards.placed.map((c) => c.id)).toEqual(d.cards.placed.map((c) => c.id));
    expect(r.cards.unplaced).toEqual([]);
    expect(marked(r)).toEqual(['baila']);
    expect(r.modified).toBe(true);
  });

  it('quedarse con las dos: la segunda va a «Sin colocar», con su origen', () => {
    const d = same();
    const r = decide(d, d.pending[0].id, 'both');
    expect(r.content).toBe(d.content);
    expect(r.cards.unplaced).toMatchObject([{ heading: 'INT. BAR - NOCHE', from: 'Móvil', origin: 'removed' }]);
    expect(createDocFromProject(serializeProject(r)).cards.unplaced[0].from).toBe('Móvil');
  });

  it('deshacer devuelve el texto y la pregunta', () => {
    const d = same();
    const back = undoScript(decide(d, d.pending[0].id, 'b'));
    expect([back.content, back.pending, back.cards.placed]).toEqual([d.content, d.pending, d.cards.placed]);
    expect(redoScript(back).pending).toEqual([]);
  });

  it('aceptar que se borre: su texto queda en «Sin colocar»', () => {
    const d = merged(swap(`${B}\n\n`, ''), swap('trabaja', 'descansa'));
    const r = decide(d, d.pending[0].id, 'b');
    expect(sceneHeadings(r.content)).toHaveLength(2);
    expect(r.cards.unplaced[0].text).toContain('Luis descansa.');
    expect(decide(d, d.pending[0].id, 'a').content).toContain('Luis descansa.');
  });

  it('si la escena ya no está, la otra versión no se pierde', () => {
    const d = same();
    const gone = applyScriptEdit(d, d.content.slice(d.cards.placed[1].offset));
    const r = decide(gone, d.pending[0].id, 'b');
    expect(r.cards.unplaced.some((u) => u.text.includes('Eva baila'))).toBe(true);
  });
});

it('el orden: mueve las escenas con sus fichas, aunque haya una nueva', () => {
  const d = merged((x) => reorderScene(x, 0, 1), (x) => reorderScene(x, 0, 2));
  expect(d.pending[0].kind).toBe('order');
  const more = applyScriptEdit(d, `${d.content}\nEXT. MAR - DÍA\n\nOlas.`);
  const r = decide(more, d.pending[0].id, 'b');
  expect(sceneHeadings(r.content)).toEqual(['EXT. PUERTO - DÍA', 'INT. TREN - DÍA', 'EXT. MAR - DÍA', 'INT. BAR - NOCHE']);
  expect(new Set(r.cards.placed.map((c) => c.id))).toEqual(new Set(more.cards.placed.map((c) => c.id)));
  expect(undoScript(r).content).toBe(more.content);
});

it('historia, notas y datos', () => {
  const story = (t: string) => (d: ProjectDocument) => ({
    ...d,
    storySections: { ...d.storySections, Argumento: t },
    metadata: { ...d.metadata, guionista: t },
    cards: { ...d.cards, data: { [d.cards.placed[0].id]: { notes: t } } },
  });
  const d = merged(story('uno'), story('dos'));
  expect(d.pending).toHaveLength(3);
  const r = d.pending.reduce((x, p) => decide(x, p.id, 'b'), d);
  expect([r.storySections.Argumento, r.metadata.guionista, r.cards.data[r.cards.placed[0].id].notes]).toEqual(['dos', 'dos', 'dos']);
  const both = d.pending.reduce((x, p) => decide(x, p.id, 'both'), d);
  expect(both.storySections.Argumento).toMatch(/uno[\s\S]*Móvil[\s\S]*dos/);
  expect(both.cards.data[r.cards.placed[0].id].notes).toMatch(/uno[\s\S]*dos/);
});

it('siempre el mismo equipo, para todo lo que falta', () => {
  const both = (a: string, b: string) => (d: ProjectDocument) => swap('túnel', b)(swap('espera', a)(d));
  const d = merged(both('uno', 'dos'), both('tres', 'cuatro'));
  expect(d.pending).toHaveLength(2);
  const r = decideAll(d, 'Móvil');
  expect(r.pending).toEqual([]);
  expect(r.content).toContain('tres');
  expect(r.content).toContain('cuatro');
  expect(decideAll(d, 'PC').content).toBe(d.content);
});

it('adoptar un proyecto entero se deshace de una vez', () => {
  const d = base();
  const other = serializeProject(swap('espera', 'duerme')({ ...d, storySections: { ...d.storySections, Sinopsis: 'S' } }));
  const r = adopt(d, other);
  expect(serializeProject(r)).toEqual(other);
  expect([r.id, r.autosaveId]).toEqual([d.id, d.autosaveId]);
  expect(undoScript(r).content).toBe(d.content);
  expect(serializeProject(adopt(r, serializeProject(d)))).toEqual(serializeProject(d));
});

it('las decisiones dañadas de un archivo se descartan', () => {
  const good = same().pending[0];
  expect(readPending([good, null, 3, { id: 'x' }, { ...good, id: 'y', a: { text: 4 } }, { ...good, id: 'z', kind: 'otra' }])).toEqual([good]);
  expect(readPending('x')).toEqual([]);
  const d = createDocFromProject({ ...serializeProject(same()), pending: 'roto' } as unknown as GuionProjectFile);
  expect(d.pending).toEqual([]);
});

describe('decidir después de seguir escribiendo', () => {
  const story = (t: string) => (d: ProjectDocument) => ({ ...d, storySections: { ...d.storySections, Argumento: t } });
  it('la historia conserva lo añadido después', () => {
    const o = serializeProject(story('Uno.\n\nDos.')(base()));
    const from = (t: string) => ({ ...o, story_sections: { ...o.story_sections, Argumento: t } });
    let d = createDocFromProject(mergeProjects(o, from('Uno A.\n\nDos.'), from('Uno B.\n\nDos.'), { a: { from: 'PC', at: 1 }, b: { from: 'Móvil', at: 2 } }).project);
    d = story(`${d.storySections.Argumento}\n\nNuevo.`)(d);
    expect(current(d, d.pending[0]).a.text).toContain('Nuevo.');
    expect(decide(d, d.pending[0].id, 'b').storySections.Argumento).toBe('Uno B.\n\nDos.\n\nNuevo.');
  });
  it('la escena cambiada después se guarda en «Sin colocar», y Ctrl+Z del guion no se la lleva', () => {
    let d = same();
    d = applyScriptEdit(d, d.content.replace('Ana entra.', 'Ana entra.\n\nFrase nueva.'));
    expect(current(d, d.pending[0]).a.text).toContain('Frase nueva');
    const r = decide(d, d.pending[0].id, 'b');
    expect(r.content).not.toContain('Frase nueva');
    expect(r.cards.unplaced).toMatchObject([{ text: expect.stringContaining('Frase nueva'), from: 'PC' }]);
    const back = undoScript(r);
    expect([back.content, back.pending.length]).toEqual([d.content, 1]);
  });
  it('lo guardado con «las dos» no se va al deshacer un cambio anterior del guion', () => {
    let d = same();
    d = applyScriptEdit(d, d.content.replace('un túnel', 'un puente'));
    d = decide(d, d.pending[0].id, 'both');
    expect(undoScript(d).cards.unplaced).toHaveLength(1);
  });
});
