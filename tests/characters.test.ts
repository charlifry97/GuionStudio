import { describe, expect, it } from 'vitest';
import {
  applyRename, charactersOf, createCharacter, editCharacter, joinCharacters, nameHits, personAt, readCharacters, removeCharacter, restorePeople, sceneAt, separateAlias, setPresent,
} from '../src/lib/characters';
import { addToRole, createModel, readModels } from '../src/lib/actants';
import { createDocFromProject } from '../src/lib/documents';
import { decide } from '../src/lib/decisions';
import { mergeProjects } from '../src/lib/merge';
import { undoScript, redoScript } from '../src/lib/scriptEdits';
import { parseImportedFile, serializeProject } from '../src/lib/storage';
import type { ProjectDocument } from '../src/types/guion';

const TEXT = `INT. BAR - NOCHE

Ana espera. Luisana pasa. ANA suspira.

ANA
Soy Ana.

LUIS (OFF)
Hola.

EXT. PUERTO - DÍA

Nadie.

INT. TREN - DÍA

ANA MARÍA
¿Luis?

ANA (CONT.)
Nada.
`;
const doc = (text = TEXT): ProjectDocument => createDocFromProject({ ...parseImportedFile(text, 'x.txt').project, title: 'La casa' });
const reopen = (d: ProjectDocument) => createDocFromProject(parseImportedFile(JSON.stringify(serializeProject(d)), 'x.guion').project);
const who = (d: ProjectDocument, name: string) => charactersOf(d).find((c) => c.name === name)!;
const scenes = (d: ProjectDocument) => d.cards.placed.map((c) => c.id);

describe('la lista', () => {
  it('sale del guion: escenas donde habla y diálogos', () => {
    const d = doc();
    expect(charactersOf(d).map((c) => [c.name, c.speaks.length, c.lines, c.stored])).toEqual([
      ['ANA', 2, 2, false], ['LUIS', 1, 1, false], ['ANA MARÍA', 1, 1, false],
    ]);
    expect(who(d, 'ANA').speaks).toEqual([scenes(d)[0], scenes(d)[2]]);
  });
  it('nombres con otras letras y números', () => {
    expect(charactersOf(doc('INT. A - DÍA\n\nJOÃO\nOi.\n\nÂNGELA\nOi.\n\nPOLICÍA 1\nAlto.\n\nPOLICÍA 2\nQuieto.\n')).map((c) => c.name)).toEqual(['JOÃO', 'ÂNGELA', 'POLICÍA 1', 'POLICÍA 2']);
  });
  it('lo escrito en su ficha se guarda en el proyecto y vuelve', () => {
    const d = reopen(editCharacter(doc(), who(doc(), 'ANA').id, { wants: 'La casa' }));
    expect(who(d, 'ANA')).toMatchObject({ stored: true, data: { wants: 'La casa' }, lines: 2 });
    expect(charactersOf(d)).toHaveLength(3);
  });
  it('uno que aún no habla', () => {
    const [d, id] = createCharacter(doc(), ' eva ');
    expect(who(d, 'EVA')).toMatchObject({ id, lines: 0, stored: true });
    // Si ya está, es el mismo
    expect(createCharacter(d, 'Eva')[1]).toBe(id);
    expect(createCharacter(d, 'ana')[1]).toBe(who(d, 'ANA').id);
    expect(charactersOf(removeCharacter(d, id)).some((c) => c.id === id)).toBe(false);
  });
  it('está sin hablar', () => {
    const d = doc();
    const { id } = who(d, 'LUIS');
    const on = setPresent(d, scenes(d)[1], id, true);
    expect(who(on, 'LUIS').present).toEqual([scenes(d)[1]]);
    expect(who(reopen(on), 'LUIS').present).toEqual([scenes(d)[1]]);
    const off = setPresent(on, scenes(d)[1], id, false);
    expect(who(off, 'LUIS').present).toEqual([]);
    expect(off.cards.data[scenes(d)[1]] ?? {}).toEqual({});
  });
  it('fichas dañadas no rompen nada', () => {
    const d = { ...doc(), extra: { characters: { a: null, b: { name: 3 }, c: { name: 'EVA', aliases: 'x' }, d: 'no' } } };
    expect(Object.keys(readCharacters(d))).toEqual(['c']);
    expect(who(d, 'EVA').aliases).toEqual([]);
  });
});

