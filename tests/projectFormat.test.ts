import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createDocFromProject } from '../src/lib/documents';
import { cardsForSaving, cardsFromText, hasUserWork, readCards } from '../src/lib/sceneCards';
import { parseImportedFile, serializeProject } from '../src/lib/storage';
import { sceneOffsets, script } from './helpers';

const raw = readFileSync('tests/fixtures/proyecto-3.3.guion', 'utf8');
const old = JSON.parse(raw);
const open = (text: string) => createDocFromProject(parseImportedFile(text, 'x.guion').project, { raw: text });
const save = (doc: ReturnType<typeof open>) => JSON.stringify(serializeProject(doc));

describe('proyecto de la 3.3', () => {
  it('se abre sin perder nada, con una ficha por escena', () => {
    const doc = open(raw);
    const saved = JSON.parse(save(doc));
    for (const key of ['version', 'application', 'title', 'metadata', 'content', 'story_sections', 'highlights'])
      expect(saved[key]).toEqual(old[key]);
    expect(doc.cards.placed.map((c) => c.offset)).toEqual(sceneOffsets(old.content));
    expect(doc.cards.placed).toHaveLength(12);
    expect(doc.original).toBe(raw);
  });

  it('una vez guardado con la 4.0 conserva su identidad y deja de ser antiguo', () => {
    const doc = open(raw);
    const again = open(save(doc));
    expect(again.projectId).toBe(doc.projectId);
    expect(again.projectId).toMatch(/^[a-z0-9]{8}$/);
    expect(again.original).toBeNull();
  });
});

describe('fichas guardadas', () => {
  const text = script(['INT. A - DÍA', 'Uno.', 'INT. B - DÍA', 'Dos.']);

  it('guardar y volver a abrir las conserva', () => {
    const cards = cardsFromText(text);
    cards.data[cards.placed[0].id] = { notes: 'Más lenta', status: 'draft' };
    cards.unplaced.push({ id: 'abcd1234', heading: 'INT. C - DÍA', text: 'INT. C - DÍA\n\nTres.', ranges: [{ category: 'x', start: 0, end: 3 }], origin: 'removed' });
    expect(readCards(JSON.parse(JSON.stringify(cardsForSaving(cards))), text)).toEqual(cards);
  });

  it('los campos desconocidos sobreviven', () => {
    const cards = cardsFromText(old.content);
    const id = cards.placed[0].id;
    const file = { ...old, project_id: 'zzzz0000', futuro: { a: 1 }, cards: { ...cards, data: { [id]: { actantes: [1] } }, modelos: ['m'] } };
    const saved = JSON.parse(save(open(JSON.stringify(file))));
    expect(saved.futuro).toEqual({ a: 1 });
    expect(saved.cards.data[id].actantes).toEqual([1]);
    expect(saved.cards.modelos).toEqual(['m']);
  });

  it.each([
    ['null', null],
    ['texto', 'x'],
    ['listas que no lo son', { placed: 5, unplaced: 'a', data: [] }],
    ['posiciones imposibles', { placed: [{ id: 'a', offset: -1 }, { id: 'b', offset: 9e9 }, { id: 'c', offset: 1.5 }, null] }],
    ['identificadores repetidos', { placed: [{ id: 'a', offset: 0 }, { id: 'a', offset: 20 }] }],
    ['retiradas dañadas', { unplaced: [null, { id: 'q' }, { id: 'r', text: 'INT. Z', ranges: 'no' }] }],
  ])('dañadas (%s) no impiden abrir', (_n, cards) => {
    const doc = open(JSON.stringify({ ...old, project_id: 'zzzz0000', cards }));
    expect(doc.content).toBe(old.content);
    const offsets = doc.cards.placed.map((c) => c.offset);
    for (const o of sceneOffsets(old.content)) expect(offsets).toContain(o);
    const ids = [...doc.cards.placed, ...doc.cards.unplaced].map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('no guarda datos de fichas que ya no existen', () => {
    const cards = cardsFromText(text);
    cards.data.fantasma1 = { notes: 'nada' };
    expect(cardsForSaving(cards).data).toEqual({});
  });

  it('sabe si hay trabajo de la persona', () => {
    const cards = cardsFromText(text);
    expect(hasUserWork(cards)).toBe(false);
    cards.data[cards.placed[0].id] = { notes: '  ' };
    expect(hasUserWork(cards)).toBe(false);
    cards.data[cards.placed[0].id] = { notes: 'sí' };
    expect(hasUserWork(cards)).toBe(true);
  });

  it('150 escenas ocupan poco', () => {
    const big = script(Array.from({ length: 150 }, (_, i) => `INT. LUGAR ${i} - DÍA\n\nPasa algo.`));
    expect(JSON.stringify(cardsForSaving(cardsFromText(big))).length).toBeLessThan(15000);
  });
});
