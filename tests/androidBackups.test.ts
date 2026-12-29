import { beforeEach, expect, it } from 'vitest';
import { androidFolderRequest } from '../src/lib/androidFolders';

// Sistema de archivos del móvil en memoria, con lo que usa la app del plugin Filesystem
const files = new Map<string, string>();
const dirs = new Set<string>();
const parents = (p: string) => p.split('/').slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join('/'));
const Filesystem = {
  writeFile: async ({ path, data }: { path: string; data: string }) => (parents(path).forEach((d) => dirs.add(d)), files.set(path, data), { uri: path }),
  readFile: async ({ path }: { path: string }) => ({ data: files.get(path)! }),
  mkdir: async ({ path }: { path: string }) => void [...parents(path), path].forEach((d) => dirs.add(d)),
  deleteFile: async ({ path }: { path: string }) => void files.delete(path),
  rename: async ({ from, to }: { from: string; to: string }) => {
    files.set(to, files.get(from)!);
    files.delete(from);
  },
  stat: async ({ path }: { path: string }) => {
    if (files.has(path)) return { type: 'file', size: atob(files.get(path)!).length, uri: path, mtime: 5 };
    if (dirs.has(path)) return { type: 'directory', size: 0, uri: path };
    throw new Error('no existe');
  },
  readdir: async ({ path }: { path: string }) => {
    if (!dirs.has(path)) throw new Error('no existe');
    const inside = (p: string) => p.startsWith(`${path}/`) && !p.slice(path.length + 1).includes('/');
    return {
      files: [
        ...[...dirs].filter(inside).map((p) => ({ name: p.split('/').pop(), type: 'directory', size: 0, mtime: 5, uri: p })),
        ...[...files.keys()].filter(inside).map((p) => ({ name: p.split('/').pop(), type: 'file', size: atob(files.get(p)!).length, mtime: 5, uri: p })),
      ],
    };
  },
  getUri: async ({ path }: { path: string }) => ({ uri: `file:///docs/${path}` }),
};
const ask = (action: string, extra: Record<string, string> = {}) => androidFolderRequest({ action, project: 'La casa', ...extra });

beforeEach(() => {
  files.clear();
  dirs.clear();
  Object.assign(window, { Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', convertFileSrc: (u: string) => u, Plugins: { Filesystem } } });
});

it('guarda, lista, lee y borra sin crear la Carpeta madre', async () => {
  expect((await ask('backup-list')).backups).toEqual([]);
  const saved = await ask('backup-save', { name: 'a.gscopia', data: btoa('hola') });
  expect(saved.backups).toEqual([{ name: 'a.gscopia', size: 4, mtime: 5 }]);
  expect([...files.keys()]).toEqual(['GuionStudio/La casa/Copias de seguridad/a.gscopia']);
  expect((await ask('backup-read', { name: 'a.gscopia' })).data).toBe(btoa('hola'));
  expect((await ask('backup-delete', { name: 'a.gscopia' })).backups).toEqual([]);
  expect([...dirs].some((d) => d.includes('Carpeta madre'))).toBe(false);
});

it.each(['../x.gscopia', 'a/b.gscopia', '.x.gscopia', 'x.guion', ''])('rechaza el nombre «%s»', async (name) => {
  for (const action of ['backup-save', 'backup-read', 'backup-delete'])
    await expect(ask(action, { name, data: btoa('x') })).rejects.toThrow('Nombre de copia no válido');
});

it('crea un archivo con su nombre exacto, y no pisa el que haya', async () => {
  const at = { path: 'La casa.guion', data: btoa('uno') };
  await expect(ask('overwrite', at)).rejects.toThrow('ya no existe');
  expect((await ask('overwrite', { ...at, create: '1' })).saved).toBe('La casa.guion');
  await expect(ask('overwrite', { ...at, data: btoa('dos'), create: '1' })).rejects.toThrow('changed:');
  expect(files.get('GuionStudio/La casa/Carpeta madre/La casa.guion')).toBe(btoa('uno'));
});

it('avisa si la copia ya no existe', async () => {
  await expect(ask('backup-read', { name: 'a.gscopia' })).rejects.toThrow('ya no existe');
});
