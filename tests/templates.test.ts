import { describe, expect, it } from 'vitest';
import { journeyOf, modelList, ROLES, rolesOf, turnsOf } from '../src/lib/actants';
import { charactersOf, readCharacters } from '../src/lib/characters';
import { createDocFromProject, createDocFromTemplate } from '../src/lib/documents';
import { SCRIPT_TEMPLATES } from '../src/lib/scriptTemplates';
import { parseImportedFile, serializeProject } from '../src/lib/storage';
import { workDocuments, workFiles } from '../src/lib/templateDocs';

describe.each(SCRIPT_TEMPLATES.filter((t) => t.id !== 'blank').map((t) => [t.defaultTitle, t] as const))('plantilla %s', (_title, template) => {
  const doc = createDocFromTemplate(template);
  const people = charactersOf(doc);
  const ids = new Set(people.map((p) => p.id));
  it('trae los cuatro textos de Historia', () => {
    for (const [key, text] of Object.entries(doc.storySections)) expect(text.trim().length, key).toBeGreaterThan(60);
    expect(doc.storySections.Argumento.split('\n\n').length).toBeGreaterThanOrEqual(3);
  });
  it('cada escena tiene resumen, notas y estado', () => {
    expect(doc.cards.placed).toHaveLength(template.id === 'five-acts' ? 9 : template.beatsCount);
    for (const { id } of doc.cards.placed) expect(doc.cards.data[id]).toMatchObject({ summary: expect.stringMatching(/\S{2}/), notes: expect.stringMatching(/\S{2}/), status: 'done' });
  });
  it('todos los personajes tienen ficha, y quien se apunta sin hablar no habla en esa escena', () => {
    const stored = readCharacters(doc);
    for (const p of people) {
      expect(stored[p.id], p.id).toMatchObject({ wants: expect.stringMatching(/\S{2}/), needs: expect.stringMatching(/\S{2}/), notes: expect.stringMatching(/\S{2}/) });
      expect(p.speaks.length + p.present.length, `${p.id} no sale`).toBeGreaterThan(0);
    }
    for (const { id } of doc.cards.placed)
      for (const c of doc.cards.data[id].cast ?? []) {
        expect(ids.has(c), c).toBe(true);
        expect(people.find((p) => p.id === c)!.speaks, c).not.toContain(id);
      }
  });
  it('dos modelos completos, con cambios por escena que son cambios de verdad', () => {
    const models = modelList(doc);
    expect(models.length).toBeGreaterThanOrEqual(2);
    for (const m of models) {
      for (const role of ROLES) expect(m.roles[role].length, `${m.name} ${role}`).toBeGreaterThan(0);
      for (const { id } of doc.cards.placed) {
        const now = rolesOf(doc, m.id, id);
        for (const role of Object.keys(doc.cards.data[id].roles?.[m.id] ?? {}) as typeof ROLES) expect(now[role], `${m.name} ${role}`).not.toEqual(m.roles[role]);
        for (const ref of ROLES.flatMap((r) => now[r])) if (ref.startsWith('c:')) expect(ids.has(ref.slice(2)), ref).toBe(true);
      }
      expect(journeyOf(doc, m.id).length).toBeGreaterThan(0);
    }
    expect(turnsOf(doc).size).toBeGreaterThan(0);
  });
  it('se guarda y se vuelve a abrir igual; cada proyecto nuevo es independiente', () => {
    const saved = serializeProject(doc);
    expect(serializeProject(createDocFromProject(parseImportedFile(JSON.stringify(saved), 'x.guion').project))).toEqual(saved);
    expect(doc.modified).toBe(false);
    const other = createDocFromTemplate(template);
    expect(other.projectId).not.toBe(doc.projectId);
    expect(other.cards.placed[0].id).not.toBe(doc.cards.placed[0].id);
  });
});
it('la plantilla en blanco sigue en blanco', () => {
  const doc = createDocFromTemplate(SCRIPT_TEMPLATES.find((t) => t.id === 'blank')!);
  expect([doc.content, doc.extra, doc.cards.data]).toEqual(['', {}, {}]);
});

describe('documentos de trabajo de una plantilla', () => {
  const doc = createDocFromTemplate(SCRIPT_TEMPLATES.find((t) => t.id === 'save-the-cat')!);
  const of = (folder: string) => workDocuments(doc).find((d) => d.folder === folder)!;
  it('escaleta, personajes, locaciones y desglose salen del proyecto', () => {
    expect(of('Escaleta').sections).toHaveLength(14);
    expect(of('Escaleta').sections[0]).toEqual(['1. EXT. ROCA DEL REY - AMANECER', expect.stringContaining('Presentan a Simba')]);
    expect(of('Personajes').sections.find(([n]) => n === 'SCAR')![1]).toContain('Quiere: Ser rey a cualquier precio.');
    const rock = of('Locaciones').sections.find(([n]) => n === 'ROCA DEL REY')!;
    expect(rock[1]).toContain('Escenas: 1, 13, 14');
    expect(of('Producción/Desglose').sections[12][1]).toMatch(/Lugar: ROCA DEL REY\nInterior o exterior: INT\nMomento: NOCHE\nPersonajes: SIMBA, SCAR/);
  });
  it('son archivos con nombre propio, y un PDF por modelo', async () => {
    const files = await workFiles(doc);
    expect(files.map((f) => `${f.folder}/${f.name}`)).toEqual([
      'Escaleta/Escaleta_El Rey León.docx', 'Personajes/Personajes_El Rey León.docx', 'Locaciones/Locaciones_El Rey León.docx', 'Producción/Desglose/Desglose_El Rey León.docx',
      'Personajes/Modelo actancial_Simba ocupar su lugar.pdf', 'Personajes/Modelo actancial_Scar quedarse con el trono.pdf',
    ]);
    for (const f of files) expect(new TextDecoder('latin1').decode(f.bytes.slice(0, 4))).toMatch(/^(PK|%PDF)/);
  });
});