describe('unir', () => {
  it('ANA y ANA MARÍA en una ficha, sin perder nada; y separarlas', () => {
    let d = editCharacter(doc(), who(doc(), 'ANA').id, { wants: 'La casa', notes: 'uno' });
    d = editCharacter(d, who(d, 'ANA MARÍA').id, { wants: 'Irse', needs: 'Perdonar', notes: 'dos' });
    d = setPresent(d, scenes(d)[1], who(d, 'ANA MARÍA').id, true);
    let model = '';
    [d, model] = createModel(d, 'Ana', who(d, 'ANA MARÍA').id);
    d = addToRole(d, model, 'helper', { character: who(d, 'ANA').id });
    const ana = who(d, 'ANA').id;
    d = joinCharacters(d, who(d, 'ANA MARÍA').id, ana);
    const c = who(d, 'ANA');
    expect(charactersOf(d)).toHaveLength(2);
    expect(c).toMatchObject({ aliases: ['ANA MARÍA'], lines: 3, present: [scenes(d)[1]], data: { wants: 'La casa', needs: 'Perdonar' } });
    expect(c.data.notes).toMatch(/uno[\s\S]*dos[\s\S]*Irse/);
    expect(readModels(d)[model].roles.subject).toEqual([`c:${ana}`]);
    d = separateAlias(d, ana, 'ANA MARÍA');
    expect(charactersOf(d).map((x) => x.name).sort()).toEqual(['ANA', 'ANA MARÍA', 'LUIS']);
  });
});

describe('cambiar el nombre', () => {
  it('sus diálogos siempre; en el resto, solo lo confirmado', () => {
    const d = editCharacter(doc(), who(doc(), 'ANA').id, { wants: 'x' });
    const { id } = who(d, 'ANA');
    const hits = nameHits(d, id);
    // Ni «Luisana» ni el nombre de «ANA MARÍA», que es otro personaje
    expect(hits.map((h) => d.content.slice(h.start, h.end))).toEqual(['Ana', 'ANA', 'Ana']);
    const r = applyRename(d, id, 'eva', hits.slice(0, 2));
    expect(r.content).toBe(TEXT.replace('Ana espera', 'Eva espera').replace('ANA suspira', 'EVA suspira').replace('\nANA\n', '\nEVA\n').replace('ANA (CONT.)', 'EVA (CONT.)'));
    expect(who(r, 'EVA')).toMatchObject({ id, lines: 2, data: { wants: 'x' } });
    // Deshacer devuelve también el nombre de la ficha
    const back = undoScript(r);
    expect(back.content).toBe(TEXT);
    expect(who(back, 'ANA')).toMatchObject({ id, data: { wants: 'x' } });
    expect(who(redoScript(back), 'EVA').id).toBe(id);
  });
  it('cada caso se enseña con palabras enteras alrededor', () => {
    const d = doc(`INT. A - DÍA\n\nUna frase bastante larga que llega hasta donde Ana mira por la ventana mientras fuera sigue lloviendo.\n\nANA\nHola.\n`);
    const [hit] = nameHits(d, who(d, 'ANA').id);
    expect(hit.before).toMatch(/^…(\S+ )+$/);
    expect(d.content).toContain(`${hit.before.slice(1)}Ana${hit.after.slice(0, -1)} `);
    expect(hit.after.endsWith('…')).toBe(true);
  });
  it('sin haber escrito nada en su ficha, sus menciones siguen', () => {
    const o = doc();
    const d = setPresent(o, scenes(o)[1], who(o, 'LUIS').id, true);
    const r = applyRename(d, who(d, 'LUIS').id, 'Pablo', []);
    expect(who(r, 'PABLO')).toMatchObject({ lines: 1, present: [scenes(d)[1]] });
    expect(r.content).toContain('PABLO (OFF)');
  });
  it('un personaje nuevo con el nombre de antes no se confunde con el renombrado', () => {
    const d = doc();
    const r = applyRename(d, who(d, 'LUIS').id, 'Pablo', []);
    const [again, id] = createCharacter(r, 'LUIS');
    expect(id).not.toBe(who(r, 'PABLO').id);
    expect(charactersOf(again).map((c) => c.name)).toContain('LUIS');
  });
});

