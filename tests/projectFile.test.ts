import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { listBackups, readBackup, saveBackup } from '../src/lib/backups';
import { createDocFromProject } from '../src/lib/documents';
import { fromBase64, toBase64 } from '../src/lib/folderBridge';
import { backupOriginal, findLostCards, projectFileName, recoverCards, writeProjectFile, type ProjectLink } from '../src/lib/projectFile';
import { applyScriptEdit, undoScript } from '../src/lib/scriptEdits';
import { parseImportedFile, serializeProject } from '../src/lib/storage';
import type { ProjectDocument } from '../src/types/guion';
import { fakeFolders, type FakeFolders } from './fakeFolders';
import { script } from './helpers';

const OLD = readFileSync('tests/fixtures/proyecto-3.3.guion', 'utf8');
const A = 'INT. CASA - NOCHE\n\nAna lee.';
const B = 'EXT. PUERTO - DÍA\n\nLuis trabaja.';
const T = 'La casa';
const PATH = 'La casa.guion';

const newDoc = (content = script([A, B])): ProjectDocument => ({
  ...createDocFromProject(parseImportedFile(content, 'x.txt').project), projectTitle: T });
const noted = (d: ProjectDocument, notes = 'clave', i = 0): ProjectDocument => ({
  ...d, cards: { ...d.cards, data: { ...d.cards.data, [d.cards.placed[i].id]: { notes } } } });

let disk: FakeFolders;
beforeEach(() => void (disk = fakeFolders()));
const onDisk = () => new TextDecoder().decode(fromBase64(disk.files.get(PATH)!.data));
const put = (raw: string) => disk.files.set(PATH, { data: toBase64(raw), mtime: 5 });
const kinds = async () => (await listBackups(T)).map((b) => b.kind);
const write = async (d: ProjectDocument, link: ProjectLink | null = null) => {
  const r = await writeProjectFile(serializeProject(d), link);
  if (r.state === 'lost-cards') throw new Error('fichas perdidas');
  return r;
};

it('el nombre sale del título', () => {
  expect([projectFileName(T), projectFileName('¿Qué/pasa?'), projectFileName('')]).toEqual([PATH, expect.stringMatching(/^[^/?]+\.guion$/), 'Proyecto.guion']);
});

describe('escribir el proyecto', () => {
  it('la primera vez lo crea, y se abre igual', async () => {
    const d = noted(newDoc());
    const r = await write(d);
    expect(r).toMatchObject({ state: 'saved', link: { title: T, path: PATH } });
    expect(JSON.parse(onDisk())).toEqual(JSON.parse(JSON.stringify(serializeProject(d))));
    expect(await kinds()).toEqual(['fichas']);
  });

  it('sin cambios no toca el disco', async () => {
    const d = newDoc();
    const { link } = await write(d);
    disk.calls.length = 0;
    expect((await write(d, link)).state).toBe('same');
    expect(disk.calls).toEqual([]);
  });

  it('si ya estaba igual en disco, solo lo enlaza', async () => {
    const d = newDoc();
    const { link } = await write(d);
    expect(await write(d)).toEqual({ state: 'same', link });
  });

  it('se guarda aunque solo cambie una nota', async () => {
    const d = newDoc();
    const { link } = await write(d);
    expect((await write(noted(d), link)).state).toBe('saved');
    expect(onDisk()).toContain('clave');
  });

  it('un .guion de la 3.3 queda copiado tal cual antes de escribir', async () => {
    put(OLD);
    await write(newDoc());
    const [copy] = await listBackups(T);
    expect(copy.kind).toBe('original');
    expect((await readBackup(T, copy.name)).raw).toBe(OLD);
    expect(onDisk()).not.toBe(OLD);
  });

  it('si ha cambiado fuera, queda copia de lo que había', async () => {
    const d = newDoc();
    const { link } = await write(d);
    const other = JSON.stringify({ ...serializeProject(d), content: 'Otro guion' });
    put(other);
    await write(applyScriptEdit(d, `${d.content} Más.`), link);
    const [copy] = await listBackups(T);
    expect(copy.kind).toBe('version');
    expect((await readBackup(T, copy.name)).project.content).toBe('Otro guion');
    expect(onDisk()).toContain('Más.');
  });

  it('un archivo ilegible también se copia', async () => {
    put('{roto');
    await write(newDoc());
    expect((await readBackup(T, (await listBackups(T))[0].name)).raw).toBe('{roto');
  });

  it('si falla la copia, el archivo de disco no cambia', async () => {
    put(OLD);
    disk.fail.add('backup-save');
    await expect(write(newDoc())).rejects.toThrow('Disco lleno');
    expect(onDisk()).toBe(OLD);
  });

  it('si no se puede leer el disco, no escribe', async () => {
    put(OLD);
    disk.fail.add('read');
    await expect(write(newDoc())).rejects.toThrow('Disco lleno');
    expect(disk.calls).toEqual(['read']);
  });

  it('si falla la copia de fichas, el proyecto queda guardado', async () => {
    disk.fail.add('backup-save');
    expect((await write(noted(newDoc()))).state).toBe('saved');
  });

  it('cincuenta escrituras no crean ningún archivo más', async () => {
    let d = noted(newDoc());
    let link: ProjectLink | null = null;
    for (let i = 0; i < 50; i++) {
      d = applyScriptEdit(d, `${d.content}${i}`);
      ({ link } = await write(d, link));
    }
    expect([...disk.files.keys()]).toEqual([PATH]);
    expect(await kinds()).toEqual(['fichas']);
  });

  it('dos escrituras a la vez no se pisan', async () => {
    const d = newDoc();
    await Promise.all([write(d), write(noted(d))]);
    expect([...disk.files.keys()]).toEqual([PATH]);
    expect(onDisk()).toContain('clave');
  });

  it('onlyNew crea el archivo pero no toca el que ya está', async () => {
    const d = newDoc();
    const add = (x: ProjectDocument) => writeProjectFile(serializeProject(x), null, { onlyNew: true });
    expect((await add(d)).state).toBe('saved');
    const before = onDisk();
    expect((await add(noted(d))).state).toBe('same');
    expect(onDisk()).toBe(before);
    expect(await kinds()).toEqual([]);
  });

  it('al cambiar el título el enlace anterior no vale', async () => {
    const d = newDoc();
    const { link } = await write(d);
    const r = await write({ ...d, projectTitle: 'Otra' }, link);
    expect(r.link).toMatchObject({ title: 'Otra', path: 'Otra.guion' });
  });
});

