import { beforeEach, describe, expect, it } from 'vitest';
import { rememberTitle, titlesOf, listAllBackups, backupName, backupsToDelete, deleteBackup, listBackups, parseBackupName, readBackup, saveBackup, type Backup, type BackupInfo } from '../src/lib/backups';
import { createDocFromProject } from '../src/lib/documents';
import { parseImportedFile, serializeProject } from '../src/lib/storage';
import { fakeFolders, type FakeFolders } from './fakeFolders';

const T = 'La casa';
const project = (content: string) => serializeProject(createDocFromProject(parseImportedFile(content, 'x.txt').project));
const version = (content: string, pinned?: boolean) => ({ kind: 'version' as const, from: 'Móvil', project: project(content), ...(pinned ? { pinned } : {}) });

describe('nombre de la copia', () => {
  const b = (from: string): Backup => ({ v: 1, kind: 'mezcla', at: 1767000000000, from, title: T, pinned: true, project: project('x') });
  it.each(['Tutoría de José Ñandú', '', 'a.b/c 日本'])('conserva de quien viene: «%s»', (from) => {
    const name = backupName(b(from));
    expect(name).toMatch(/^(?!\.)[\w .-]+\.gscopia$/);
    expect(parseBackupName(name, 7)).toEqual({ name, kind: 'mezcla', at: 1767000000000, from, size: 7, pinned: true });
  });
  it('recorta los nombres largos sin partir un emoji', () => {
    expect(parseBackupName(backupName(b('🎬'.repeat(60))), 1)?.from).toBe('🎬'.repeat(40));
  });
  it.each(['foto.gscopia', '1.otra.0.eA.gscopia', '1.version.2.eA.gscopia', 'x.version.0.eA.gscopia', '1.version.0.%%.gscopia', '1.version.0.A.gscopia'])(
    'ignora «%s»', (name) => expect(parseBackupName(name, 1)).toBeNull());
});

it('backupsToDelete deja las cinco últimas y no toca originales ni fijadas', () => {
  const info = (at: number, kind: BackupInfo['kind'], pinned = false): BackupInfo => ({ name: `${at}`, kind, at, from: '', size: 1, pinned });
  const list = [info(1, 'original'), info(2, 'original'), info(3, 'version', true), info(4, 'fichas'), info(5, 'fichas'),
    ...[10, 11, 12, 13, 14, 15, 16].map((n) => info(n, n % 2 ? 'version' : 'mezcla'))];
  expect(backupsToDelete(list).sort()).toEqual(['10', '11', '4']);
});

describe('guardar copias', () => {
  let disk: FakeFolders;
  beforeEach(() => void (disk = fakeFolders()));
  const kinds = async () => (await listBackups(T)).map((b) => b.kind);

  it('tras 50 copias quedan cinco, más el original, las fichas y la fijada', async () => {
    await saveBackup(T, { kind: 'original', from: '', project: project('viejo'), raw: 'viejo' });
    await saveBackup(T, version('fijada', true));
    await saveBackup(T, { kind: 'fichas', from: '', project: project('f1') });
    await saveBackup(T, { kind: 'fichas', from: '', project: project('f2') });
    for (let i = 0; i < 50; i++) expect(await saveBackup(T, version(`v${i}`))).toBe('saved');
    const list = await listBackups(T);
    expect(list.map((b) => b.kind)).toEqual([...Array(5).fill('version'), 'fichas', 'version', 'original']);
    const texts = await Promise.all(list.map(async (b) => (await readBackup(T, b.name)).project.content));
    expect(texts).toEqual(['v49', 'v48', 'v47', 'v46', 'v45', 'f2', 'fijada', 'viejo']);
  });

  it('dos iguales seguidas crean una sola', async () => {
    const same = version('hola');
    expect(await saveBackup(T, same)).toBe('saved');
    expect(await saveBackup(T, same)).toBe('same');
    expect(await kinds()).toEqual(['version']);
  });

  it('dos a la vez no se pisan', async () => {
    await Promise.all([saveBackup(T, version('a')), saveBackup(T, version('b'))]);
    expect(await kinds()).toHaveLength(2);
  });

  it('si falla la escritura avisa y no borra ninguna', async () => {
    for (let i = 0; i < 5; i++) await saveBackup(T, version(`v${i}`));
    const before = [...disk.backups.keys()];
    disk.fail.add('backup-save');
    await expect(saveBackup(T, version('nueva'))).rejects.toThrow('Disco lleno');
    expect([...disk.backups.keys()]).toEqual(before);
    disk.fail.clear();
    expect(await saveBackup(T, version('nueva'))).toBe('saved');
  });

  it('una copia guardada vale aunque no se pueda borrar la que sobra', async () => {
    for (let i = 0; i < 5; i++) await saveBackup(T, version(`v${i}`));
    disk.fail.add('backup-delete');
    expect(await saveBackup(T, version('nueva'))).toBe('saved');
  });

  it('dos originales distintos se conservan y el mismo no se repite', async () => {
    const original = (raw: string) => saveBackup(T, { kind: 'original', from: '', project: project(raw), raw });
    expect([await original('uno'), await original('dos'), await original('uno')]).toEqual(['saved', 'saved', 'same']);
    expect((await readBackup(T, (await listBackups(T))[0].name)).raw).toBe('dos');
  });

  it('un archivo con nombre extraño se ignora', async () => {
    disk.backups.set('foto.gscopia', btoa('x'));
    await saveBackup(T, version('a'));
    expect(await kinds()).toEqual(['version']);
    expect(disk.backups.has('foto.gscopia')).toBe(true);
  });

  it('una copia dañada no impide hacer otra, y al abrirla avisa', async () => {
    disk.backups.set('5.version.0..gscopia', btoa('{roto'));
    expect(await saveBackup(T, version('a'))).toBe('saved');
    await expect(readBackup(T, '5.version.0..gscopia')).rejects.toThrow('dañada');
  });

  it('borra la que se pide', async () => {
    await saveBackup(T, version('a'));
    await deleteBackup(T, (await listBackups(T))[0].name);
    expect(await kinds()).toEqual([]);
  });
});

it('al cambiar el título se siguen viendo las copias anteriores', async () => {
  fakeFolders();
  await saveBackup('Vieja', version('a'));
  rememberTitle('p1', 'Vieja');
  rememberTitle('p1', 'Vieja');
  expect(titlesOf('p1', 'Nueva')).toEqual(['Nueva', 'Vieja']);
  expect(titlesOf('p1', 'Vieja')).toEqual(['Vieja']);
  expect(titlesOf('p2', 'Otra')).toEqual(['Otra']);
  expect((await listAllBackups(['Vieja'])).map((b) => b.title)).toEqual(['Vieja']);
});

it('en el navegador no hace nada', async () => {
  expect(await saveBackup(T, version('a'))).toBe('unavailable');
  expect(await listBackups(T)).toEqual([]);
});