describe('al sincronizar', () => {
  const merge = (o: ProjectDocument, a: ProjectDocument, b: ProjectDocument) =>
    mergeProjects(serializeProject(o), serializeProject(a), serializeProject(b), { a: { from: 'PC', at: 1 }, b: { from: 'Móvil', at: 2 } }).project;
  it('cada campo por separado; el mismo campo se pregunta', () => {
    const o = doc();
    const id = who(o, 'ANA').id;
    const m = merge(o, editCharacter(o, id, { wants: 'La casa' }), editCharacter(o, id, { needs: 'Perdonar' }));
    expect(who(createDocFromProject(m), 'ANA').data).toMatchObject({ wants: 'La casa', needs: 'Perdonar' });
    expect(m.pending ?? []).toEqual([]);
    const q = createDocFromProject(merge(o, editCharacter(o, id, { wants: 'La casa' }), editCharacter(o, id, { wants: 'Huir' })));
    expect(q.pending).toMatchObject([{ kind: 'field', label: 'ANA', a: { text: 'La casa' }, b: { text: 'Huir' } }]);
    expect(who(decide(q, q.pending[0].id, 'b'), 'ANA').data.wants).toBe('Huir');
    expect(who(decide(q, q.pending[0].id, 'both'), 'ANA').data.wants).toMatch(/La casa[\s\S]*Huir/);
  });
  it('papeles y presencias se suman; lo quitado en uno se quita', () => {
    const o0 = doc();
    const [ana, luis] = [who(o0, 'ANA').id, who(o0, 'LUIS').id];
    const [o1, m] = createModel(o0, 'Ana', ana);
    const o = addToRole(o1, m, 'helper', { character: luis });
    const s = scenes(o)[1];
    const a = setPresent(addToRole(o, m, 'opponent', { text: 'el banco' }), s, ana, true);
    const b0 = setPresent(addToRole(o, m, 'opponent', { text: 'su miedo' }), s, luis, true);
    const roles = readModels(b0)[m].roles;
    const b = { ...b0, extra: { ...b0.extra, models: { [m]: { ...readModels(b0)[m], roles: { ...roles, helper: [] } } } } };
    const r = createDocFromProject(merge(o, a, b));
    expect(readModels(r)[m].roles).toMatchObject({ subject: [`c:${ana}`], helper: [], opponent: ['t:el banco', 't:su miedo'] });
    expect(r.cards.data[s].cast).toEqual([ana, luis]);
    expect(r.pending).toEqual([]);
  });
  it('borrado en uno y cambiado en el otro: se queda', () => {
    const [o, id] = createCharacter(doc(), 'EVA');
    const r = merge(o, removeCharacter(o, id), editCharacter(o, id, { notes: 'clave' }));
    expect(who(createDocFromProject(r), 'EVA').data.notes).toBe('clave');
    expect(charactersOf(createDocFromProject(merge(o, removeCharacter(o, id), o))).some((c) => c.name === 'EVA')).toBe(false);
  });
});

describe('en el guion', () => {
  it('quién hay donde se pulsa', () => {
    const d = doc();
    const name = (pos: number) => charactersOf(d).find((c) => c.id === personAt(d, pos))?.name;
    expect(name(TEXT.indexOf('Ana espera') + 1)).toBe('ANA');
    expect(name(TEXT.indexOf('Luisana') + 1)).toBeUndefined();
    expect(name(TEXT.indexOf('LUIS (OFF)') + 7)).toBe('LUIS');
    expect(name(TEXT.indexOf('ANA MARÍA') + 1)).toBe('ANA MARÍA');
    expect(name(TEXT.indexOf('Hola'))).toBeUndefined();
    // Desde «Formato»: en un diálogo, quien habla
    const at = personAt(d, TEXT.indexOf('Hola'), true);
    expect(charactersOf(d).find((c) => c.id === at)?.name).toBe('LUIS');
    expect(personAt(d, TEXT.indexOf('Nadie'), true)).toBeNull();
    expect(sceneAt(d, TEXT.indexOf('Hola'))).toBe(scenes(d)[0]);
    expect(sceneAt(d, TEXT.indexOf('Nadie'))).toBe(scenes(d)[1]);
  });
  it('deshacer un borrado devuelve ficha, papeles y presencias, sin tocar lo demás', () => {
    const [d0, id] = createCharacter(doc(), 'EVA');
    const [d1, m] = createModel(setPresent(d0, scenes(d0)[1], id, true), 'Eva', id);
    const gone = removeCharacter(d1, id);
    const later = { ...gone, cards: { ...gone.cards, data: { ...gone.cards.data, [scenes(d0)[0]]: { notes: 'nueva' } } } };
    const back = restorePeople(later, d1);
    expect(who(back, 'EVA')).toMatchObject({ id, present: [scenes(d0)[1]] });
    expect(readModels(back)[m].roles.subject).toEqual([`c:${id}`]);
    expect(back.cards.data[scenes(d0)[0]]).toEqual({ notes: 'nueva' });
  });
});
