// El proyecto completo (.guion) dentro de la Carpeta madre: un solo archivo que se
// actualiza, sin versiones numeradas y sin pisar nada que no se haya copiado antes.
import type { GuionProjectFile, PlacedCard, ProjectDocument, SceneCards, UnplacedCard } from '../types/guion';
import { listBackups, readBackup, saveBackup, type BackupResult } from './backups';
import { folderRequest, fromBase64, toBase64 } from './folderBridge';
import { loadIdentity } from './lanBase';
import { mergeProjects, projectHash, sameId, sameProject, sameWork, type MergeResult } from './merge';
import { safeFileStem } from './parser';
import { followEdit, hasData, hasUserWork, readCards } from './sceneCards';
import { signOwn } from './profile';
import { parseImportedFile, plainProject } from './storage';

export const projectFileName = (title: string) => `${safeFileStem(title) || 'Proyecto'}.guion`;

/** ¿Es el archivo que se guarda solo, en la raíz de una Carpeta madre? */
export const isProjectPath = (path: string, title: string) =>
  path.split(/[\\/]/).slice(-2).join('/') === `Carpeta madre/${projectFileName(title)}`;

/** Lo último que este programa leyó o escribió en cada archivo; `fresh`: aún no ha escrito en él */
const known = new Map<string, { raw: string; fresh: boolean }>();
const linked = new Set<string>();
const keyOf = (id: string, title: string) => `${id}\n${title}`;

export function rememberProjectFile(id: string, title: string, raw: string, fresh = false): void {
  known.set(keyOf(id, title), { raw, fresh });
  linked.add(id);
  const project = readProject(raw, projectFileName(title));
  if (project) rememberHash(keyOf(id, title), projectHash(project));
}

// Al reabrir el programa ya no se tiene el texto de la última vez, pero sí su huella: con
// ella se sabe si solo ha cambiado lo del disco, sin preguntar de más
const HASHES_KEY = 'guionstudio.files.v1';
function readHashes(): Record<string, string> {
  try {
    return (JSON.parse(localStorage.getItem(HASHES_KEY) ?? '{}') ?? {}) as Record<string, string>;
  } catch {
    return {};
  }
}
function rememberHash(key: string, hash: string): void {
  const all = readHashes();
  if (all[key] === hash) return;
  delete all[key];
  all[key] = hash;
  try {
    localStorage.setItem(HASHES_KEY, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-200))));
  } catch {
    // Sin sitio: la próxima vez se preguntará lo que sea distinto
  }
}

/**
 * Un proyecto abierto desde Recientes: si su Carpeta madre ya tiene su archivo, se une a él
 * para guardarse allí y recibir lo que llegue. No crea ninguna carpeta. `newer`: se sabe que
 * lo abierto va después de lo último guardado (una sesión recuperada).
 */
export async function linkExisting(project: GuionProjectFile, { newer = false } = {}): Promise<boolean> {
  const id = project.project_id;
  if (!id) return false;
  if (linked.has(id)) return true;
  const path = projectFileName(project.title);
  const disk = await readDisk(project.title, path, true).catch(() => null);
  const theirs = disk && readProject(disk.raw, path);
  if (!disk || !theirs || !sameId(theirs, project)) return false;
  const untouched = newer && projectHash(theirs) === readHashes()[keyOf(id, project.title)];
  if (untouched || sameProject(theirs, project)) rememberProjectFile(id, project.title, disk.raw, untouched);
  linked.add(id);
  return true;
}
/** ¿Se guarda ya este proyecto en su Carpeta madre? */
export const isLinked = (id: string) => linked.has(id);
// Al juntar, lo abierto tarda un instante en recibirlo. Hasta entonces, lo que se guarde sale
// de lo de antes: se compara con aquello y no con lo juntado, que lo pisaría.
const turns = new Map<string, { n: number; before: GuionProjectFile }>();
/** Cuántas mezclas lleva el archivo de este proyecto en esta sesión */
export const currentTurn = (id: string): number => turns.get(id)?.n ?? 0;

export const knownRaw = (id: string, title: string) => known.get(keyOf(id, title))?.raw;
/** Como si el programa se acabara de abrir */
export function forgetProjectFiles(): void {
  known.clear();
  turns.clear();
  linked.clear();
}

export type WriteResult =
  /** `replaced`: había otra versión, llegada de fuera, y se ha guardado una copia de ella */
  | { state: 'same' | 'saved'; created: boolean; replaced: boolean }
  /** El archivo había cambiado fuera: `project` es lo de los dos, y ya está en disco */
  | ({ state: 'merged'; /** Número de esta mezcla: el documento lo apunta al recibirla */ turn: number } & MergeResult)
  /** En disco hay fichas con trabajo y aquí no: no se ha escrito nada */
  | { state: 'lost-cards'; previous: GuionProjectFile };

const cardsOf = (p: GuionProjectFile): SceneCards => readCards(p.cards, p.content);
const worked = (p: GuionProjectFile) => hasUserWork(cardsOf(p));

