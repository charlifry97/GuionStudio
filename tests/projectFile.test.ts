import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { listBackups, readBackup, saveBackup } from '../src/lib/backups';
import { createDocFromProject } from '../src/lib/documents';
import { fromBase64, toBase64 } from '../src/lib/folderBridge';
import { backupOriginal, currentTurn, findLostCards, forgetProjectFiles, isLinked, isProjectPath, linkExisting, projectFileName, recoverCards, rememberProjectFile, writeProjectFile } from '../src/lib/projectFile';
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
beforeEach(() => {
  disk = fakeFolders();
  forgetProjectFiles();
});
const onDisk = () => new TextDecoder().decode(fromBase64(disk.files.get(PATH)!.data));
const put = (raw: string) => disk.files.set(PATH, { data: toBase64(raw), mtime: 5 });
const kinds = async () => (await listBackups(T)).map((b) => b.kind);
const raw = (d: ProjectDocument) => JSON.stringify(serializeProject(d), null, 2);
/** `same`: en la misma sesión; si no, como si se acabara de abrir el programa */
const write = async (d: ProjectDocument, same = false) => {
  if (!same) forgetProjectFiles();
  const r = await writeProjectFile(serializeProject(d));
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
    expect(r).toEqual({ state: 'saved', created: true, replaced: false });
    expect(JSON.parse(onDisk())).toEqual(JSON.parse(JSON.stringify(serializeProject(d))));
    expect(await kinds()).toEqual(['fichas']);
  });

  it('sin cambios no toca el disco', async () => {
    const d = newDoc();
    await write(d);
    disk.calls.length = 0;
    expect((await write(d, true)).state).toBe('same');
    expect(disk.calls).toEqual(['read']);
  });

  it('si ya estaba igual en disco, solo lo enlaza', async () => {
    const d = newDoc();
    await write(d);
    forgetProjectFiles();
    expect(isLinked(d.projectId)).toBe(false);
    expect((await writeProjectFile(serializeProject(d))).state).toBe('same');
    expect(isLinked(d.projectId)).toBe(true);
  });

  it('se guarda aunque solo cambie una nota', async () => {
    const d = newDoc();
    await write(d);
    expect((await write(noted(d), true)).state).toBe('saved');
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
    await write(d);
    const other = JSON.stringify({ ...serializeProject(d), content: 'Otro guion' });
    put(other);
    await write(applyScriptEdit(d, `${d.content} Más.`), true);
    const [copy] = await listBackups(T);
    expect(copy.kind).toBe('mezcla');
    expect((await readBackup(T, copy.name)).project.content).toContain('Más.');
    // Y lo de fuera tampoco se pierde: se pregunta por cada escena
    expect(onDisk()).toContain('Más.');
    expect(onDisk()).toContain('Otro guion');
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
    for (let i = 0; i < 50; i++) {
      d = applyScriptEdit(d, `${d.content}${i}`);
      await write(d, i > 0);
    }
    expect([...disk.files.keys()]).toEqual([PATH]);
    expect(await kinds()).toEqual(['fichas']);
  });

  it('dos escrituras a la vez no se pisan', async () => {
    const d = newDoc();
    await Promise.all([write(d), write(noted(d), true)]);
    expect([...disk.files.keys()]).toEqual([PATH]);
    expect(onDisk()).toContain('clave');
  });

  it('onlyNew crea el archivo pero no toca el que ya está', async () => {
    const d = newDoc();
    const add = (x: ProjectDocument) => writeProjectFile(serializeProject(x), { onlyNew: true });
    expect((await add(d)).state).toBe('saved');
    const before = onDisk();
    expect((await add(noted(d))).state).toBe('same');
    expect(onDisk()).toBe(before);
    expect(await kinds()).toEqual([]);
  });

  it('al cambiar el título el enlace anterior no vale', async () => {
    const d = newDoc();
    await write(d);
    expect(await write({ ...d, projectTitle: 'Otra' }, true)).toMatchObject({ created: true });
    expect(disk.files.has('Otra.guion')).toBe(true);
  });
});

