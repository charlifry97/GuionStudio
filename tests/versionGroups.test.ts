import { beforeEach, expect, it } from 'vitest';
import { toBase64 } from '../src/lib/folderBridge';
import { findVersionGroups } from '../src/lib/versionGroups';
import { fakeFolders, type FakeFolders } from './fakeFolders';

let disk: FakeFolders;
beforeEach(() => void (disk = fakeFolders()));
const words = (n: number, change = 0) => Array.from({ length: n }, (_, i) => (i < change ? `otra${i}` : `palabra${i}`)).join(' ');
const put = (path: string, text: string, mtime: number) => disk.files.set(path, { data: toBase64(text), mtime });
const find = () => findVersionGroups('La casa', [...disk.files.keys()].map((path) => ({ path, dir: false })));

it('agrupa las versiones parecidas del mismo documento, la más nueva primero', async () => {
  put('Guion/Guion.fountain', words(100), 1);
  put('Guion/Guion_v2.fountain', words(100, 2), 3);
  put('Guion/Guion_v1.fountain', words(100, 1), 2);
  const [group, ...rest] = await find();
  expect(rest).toEqual([]);
  expect(group).toMatchObject({ folder: 'Guion', name: 'Guion.fountain' });
  expect(group.files.map((f) => f.path)).toEqual(['Guion/Guion_v2.fountain', 'Guion/Guion_v1.fountain', 'Guion/Guion.fountain']);
  expect(group.files.map((f) => Math.round(f.similarity * 100))).toEqual([100, 99, 98]);
});

it('no junta otros documentos, otras carpetas, otros formatos ni versiones muy cambiadas', async () => {
  put('Guion/Guion_v1.fountain', words(100), 1);
  put('Guion/Final_v2.fountain', words(100), 2);
  put('Sinopsis/Guion_v2.fountain', words(100), 3);
  put('Guion/Guion_v2.txt', words(100), 4);
  put('Guion/Guion_v3.fountain', words(100, 40), 5);
  put('La casa.guion', words(100), 6);
  put('La casa_v2.guion', words(100), 7);
  expect(await find()).toEqual([]);
});

it('una versión muy cambiada en medio no separa a las que sí se parecen', async () => {
  put('Guion/A_v1.txt', words(100), 1);
  put('Guion/A_v2.txt', words(100, 60), 2);
  put('Guion/A_v3.txt', words(100, 3), 3);
  expect((await find()).map((g) => g.files.map((f) => f.path))).toEqual([['Guion/A_v3.txt', 'Guion/A_v1.txt']]);
});