export function readProject(raw: string, name: string): GuionProjectFile | null {
  try {
    const { project, isProject } = parseImportedFile(raw, name);
    return isProject ? project : null;
  } catch {
    return null;
  }
}

async function readDisk(title: string, path: string, peek = false): Promise<{ raw: string; mtime: number } | null> {
  try {
    const { data, mtime } = await folderRequest(title, 'read', { path, ...(peek ? { peek: '1' } : {}) });
    return { raw: new TextDecoder().decode(fromBase64(data ?? '')), mtime: mtime ?? 0 };
  } catch (e) {
    // Solo si no existe se crea; con cualquier otro fallo no se toca nada
    if (String(e).includes('ya no existe')) return null;
    throw e;
  }
}

export interface WriteOptions {
  /** La persona ha elegido seguir sin las fichas que hay en disco */
  withoutCards?: boolean;
  /** `mergeTurn` del documento: hasta qué mezcla tiene incorporada */
  turn?: number;
  /** El proyecto llegó sin identificador: el de disco puede ser el suyo */
  unidentified?: boolean;
  /** Solo crear el archivo: si ya existe, se deja como está */
  onlyNew?: boolean;
}

/** Junta lo abierto con lo que ha llegado al disco, y lo guarda */
async function join(
  project: GuionProjectFile,
  base: GuionProjectFile | null,
  theirs: GuionProjectFile,
  disk: { raw: string; mtime: number }
): Promise<WriteResult> {
  const { title } = project;
  const id = project.project_id ?? '';
  const path = projectFileName(title);
  const me = loadIdentity().device || 'Este equipo';
  // Si lo trajo una sincronización, el archivo dice de quién
  const { last_merge: last } = theirs;
  const news = last && JSON.stringify(last) !== JSON.stringify(base?.last_merge);
  const who = (news && [last.a.from, last.b.from].find((x) => x !== me)) || 'Carpeta madre';
  const result = mergeProjects(base, project, theirs, { a: { from: me, at: Date.now() }, b: { from: who, at: disk.mtime } });
  const changed = (p: GuionProjectFile) => !base || !sameProject(base, p);
  if (changed(project) && changed(theirs)) await saveBackup(title, { kind: 'mezcla', from: me, project });
  let raw = disk.raw;
  if (!sameProject(result.project, theirs)) {
    raw = JSON.stringify(await signOwn(result.project), null, 2);
    await folderRequest(title, 'overwrite', { path, data: toBase64(raw), mtime: String(disk.mtime) });
  }
  const ids = [...new Set([id, result.project.project_id ?? id])];
  const turn = Math.max(...ids.map(currentTurn)) + 1;
  for (const x of ids) {
    rememberProjectFile(x, title, raw);
    turns.set(x, { n: turn, before: project });
  }
  return { state: 'merged', ...result, turn };
}

async function write(project: GuionProjectFile, options: WriteOptions): Promise<WriteResult> {
  const title = project.title;
  const id = project.project_id ?? '';
  const path = projectFileName(title);
  const text = JSON.stringify(project, null, 2);
  const mine = known.get(keyOf(id, title));
  const disk = await readDisk(title, path);
  if (disk && options.onlyNew) return { state: 'same', created: false, replaced: false };
  if (disk && plainProject(disk.raw) === text) {
    rememberProjectFile(id, title, disk.raw, !mine);
    return { state: 'same', created: false, replaced: false };
  }
  const theirs = disk && readProject(disk.raw, path);
  const last = mine ? undefined : readHashes()[keyOf(id, title)];
  // Aún no ha recibido la última mezcla: parte de lo de antes
  const late = turns.get(id);
  if (disk && theirs && late && options.turn !== undefined && options.turn < late.n) {
    if (sameProject(project, late.before)) return { state: 'same', created: false, replaced: false };
    return join(project, late.before, theirs, disk);
  }
  const foreign = disk !== null && disk.raw !== mine?.raw;
  // Tras reabrir el programa: si lo de aquí es lo último que se guardó, solo ha cambiado el disco
  const shared = mine ? readProject(mine.raw, path) : last && projectHash(project) === last ? project : null;
  if (disk && !foreign && shared && sameProject(shared, project)) return { state: 'same', created: false, replaced: false };
  if (disk && foreign) {
    // Lo guardó la 3.3 si no lleva identificador: es el mismo si ya lo conocíamos
    if (theirs && (sameId(theirs, project) || (!theirs.project_id && (shared || last || sameWork(theirs, project))))) return join(project, shared, theirs, disk);
  }
  let replaced = false;
  // Se copia lo que no ha escrito este programa y, una vez por sesión, lo que se abrió
  if (disk && (foreign || mine?.fresh)) {
    const previous = readProject(disk.raw, path);
    const related = previous?.project_id === id || options.unidentified;
    if (foreign && previous && related && !options.withoutCards && worked(previous) && !worked(project))
      return { state: 'lost-cards', previous };
    await saveBackup(title, {
      kind: previous?.project_id ? 'version' : 'original',
      from: '',
      project: previous ?? project,
      ...(previous?.project_id ? {} : { raw: disk.raw }),
    });
    replaced = foreign && Boolean(previous?.project_id);
  }
  // Se deshizo una mezcla: lo juntado sigue en su copia aunque el archivo vuelva atrás
  if (disk && !foreign && shared && project.undone_merge && project.undone_merge !== shared.undone_merge)
    await saveBackup(title, { kind: 'mezcla', from: loadIdentity().device || 'Este equipo', project: shared });
  const raw = JSON.stringify(await signOwn(project), null, 2);
  await folderRequest(title, 'overwrite', {
    path,
    data: toBase64(raw),
    ...(disk ? { mtime: String(disk.mtime) } : { create: '1' }),
  });
  rememberProjectFile(id, title, raw);
  if (worked(project)) {
    // El proyecto ya está guardado: esta copia es una red más y su fallo no lo invalida
    await saveBackup(title, { kind: 'fichas', from: '', project }).catch((e) => console.info('Sin copia de fichas:', e));
  }
  return { state: 'saved', created: !disk, replaced };
}

