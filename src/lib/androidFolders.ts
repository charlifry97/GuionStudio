// Carpeta madre en GuionStudio para Android.
// Reproduce, con el plugin Filesystem de Capacitor, lo que hace folders_request()
// en el lanzador de escritorio (gnome/guionstudio.py), para que los dos programas
// tengan la misma estructura de carpetas y se puedan sincronizar por LAN.
// Como en el PC, la carpeta vive en Documentos:
//   Documentos/GuionStudio/<proyecto>/Carpeta madre
// (visible desde el gestor de archivos y a salvo si se desinstala la app). Hace falta
// el permiso «Acceso a todos los archivos»; sin él se usa la carpeta privada de la app
//   Android/data/<app>/files/GuionStudio/<proyecto>/Carpeta madre
import JSZip from 'jszip';
import { ANDROID_FOLDER_NOTICE, androidFileSrc, androidFs, androidLan, isIOSApp, type FilesystemPlugin } from './androidBridge';
import type { FolderEntry, FolderReply } from './folderBridge';

export type AndroidStorage = { dir: 'DOCUMENTS' | 'EXTERNAL'; granted: boolean; documents: string; private: string };
let storage: AndroidStorage = { dir: 'EXTERNAL', granted: false, documents: '', private: '' };
// El traslado desde la carpeta privada se hace una sola vez: si se repitiera en cada
// arranque, lo borrado en Documentos volvería a aparecer copiado de la carpeta antigua
const MIGRATED_KEY = 'guionstudio.android.migrated.v1';
let migrated = (() => {
  try {
    return localStorage.getItem(MIGRATED_KEY) === '1';
  } catch {
    return false;
  }
})();

/** Directorio de Capacitor donde están las Carpetas madre ahora mismo */
export const storageDir = () => storage.dir;

/**
 * Comprueba el permiso y elige la ubicación. La primera vez que hay permiso, lleva a
 * Documentos/GuionStudio lo que hubiera en la carpeta privada, sin pisar nada.
 */
export async function androidStorage(): Promise<AndroidStorage> {
  const lan = androidLan();
  const status = await Promise.resolve(lan?.storageStatus?.()).catch(() => null);
  if (!status) {
    // iOS: la carpeta Documentos de la app ya es visible en la app Archivos; no hace falta permiso
    if (isIOSApp()) storage = { dir: 'DOCUMENTS', granted: true, documents: '', private: '' };
    return storage;
  }
  if (status.granted && !migrated) {
    migrated = true;
    const done = await Promise.resolve(lan?.migrateStorage?.()).catch(() => null);
    if (done) localStorage.setItem(MIGRATED_KEY, '1');
  }
  storage = {
    dir: status.granted ? 'DOCUMENTS' : 'EXTERNAL',
    granted: status.granted,
    documents: status.documents,
    private: status.private,
  };
  return storage;
}

/** Abre los ajustes para dar acceso a Documentos; al volver a la app se comprueba de nuevo */
export async function requestAndroidStorage(): Promise<void> {
  await androidLan()?.requestStorage?.();
}

const STRUCTURE_MARK = '.estructura-2';
const PRODUCTION_FOLDERS: Record<string, string[]> = {
  Guion: [],
  Escaleta: [],
  Logline: [],
  Storyline: [],
  Sinopsis: [],
  Argumento: [],
  Personajes: [],
  Locaciones: [],
  Investigación: [],
  Referencias: [],
  Producción: ['Desglose', 'Plan de rodaje', 'Presupuesto'],
};

