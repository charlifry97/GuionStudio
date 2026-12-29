import { describe, expect, it } from 'vitest';
import {
  ROLES, addToRole, changesOf, createModel, journeyOf, modelList, readModels, removeFromRole, removeModel, renameModel, resetRole, rolesOf, startBlank, turnsOf,
} from '../src/lib/actants';
import { charactersOf } from '../src/lib/characters';
import { createDocFromProject } from '../src/lib/documents';
import { applyScriptEdit } from '../src/lib/scriptEdits';
import { parseImportedFile, serializeProject } from '../src/lib/storage';
import type { ProjectDocument } from '../src/types/guion';

const SCENE = (n: number) => `INT. SITIO ${n} - DÍA\n\nANA\nHola.\n\nLUIS\nAdiós.\n`;
const doc = (n = 5): ProjectDocument =>
  createDocFromProject({ ...parseImportedFile(Array.from({ length: n }, (_, i) => SCENE(i + 1)).join('\n'), 'x.txt').project, title: 'La casa' });
const id = (d: ProjectDocument, name: string) => charactersOf(d).find((c) => c.name === name)!.id;
const start = () => {
  let [d, m] = createModel(doc(), 'Ana', id(doc(), 'ANA'));
  d = addToRole(d, m, 'object', { text: 'la casa' });
  d = addToRole(d, m, 'helper', { character: id(d, 'LUIS') });
  return { d, m, s: d.cards.placed.map((c) => c.id), luis: `c:${id(d, 'LUIS')}`, ana: `c:${id(d, 'ANA')}` };
};

describe('el modelo de la película', () => {
  it('seis papeles, varios por papel, el mismo en varios, sin repetir', () => {
    const { d, m, ana, luis } = start();
    expect(ROLES).toEqual(['sender', 'object', 'receiver', 'helper', 'subject', 'opponent']);
    let x = addToRole(d, m, 'receiver', { character: ana.slice(2) });
    x = addToRole(x, m, 'object', { text: ' la  casa ' });
    x = addToRole(x, m, 'object', { text: '' });
    expect(readModels(x)[m].roles).toEqual({ sender: [], object: ['t:la casa'], receiver: [ana], helper: [luis], subject: [ana], opponent: [] });
    expect(readModels(removeFromRole(x, m, 'helper', luis))[m].roles.helper).toEqual([]);
  });
  it('varios modelos, en el orden en que se crean, y vuelven al abrir', () => {
    const { d, m } = start();
    const [two, n] = createModel(d, 'Luis', id(d, 'LUIS'));
    const back = createDocFromProject(parseImportedFile(JSON.stringify(serializeProject(renameModel(two, m, 'Ana y la casa'))), 'x.guion').project);
    expect(modelList(back).map((x) => [x.id, x.name])).toEqual([[m, 'Ana y la casa'], [n, 'Luis']]);
    expect(modelList(removeModel(back, m)).map((x) => x.id)).toEqual([n]);
  });
  it('un modelo dañado no rompe nada', () => {
    const d = { ...doc(), extra: { models: { a: 1, b: { name: 'x' }, c: { name: 'y', roles: { subject: 'no', helper: ['c:1', 3] } } } } };
    expect(modelList(d).map((x) => [x.id, x.roles.helper, x.roles.subject])).toEqual([['b', [], []], ['c', ['c:1'], []]]);
  });
});

describe('cada escena', () => {
  it('sigue a la película salvo en lo que se ha tocado', () => {
    const { d, m, s, luis } = start();
    let x = addToRole(d, m, 'opponent', { character: luis.slice(2) }, s[2]);
    x = removeFromRole(x, m, 'helper', luis, s[2]);
    expect(rolesOf(x, m, s[2])).toMatchObject({ opponent: [luis], helper: [], object: ['t:la casa'] });
    expect(changesOf(x, m, s[2])).toEqual(['helper', 'opponent']);
    expect(rolesOf(x, m, s[1]).helper).toEqual([luis]);
    x = addToRole(x, m, 'object', { text: 'su hija' });
    expect(rolesOf(x, m, s[2]).object).toEqual(['t:la casa', 't:su hija']);
    x = addToRole(x, m, 'helper', { text: 'el perro' });
    expect(rolesOf(x, m, s[2]).helper).toEqual([]);
    x = resetRole(x, m, s[2], 'helper');
    expect(rolesOf(x, m, s[2]).helper).toEqual([luis, 't:el perro']);
    expect(changesOf(resetRole(x, m, s[2]), m, s[2])).toEqual([]);
  });
  it('volver a dejarlo como en la película quita el cambio', () => {
    const { d, m, s, luis } = start();
    const x = addToRole(removeFromRole(d, m, 'helper', luis, s[0]), m, 'helper', { character: luis.slice(2) }, s[0]);
    expect(changesOf(x, m, s[0])).toEqual([]);
    expect(x.cards.data[s[0]] ?? {}).toEqual({});
  });
  it('desde cero no hereda nada, y admite varios modelos', () => {
    const { d, m, s } = start();
    const [two, n] = createModel(startBlank(d, m, s[1]), 'Luis', id(d, 'LUIS'));
    const x = addToRole(startBlank(two, n, s[1]), n, 'subject', { text: 'el puerto' }, s[1]);
    expect(Object.values(rolesOf(x, m, s[1])).flat()).toEqual([]);
    expect(rolesOf(x, n, s[1]).subject).toEqual(['t:el puerto']);
    expect(changesOf(x, n, s[1])).toEqual(['subject']);
    // Al borrar un modelo se van sus cambios de las escenas
    expect(JSON.stringify(removeModel(x, m).cards.data)).not.toContain(m);
  });
});

describe('el recorrido', () => {
  it('papeles por escena y dónde cambia de bando', () => {
    const { d, m, s, luis } = start();
    let x = addToRole(d, m, 'opponent', { character: luis.slice(2) }, s[2]);
    x = removeFromRole(x, m, 'helper', luis, s[2]);
    const row = journeyOf(x, m).find((r) => r.ref === luis)!;
    expect(row.cells.map((c) => [c.scene, c.roles, c.turn])).toEqual([
      [s[0], ['helper'], false], [s[1], ['helper'], false], [s[2], ['opponent'], true], [s[3], ['helper'], true], [s[4], ['helper'], false],
    ]);
    expect([...turnsOf(x)]).toEqual([s[2], s[3]]);
  });
  it('solo cuenta las escenas donde está, y sin cambios no marca ninguna', () => {
    const { d, m, s, luis } = start();
    const at = d.content.indexOf('INT. SITIO 3');
    const cut = d.content.slice(0, at) + d.content.slice(at).replace('LUIS\nAdiós.\n', '');
    const x = applyScriptEdit(d, cut);
    expect(journeyOf(x, m).find((r) => r.ref === luis)!.cells.map((c) => c.present)).toEqual([true, true, false, true, true]);
    expect(turnsOf(d).size).toBe(0);
    expect(s).toHaveLength(5);
  });
});