/**
 * Antes de guardar en un archivo abierto por su sitio: ¿lo ha cambiado otro programa desde que
 * se leyó (`last`)? `null`: no. `other`: ahora hay otra cosa, y no se debe pisar.
 */
export function joinOpened(last: string | undefined, disk: string, project: GuionProjectFile, name: string): MergeResult | 'other' | null {
  if (last === undefined || disk === last || plainProject(disk) === JSON.stringify(project, null, 2)) return null;
  const [theirs, base] = [readProject(disk, name), readProject(last, name)];
  if (!theirs || !(sameId(theirs, project) || (!theirs.project_id && sameWork(theirs, project)))) return 'other';
  // Guardado de otra forma, pero dice lo mismo
  if (base && sameProject(base, theirs)) return null;
  const now = Date.now();
  return mergeProjects(base, project, theirs, { a: { from: loadIdentity().device || 'Este equipo', at: now }, b: { from: name, at: now } });
}

/** La app guarda aquí cómo escribir ya lo que esté abierto: se usa antes de sincronizar */
export const openProjects = { flush: async (): Promise<void> => undefined };

let queue: Promise<unknown> = Promise.resolve();

/** Guarda el proyecto en la raíz de su Carpeta madre. Las escrituras van de una en una */
export function writeProjectFile(project: GuionProjectFile, options: WriteOptions = {}): Promise<WriteResult> {
  const job = queue.then(() => write(project, options));
  queue = job.catch(() => undefined);
  return job;
}

/** Guarda tal cual un proyecto anterior a la 4.0, antes de tocarlo */
export const backupOriginal = async (title: string, raw: string): Promise<BackupResult> =>
  saveBackup(title, { kind: 'original', from: '', project: parseImportedFile(raw, 'x.guion').project, raw });

/** Las últimas fichas guardadas de este proyecto, si él las ha perdido */
export async function findLostCards(project: GuionProjectFile, title: string): Promise<GuionProjectFile | null> {
  if (worked(project)) return null;
  const last = (await listBackups(title)).find((b) => b.kind === 'fichas');
  if (!last) return null;
  const previous = (await readBackup(title, last.name)).project;
  return previous.project_id !== project.project_id && worked(previous) ? previous : null;
}

/** Devuelve al documento las fichas de `previous`, cada una con su escena */
export function recoverCards(doc: ProjectDocument, previous: GuionProjectFile): ProjectDocument {
  const old = cardsOf(previous);
  const found = followEdit(old, previous.content, doc.content, previous.highlights.ranges, 'replace');
  // Cada ficha nueva del documento pasa a ser la recuperada de esa misma escena, también en Deshacer
  const ids = new Map<string, string>();
  for (const card of doc.cards.placed) {
    const match = found.placed.find((c) => c.offset === card.offset);
    if (match) ids.set(card.id, match.id);
  }
  const used = new Set(ids.values());
  const lost = found.unplaced.filter((u) => !used.has(u.id));
  const rename = <C extends { id: string }>(list: C[]) => list.map((c) => ({ ...c, id: ids.get(c.id) ?? c.id }));
  const both = <T extends { placed: PlacedCard[]; unplaced: UnplacedCard[] }>(x: T): T => ({
    ...x,
    placed: rename(x.placed),
    unplaced: [...rename(x.unplaced), ...lost],
  });
  const data = { ...found.data };
  for (const [id, own] of Object.entries(doc.cards.data)) {
    if (!hasData(own)) continue;
    const to = ids.get(id) ?? id;
    data[to] = { ...data[to], ...own };
  }
  return {
    ...doc,
    projectId: previous.project_id ?? doc.projectId,
    unidentified: false,
    cards: { ...both(doc.cards), data },
    undoStack: doc.undoStack.map(both),
    redoStack: doc.redoStack.map(both),
    modified: true,
  };
}