export const folderName = (name: string) =>
  String(name)
    .replace(/[\\/\x00-\x1f]/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .trim()
    .slice(0, 80);

/** Ruta (relativa al almacenamiento de la app) de la Carpeta madre de un proyecto */
export const androidProjectRoot = (project: string) =>
  `GuionStudio/${folderName(project) || 'Sin título'}/Carpeta madre`;

const VERSION_RE = /^(.*?)(?:[ _-]+v(\d+)| \(v(\d+)\))$/i;

function splitVersion(stem: string): [string, number | null] {
  const m = VERSION_RE.exec(stem);
  if (!m || !m[1]) return [stem, null];
  return [m[1], Number(m[2] ?? m[3])];
}

function splitExt(name: string): [string, string] {
  const i = name.lastIndexOf('.');
  return i > 0 ? [name.slice(0, i), name.slice(i)] : [name, ''];
}

const join = (...parts: string[]) => parts.filter(Boolean).join('/');
const parentOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const baseName = (path: string) => path.split('/').pop() ?? '';

class AndroidFolder {
  constructor(
    private fs: FilesystemPlugin,
    private root: string
  ) {}

  private abs = (rel: string) => join(this.root, rel);

  inside(relative: string): string {
    const parts = String(relative || '')
      .split('/')
      .filter((p) => p && p !== '.');
    if (parts.some((p) => p === '..')) throw new Error('Ruta no permitida');
    return parts.join('/');
  }

  async exists(rel: string) {
    try {
      return await this.fs.stat({ path: this.abs(rel), directory: storageDir() });
    } catch {
      return null;
    }
  }

  async list(rel: string) {
    try {
      return (await this.fs.readdir({ path: this.abs(rel), directory: storageDir() })).files;
    } catch {
      return [];
    }
  }

  async mkdir(rel: string) {
    if (await this.exists(rel)) return;
    await this.fs.mkdir({ path: this.abs(rel), directory: storageDir(), recursive: true });
  }

  async write(rel: string, base64: string) {
    await this.fs.writeFile({ path: this.abs(rel), data: base64, directory: storageDir(), recursive: true });
  }

  /**
   * Cambia un archivo sin que pueda quedar a medias: lo nuevo se escribe aparte y el anterior
   * espera con otro nombre hasta que lo nuevo está en su sitio.
   */
  async replace(rel: string, base64: string) {
    const beside = (end: string) => join(parentOf(rel), `.${baseName(rel)}.${end}`);
    const [fresh, old] = [beside('tmp'), beside('previo')];
    await this.write(fresh, base64);
    const had = Boolean(await this.exists(rel));
    if (had) {
      if (await this.exists(old)) await this.remove(old);
      await this.move(rel, old);
    }
    try {
      await this.move(fresh, rel);
    } catch (error) {
      if (had) await this.move(old, rel);
      throw error;
    }
    if (had) await this.remove(old).catch(() => undefined);
  }

  /** Si la app se cerró entre los dos pasos de replace(), vuelve lo que había */
  async recover(folder: string) {
    for (const { name } of await this.list(folder)) {
      const target = /^\.(.+)\.previo$/.exec(name)?.[1];
      if (target && !(await this.exists(join(folder, target)))) await this.move(join(folder, name), join(folder, target));
    }
  }

  async read(rel: string) {
    return (await this.fs.readFile({ path: this.abs(rel), directory: storageDir() })).data;
  }

  async move(from: string, to: string) {
    await this.fs.rename({ from: this.abs(from), to: this.abs(to), directory: storageDir(), toDirectory: storageDir() });
  }

  async ensureStructure() {
    if (!(await this.exists(''))) await this.fs.mkdir({ path: this.root, directory: storageDir(), recursive: true });
    if (!(await this.exists(STRUCTURE_MARK))) {
      for (const [top, children] of Object.entries(PRODUCTION_FOLDERS)) {
        await this.mkdir(top);
        for (const child of children) await this.mkdir(join(top, child));
      }
      await this.write(STRUCTURE_MARK, '');
    }
    await this.mkdir('Referencias');
  }

  /** Números de versión de los demás archivos con el mismo nombre y extensión */
  async versions(folder: string, base: string, suffix: string, skip: string) {
    const found: number[] = [];
    for (const other of await this.list(folder)) {
      if (other.type !== 'file' || join(folder, other.name) === skip) continue;
      const [stem, ext] = splitExt(other.name);
      if (ext.toLowerCase() !== suffix.toLowerCase()) continue;
      const [name, number] = splitVersion(stem);
      if (number !== null && name.toLowerCase() === base.toLowerCase()) found.push(number);
    }
    return found;
  }

  async nextVersionPath(folder: string, base: string, suffix: string, skip: string) {
    let number = Math.max(0, ...(await this.versions(folder, base, suffix, skip))) + 1;
    while (await this.exists(join(folder, `${base}_v${number}${suffix}`))) number += 1;
    return join(folder, `${base}_v${number}${suffix}`);
  }

  /** Guarda sin sobrescribir: si el nombre ya existe, numera las versiones */
  async storeVersioned(folder: string, name: string, base64: string) {
    await this.mkdir(folder);
    let target = join(folder, name);
    const [base, suffix] = splitExt(name);
    if (await this.exists(target)) await this.move(target, await this.nextVersionPath(folder, base, suffix, target));
    if ((await this.versions(folder, base, suffix, target)).length)
      target = await this.nextVersionPath(folder, base, suffix, target);
    await this.write(target, base64);
    return target;
  }

  async renameFile(source: string, newName: string) {
    const name = folderName(newName);
    if (!name) throw new Error('Escribe un nombre');
    const folder = parentOf(source);
    const [, suffix] = splitExt(baseName(source));
    const target = join(folder, `${name}${suffix}`);
    if (target === source) return { notice: '', saved: source };
    if (!(await this.exists(target))) {
      await this.move(source, target);
      return { notice: '', saved: target };
    }
    // Ya hay un archivo con ese nombre: se diferencian por versión, sin sobrescribir
    const [base] = splitVersion(name);
    if (splitVersion(splitExt(baseName(target))[0])[1] === null)
      await this.move(target, await this.nextVersionPath(folder, base, suffix, source));
    const final = await this.nextVersionPath(folder, base, suffix, source);
    await this.move(source, final);
    return { notice: `Ya existía ese nombre: guardado como «${baseName(final)}»`, saved: final };
  }

  async assignVersion(source: string) {
    const folder = parentOf(source);
    const [stem, suffix] = splitExt(baseName(source));
    const [base, number] = splitVersion(stem);
    const others = await this.versions(folder, base, suffix, source);
    if (number !== null && number > Math.max(0, ...others))
      return { notice: `«${baseName(source)}» ya es la última versión`, saved: source };
    const target = await this.nextVersionPath(folder, base, suffix, source);
    await this.move(source, target);
    return { notice: `Guardado como «${baseName(target)}»`, saved: target };
  }

  async fileInfo(source: string, title: string, version: string, data: string | null) {
    let name = folderName(title);
    if (!name) throw new Error('Escribe un título');
    if (/^\d+$/.test(String(version))) name = `${splitVersion(name)[0]}_v${Number(version)}`;
    const [, suffix] = splitExt(baseName(source));
    const target = join(parentOf(source), `${name}${suffix}`);
    if (target !== source && (await this.exists(target)))
      throw new Error(`Ya existe «${baseName(target)}»: elige otro número de versión o título`);
    if (data !== null) await this.write(source, data);
    if (target !== source) await this.move(source, target);
    return target;
  }

  async reorder(folder: string, order: string[], contents: Record<string, string>) {
    const files = (await this.list(folder)).filter((f) => f.type === 'file' && !f.name.startsWith('.'));
    const names = files.map((f) => f.name);
    if ([...order].sort().join('\n') !== [...names].sort().join('\n') || new Set(order).size !== order.length)
      throw new Error('La carpeta ha cambiado mientras ordenabas: vuelve a intentarlo');
    const targets = order.map((name, i) => {
      const [stem, suffix] = splitExt(name);
      return [name, `${splitVersion(stem)[0]}_v${i + 1}${suffix}`] as const;
    });
    const finals = targets.map(([, t]) => t.toLowerCase());
    if (new Set(finals).size !== finals.length) throw new Error('Dos archivos acabarían con el mismo nombre');
    const all = (await this.list(folder)).map((f) => f.name.toLowerCase());
    const others = new Set(all.filter((n) => !order.some((o) => o.toLowerCase() === n)));
    const clash = targets.find(([, t]) => others.has(t.toLowerCase()));
    if (clash) throw new Error(`Ya existe «${clash[1]}» en esta carpeta`);
    for (const [name, data] of Object.entries(contents)) if (order.includes(name)) await this.write(join(folder, name), data);
    // En dos pasos, para que intercambiar números no pise ningún archivo
    const parked: [string, string, string][] = [];
    for (const [i, [source, target]] of targets.entries()) {
      if (source === target) continue;
      const holder = join(folder, `.gs-orden-${i}${splitExt(source)[1]}`);
      await this.move(join(folder, source), holder);
      parked.push([source, holder, target]);
    }
    for (const [, holder, target] of parked) await this.move(holder, join(folder, target));
    return Object.fromEntries(parked.map(([s, , t]) => [s, t]));
  }

  async remove(rel: string) {
    const info = await this.exists(rel);
    if (!info) throw new Error('El archivo ya no existe');
    if (info.type === 'directory') await this.fs.rmdir({ path: this.abs(rel), directory: storageDir(), recursive: true });
    else await this.fs.deleteFile({ path: this.abs(rel), directory: storageDir() });
  }

  async entries() {
    const out: FolderEntry[] = [];
    const walk = async (folder: string, depth: number) => {
      const children = (await this.list(folder)).filter((c) => !c.name.startsWith('.'));
      const key = (c: { name: string; type: string }) => {
        if (c.type === 'directory') return [0, 0, 0, c.name.toLowerCase()] as const;
        const n = splitVersion(splitExt(c.name)[0])[1];
        return [1, n === null ? 1 : 0, n ?? 0, c.name.toLowerCase()] as const;
      };
      children.sort((a, b) => {
        const ka = key(a);
        const kb = key(b);
        for (let i = 0; i < 4; i++) if (ka[i] !== kb[i]) return ka[i] < kb[i] ? -1 : 1;
        return 0;
      });
      for (const child of children) {
        if (out.length >= 3000) return;
        const path = join(folder, child.name);
        out.push({ path, dir: child.type === 'directory' });
        if (child.type === 'directory' && depth < 6) await walk(path, depth + 1);
      }
    };
    await walk('', 0);
    return out;
  }
}

/** Ruta absoluta de la Carpeta madre en el móvil (sin «file://») */
export async function androidRootPath(project: string): Promise<string> {
  const fs = androidFs();
  if (!fs) throw new Error('Falta el módulo de archivos del móvil');
  const { uri } = await fs.getUri({ path: androidProjectRoot(project), directory: storageDir() });
  return decodeURIComponent(uri.replace(/^file:\/\//, ''));
}

/** Copias de seguridad: junto a la Carpeta madre y fuera de ella (backups_request() en el PC) */
const BACKUP_RE = /^(?!\.)[\p{L}\p{N}_ .-]+\.gscopia$/u;

async function androidBackups(fs: FilesystemPlugin, request: Record<string, string>): Promise<Partial<FolderReply>> {
  const folder = new AndroidFolder(fs, join(parentOf(androidProjectRoot(request.project ?? '')), 'Copias de seguridad'));
  const extra: Partial<FolderReply> = {};
  if (request.action !== 'backup-list') {
    const name = request.name ?? '';
    if (!BACKUP_RE.test(name)) throw new Error('Nombre de copia no válido');
    if (request.action === 'backup-save') {
      await folder.replace(name, request.data ?? '');
    } else if (!(await folder.exists(name))) throw new Error('Esa copia ya no existe');
    else if (request.action === 'backup-read') extra.data = await folder.read(name);
    else if (request.action === 'backup-delete') await folder.remove(name);
    else throw new Error('Acción desconocida');
  }
  extra.backups = (await folder.list(''))
    .filter((f) => f.type === 'file' && BACKUP_RE.test(f.name))
    .map((f) => ({ name: f.name, size: f.size, mtime: Number(f.mtime) || 0 }));
  return extra;
}

/** Equivalente Android de folders_request() del lanzador de escritorio */
export async function androidFolderRequest(request: Record<string, string>): Promise<FolderReply> {
  const fs = androidFs();
  if (!fs) throw new Error('Falta el módulo de archivos del móvil');
  const project = request.project ?? '';
  await androidStorage();
  // Antes de crear nada: hacer una copia no debe dejar carpetas de producción
  if (request.action?.startsWith('backup-'))
    return { root: '', entries: [], notice: '', ...(await androidBackups(fs, request)) };
  const folder = new AndroidFolder(fs, androidProjectRoot(project));
  // Mirar si está un archivo no debe dejar carpetas de producción
  if (request.peek && !(await folder.exists(''))) throw new Error('El archivo ya no existe');
  await folder.ensureStructure();
  await folder.recover(parentOf(folder.inside(request.path ?? '')));
  const action = request.action;
  let notice = '';
  const extra: Partial<FolderReply> = {};

  if (action === 'create') {
    const name = folderName(request.name ?? '');
    if (!name) throw new Error('Escribe un nombre de carpeta');
    await folder.mkdir(join(folder.inside(request.parent ?? ''), name));
  } else if (action === 'export') {
    const zip = await JSZip.loadAsync(request.zip ?? '', { base64: true });
    let count = 0;
    for (const item of Object.values(zip.files)) {
      // La primera parte es la carpeta contenedora del ZIP
      const parts = item.name.split('/').slice(1).filter(Boolean).map(folderName);
      if (item.dir || !parts.length || !parts.every(Boolean)) continue;
      const target = folder.inside(parts.join('/'));
      await folder.storeVersioned(parentOf(target), baseName(target), await item.async('base64'));
      count += 1;
    }
    notice = `${count} archivos exportados`;
  } else if (action === 'open' || action === 'move') {
    throw new Error(ANDROID_FOLDER_NOTICE);
  } else if (['rename', 'version', 'read', 'info'].includes(action)) {
    const source = folder.inside(request.path ?? '');
    const info = await folder.exists(source);
    if (!info || info.type !== 'file') throw new Error('El archivo ya no existe');
    if (action === 'read') {
      if (source.toLowerCase().endsWith('.pdf')) throw new Error('Leer PDF no está disponible en el móvil');
      if (info.size > 20 * 1024 * 1024) throw new Error('El archivo es demasiado grande para abrirlo aquí');
      extra.data = (await fs.readFile({ path: join(androidProjectRoot(project), source), directory: storageDir() })).data;
      extra.mtime = Number(info.mtime) || 0;
    } else if (action === 'info') {
      extra.saved = await folder.fileInfo(source, request.title ?? '', request.version ?? '', request.data || null);
    } else {
      const done = action === 'rename' ? await folder.renameFile(source, request.name ?? '') : await folder.assignVersion(source);
      notice = done.notice;
      if (done.saved !== source) extra.saved = done.saved;
    }
  } else if (action === 'reorder') {
    const dir = folder.inside(request.folder ?? '');
    const renamed = await folder.reorder(dir, JSON.parse(request.order ?? '[]'), JSON.parse(request.contents ?? '{}'));
    const prefix = dir ? `${dir}/` : '';
    extra.renamed = Object.fromEntries(Object.entries(renamed).map(([o, n]) => [`${prefix}${o}`, `${prefix}${n}`]));
    notice = Object.keys(renamed).length ? 'Versiones numeradas según su posición' : '';
  } else if (action === 'delete') {
    const target = folder.inside(request.path ?? '');
    if (!target) throw new Error('La Carpeta madre no se puede borrar desde aquí');
    await folder.remove(target);
    notice = `«${baseName(target)}» se ha borrado`;
  } else if (action === 'save') {
    const name = folderName(request.name ?? '');
    if (!name) throw new Error('Falta el nombre del archivo');
    extra.saved = await folder.storeVersioned(folder.inside(request.folder ?? ''), name, request.data ?? '');
    extra.mtime = Number((await folder.exists(extra.saved))?.mtime) || 0;
  } else if (action === 'overwrite') {
    // Actualiza el archivo abierto en lugar de crear otra versión; si ha cambiado
    // desde que se abrió (la sincronización, otra app), no se pisa.
    const target = folder.inside(request.path ?? '');
    const info = target ? await folder.exists(target) : null;
    // «create»: archivo nuevo con ese nombre exacto, sin pisar otro que haya aparecido
    if (request.create && target ? info : !info || info.type !== 'file')
      throw new Error(request.create && info ? 'changed: el archivo ha cambiado desde que se abrió' : 'El archivo ya no existe');
    const expected = Number(request.mtime) || 0;
    if (info && expected && Math.abs((Number(info.mtime) || 0) - expected) > 2000)
      throw new Error('changed: el archivo ha cambiado desde que se abrió');
    await folder.replace(target, request.data ?? '');
    extra.saved = target;
    extra.mtime = Number((await folder.exists(target))?.mtime) || 0;
  }

  const root = await androidRootPath(project);
  return {
    root,
    entries: await folder.entries(),
    notice,
    media: androidFileSrc(`file://${root}`),
    ...extra,
  };
}

/** URL para ver en la app una foto o vídeo de la Carpeta madre del móvil */
export const androidMediaUrl = (root: string, path: string) =>
  androidFileSrc(`file://${[...root.split('/'), ...path.split('/')].map(encodeURIComponent).join('/')}`);