describe('fichas perdidas', () => {
  it('si en disco hay fichas con trabajo y aquí no, no escribe', async () => {
    await write(noted(newDoc()));
    const before = onDisk();
    const r = await writeProjectFile(serializeProject(newDoc()), null);
    expect(r.state).toBe('lost-cards');
    expect(onDisk()).toBe(before);
    expect((await writeProjectFile(serializeProject(newDoc()), null, { withoutCards: true })).state).toBe('saved');
    expect(await kinds()).toContain('version');
  });

  it('vaciar uno mismo sus notas no pregunta', async () => {
    const d = newDoc();
    const { link } = await write(noted(d));
    expect((await write(d, link)).state).toBe('saved');
  });

  it('las encuentra en la copia de fichas', async () => {
    const d = noted(newDoc());
    expect(await findLostCards(serializeProject(newDoc()), T)).toBeNull();
    await write(d);
    expect((await findLostCards(serializeProject(newDoc()), T))?.project_id).toBe(d.projectId);
    expect(await findLostCards(serializeProject(d), T)).toBeNull();
    expect(await findLostCards(serializeProject(noted(newDoc())), T)).toBeNull();
  });

  it('recuperarlas las une por escena y sobreviven a deshacer', () => {
    const lost = noted(noted(newDoc(), 'de Ana', 0), 'de Luis', 1);
    // La 3.3 cambió el guion y olvidó las fichas; después se siguió escribiendo aquí
    const start = noted(newDoc(script([B, A.replace('lee', 'escribe')])), 'nueva', 0);
    const d = applyScriptEdit({ ...start, projectId: 'otro' }, `${start.content} Fin.`);
    const back = recoverCards(d, serializeProject(lost));
    const notesOf = (x: ProjectDocument) => x.cards.placed.map((c) => x.cards.data[c.id]?.notes);
    expect(notesOf(back)).toEqual(['nueva', 'de Ana']);
    expect(notesOf(undoScript(back))).toEqual(['nueva', 'de Ana']);
    expect(back).toMatchObject({ projectId: lost.projectId, modified: true });
  });

  it('las de escenas que ya no están quedan sin colocar, también al deshacer', () => {
    const lost = noted(newDoc(), 'de Luis', 1);
    const d = applyScriptEdit(newDoc(A), `${A} Fin.`);
    const back = recoverCards(d, serializeProject(lost));
    expect(back.cards.unplaced.map((u) => u.text)).toEqual([B]);
    expect(undoScript(back).cards.unplaced.map((u) => u.text)).toEqual([B]);
  });
});

it('el original se copia una sola vez', async () => {
  expect(await backupOriginal(T, OLD)).toBe('saved');
  expect(await backupOriginal(T, OLD)).toBe('same');
  await saveBackup(T, { kind: 'version', from: '', project: serializeProject(newDoc()) });
  expect(await kinds()).toEqual(['version', 'original']);
});