describe('fichas perdidas', () => {
  it('si en disco hay fichas con trabajo y aquí no, no escribe', async () => {
    await write(noted(newDoc()));
    const before = onDisk();
    const d = newDoc();
    const r = await writeProjectFile(serializeProject(d), { unidentified: true });
    expect(r.state).toBe('lost-cards');
    expect(onDisk()).toBe(before);
    expect((await writeProjectFile(serializeProject(d), { unidentified: true, withoutCards: true })).state).toBe('saved');
    expect(await kinds()).toContain('version');
  });

  it('vaciar uno mismo sus notas no pregunta', async () => {
    const d = newDoc();
    await write(noted(d));
    expect((await write(d, true)).state).toBe('saved');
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

describe('no se pierde la versión buena', () => {
  it('la primera escritura de la sesión guarda copia de lo que se abrió', async () => {
    const d = newDoc();
    await write(d);
    forgetProjectFiles();
    rememberProjectFile(d.projectId, T, onDisk(), true);
    expect(await write(applyScriptEdit(d, `${d.content} 1`), true)).toMatchObject({ replaced: false });
    const [copy] = await listBackups(T);
    expect((await readBackup(T, copy.name)).project.content).toBe(d.content);
    await write(applyScriptEdit(d, `${d.content} 2`), true);
    expect(await kinds()).toEqual(['version']);
  });

  it('lo que llega de fuera se junta con lo que está abierto', async () => {
    const d = newDoc();
    await write(d);
    const outside = { ...d, storySections: { ...d.storySections, Sinopsis: 'Del móvil' } };
    put(raw(outside));
    const r = await write(applyScriptEdit(d, `${d.content} Más.`), true);
    if (r.state !== 'merged') throw new Error(r.state);
    expect(r.project.content).toBe(`${d.content} Más.`);
    expect(r.project.story_sections.Sinopsis).toBe('Del móvil');
    expect(onDisk()).toBe(JSON.stringify(r.project, null, 2));
    expect(await kinds()).toEqual(['mezcla']);
    // Ya es lo conocido: el siguiente guardado no vuelve a juntar nada
    expect((await writeProjectFile(r.project)).state).toBe('same');
  });

  it('dice de quién viene lo que trajo la sincronización', async () => {
    const d = newDoc();
    await write(d);
    const theirs = applyScriptEdit(d, d.content.replace(/\.$/, ' uno.'));
    put(raw({ ...theirs, extra: { last_merge: { at: 1, a: { from: 'Móvil de Ana', count: 1 }, b: { from: 'Este equipo', count: 0 } } } }));
    const r = await write(applyScriptEdit(d, d.content.replace(/\.$/, ' dos.')), true);
    if (r.state !== 'merged') throw new Error(r.state);
    expect(r.decisions).toMatchObject([{ a: { from: 'Este equipo' }, b: { from: 'Móvil de Ana' } }]);
  });

  it('si aquí no se ha cambiado nada, llega tal cual y sin copias', async () => {
    const d = newDoc();
    await write(d);
    const outside = raw(applyScriptEdit(d, `${d.content} Del móvil.`));
    put(outside);
    const r = await write(d, true);
    expect(r.state).toBe('merged');
    expect(onDisk()).toBe(outside);
    expect(await kinds()).toEqual([]);
  });

  it('si la 3.3 guardó el archivo de disco, las fichas se conservan', async () => {
    const d = noted(newDoc());
    await write(d);
    const { cards: _c, project_id: _i, ...old } = JSON.parse(raw(applyScriptEdit(d, `${d.content} De la 3.3.`)));
    put(JSON.stringify(old));
    const r = await write(d, true);
    if (r.state !== 'merged') throw new Error(r.state);
    expect(r.project.content).toContain('De la 3.3.');
    expect(r.project.cards!.data).toEqual(serializeProject(d).cards!.data);
  });

  it('un archivo de disco dañado no se junta: se copia y se sustituye', async () => {
    const d = newDoc();
    await write(d);
    put('{"content": "a medi');
    expect(await write(applyScriptEdit(d, `${d.content} x`), true)).toMatchObject({ state: 'saved' });
    expect(await kinds()).toEqual(['original']);
  });

  it('guardar a mano en el mismo archivo no gasta copias', async () => {
    let d = newDoc();
    await write(d);
    for (let i = 0; i < 6; i++) {
      d = applyScriptEdit(d, `${d.content}${i}`);
      put(raw(d));
      rememberProjectFile(d.projectId, T, raw(d));
      d = applyScriptEdit(d, `${d.content}.`);
      await write(d, true);
    }
    expect(await kinds()).toEqual([]);
  });

  it('dos guardados solapados no hacen copia de lo propio', async () => {
    const d = newDoc();
    await write(d);
    await Promise.all([1, 2].map((n) => write(applyScriptEdit(d, `${d.content} ${n}`), true)));
    expect(await kinds()).toEqual([]);
  });

  it('otro proyecto con el mismo título no ofrece sus fichas, pero queda copia', async () => {
    await write(noted(newDoc()));
    expect(await write(newDoc())).toMatchObject({ state: 'saved', replaced: true });
    expect(await kinds()).toContain('version');
  });

  it('reconoce el archivo del proyecto por su ruta', () => {
    expect(isProjectPath('/x/La casa/Carpeta madre/La casa.guion', T)).toBe(true);
    expect(isProjectPath('C:\\x\\Carpeta madre\\La casa.guion', T)).toBe(true);
    expect(isProjectPath('/x/Escritorio/La casa.guion', T)).toBe(false);
    expect(isProjectPath('/x/Carpeta madre/La casa_v2.guion', T)).toBe(false);
  });
});

it('el original se copia una sola vez', async () => {
  expect(await backupOriginal(T, OLD)).toBe('saved');
  expect(await backupOriginal(T, OLD)).toBe('same');
  await saveBackup(T, { kind: 'version', from: '', project: serializeProject(newDoc()) });
  expect(await kinds()).toEqual(['version', 'original']);
});

describe('un proyecto abierto desde Recientes', () => {
  const project = (d: ProjectDocument) => serializeProject(d);
  it('se une a su archivo de la Carpeta madre si está allí', async () => {
    const d = newDoc();
    expect(await linkExisting(project(d))).toBe(false);
    expect(isLinked(d.projectId)).toBe(false);
    put(raw(d));
    expect(await linkExisting(project(d))).toBe(true);
    expect(isLinked(d.projectId)).toBe(true);
    // Lo que llegue después entra sin preguntar
    const theirs = applyScriptEdit(d, d.content.replace('Ana lee', 'Ana corre'));
    put(raw(theirs));
    const r = await writeProjectFile(project(d));
    expect(r).toMatchObject({ state: 'merged', decisions: [], project: { content: theirs.content } });
  });
  it('no se une al archivo de otro proyecto con el mismo nombre', async () => {
    put(raw(newDoc('INT. NAVE - DÍA')));
    const d = newDoc();
    expect(await linkExisting(project(d))).toBe(false);
    expect(isLinked(d.projectId)).toBe(false);
  });
  it('tras reabrir el programa, si solo cambió el disco entra sin preguntar', async () => {
    const d = newDoc();
    await write(d);
    const theirs = applyScriptEdit(d, d.content.replace('Ana lee', 'Ana duerme'));
    put(raw(theirs));
    expect(await write(d)).toMatchObject({ state: 'merged', decisions: [], project: { content: theirs.content } });
  });
  it('si lo de Recientes es otra versión que la del disco, pregunta: puede ser más vieja', async () => {
    const old = newDoc();
    await write(old);
    const newer = applyScriptEdit(old, old.content.replace('Ana lee', 'Ana corre'));
    await write(newer, true); // autoguardado en la carpeta: Recientes se queda con la vieja
    forgetProjectFiles();
    await linkExisting(project(old));
    const r = await writeProjectFile(project(old));
    expect(r.state === 'merged' && r.decisions.length).toBe(1);
    expect(JSON.stringify(r)).toContain('Ana corre');
  });
  it('lo recuperado tras un cierre inesperado sigue a lo del disco, con copia', async () => {
    const d = newDoc();
    await write(d);
    forgetProjectFiles();
    const recovered = applyScriptEdit(d, d.content.replace('Ana lee', 'Ana corre'));
    expect(await linkExisting(project(recovered), { newer: true })).toBe(true);
    expect(await writeProjectFile(project(recovered))).toMatchObject({ state: 'saved' });
    expect(onDisk()).toContain('Ana corre');
    expect(await kinds()).toContain('version');
  });
});

describe('dos avisos seguidos y el cierre', () => {
  const p = (d: ProjectDocument) => serializeProject(d);
  it('un segundo guardado con lo de antes de juntar no pisa lo que llegó', async () => {
    const d = newDoc();
    await write(d);
    const theirs = applyScriptEdit(d, d.content.replace('Ana lee', 'Ana MOVIL'));
    put(raw(theirs));
    const turn = currentTurn(d.projectId);
    const [one, two] = await Promise.all([writeProjectFile(p(d), { turn }), writeProjectFile(p(d), { turn })]);
    expect([one.state, two.state]).toEqual(['merged', 'same']);
    expect(onDisk()).toContain('MOVIL');
    // Lo escrito antes de recibirlo se junta con lo que llegó
    const typed = applyScriptEdit(d, d.content.replace('Luis trabaja', 'Luis canta'));
    expect(await writeProjectFile(p(typed), { turn })).toMatchObject({ state: 'merged', decisions: [] });
    expect(onDisk()).toMatch(/MOVIL[\s\S]*canta/);
    // Una vez recibido, quitarlo a propósito sí se guarda
    expect(await writeProjectFile(p(typed), { turn: currentTurn(d.projectId) })).toMatchObject({ state: 'saved' });
    expect(onDisk()).not.toContain('MOVIL');
  });
  it('al cerrar también se junta lo que hubiera llegado', async () => {
    const d = newDoc();
    await write(d);
    put(raw(applyScriptEdit(d, d.content.replace('Ana lee', 'Ana MOVIL'))));
    await writeProjectFile(p(d), { withoutCards: true });
    expect(onDisk()).toContain('MOVIL');
  });
  it('si la sincronización unió dos identificadores, lo abierto sigue siendo ese proyecto', async () => {
    const d = newDoc();
    await write(d);
    const other = applyScriptEdit(d, d.content.replace('Ana lee', 'Ana MOVIL'));
    put(JSON.stringify({ ...p(other), project_id: 'otro-id', same_as: [d.projectId] }));
    const r = await writeProjectFile(p(d));
    expect(r).toMatchObject({ state: 'merged', decisions: [], project: { project_id: 'otro-id' } });
    expect(onDisk()).toContain('MOVIL');
  });
  it('lo que cambió la 3.3 en el disco no se pisa con una copia vieja', async () => {
    const d = newDoc();
    await write(d);
    const newer = applyScriptEdit(d, d.content.replace('Ana lee', 'Ana dos'));
    await write(newer, true);
    const { cards: _c, project_id: _p, ...old } = p(applyScriptEdit(newer, newer.content.replace('Luis trabaja', 'Luis 33')));
    put(JSON.stringify(old));
    const r = await write(d);
    expect(JSON.stringify(r)).toContain('Luis 33');
    expect(r.state).toBe('merged');
  });
});
