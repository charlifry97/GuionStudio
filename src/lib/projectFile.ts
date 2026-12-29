// El proyecto completo (.guion) dentro de la Carpeta madre: un solo archivo que se
// actualiza, sin versiones numeradas y sin pisar nada que no se haya copiado antes.
import type { GuionProjectFile, PlacedCard, ProjectDocument, SceneCards, UnplacedCard } from '../types/guion';
import { listBackups, readBackup, saveBackup, type BackupResult } from './backups';
import { folderRequest, fromBase64, toBase64 } from './folderBridge';
import { safeFileStem } from './parser';
import { followEdit, hasData, hasUserWork, readCards } from './sceneCards';
import { parseImportedFile } from './storage';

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
}
/** ¿Se guarda ya este proyecto en su Carpeta madre? */
export const isLinked = (id: string) => linked.has(id);
export const knownRaw = (id: string, title: string) => known.get(keyOf(id, title))?.raw;
/** Como si el programa se acabara de abrir */
export function forgetProjectFiles(): void {
  known.clear();
  linked.clear();
}

export type WriteResult =
  /** `replaced`: había otra versión, llegada de fuera, y se ha guardado una copia de ella */
  | { state: 'same' | 'saved'; created: boolean; replaced: boolean }
  /** En disco hay fichas con trabajo y aquí no: no se ha escrito nada */
  | { state: 'lost-cards'; previous: GuionProjectFile };

const cardsOf = (p: GuionProjectFile): SceneCards => readCards(p.cards, p.content);
const worked = (p: GuionProjectFile) => hasUserWork(cardsOf(p));

function readProject(raw: string, name: string): GuionProjectFile | null {
  try {
    const { project, isProject } = parseImportedFile(raw, name);
    return isProject ? project : null;
  } catch {
    return null;
  }
}

async function readDisk(title: string, path: string): Promise<{ raw: string; mtime: number } | null> {
  try {
    const { data, mtime } = await folderRequest(title, 'read', { path });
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
  /** El proyecto llegó sin identificador: el de disco puede ser el suyo */
  unidentified?: boolean;
  /** Solo crear el archivo: si ya existe, se deja como está */
  onlyNew?: boolean;
}

async function write(project: GuionProjectFile, options: WriteOptions): Promise<WriteResult> {
  const title = project.title;
  const id = project.project_id ?? '';
  const path = projectFileName(title);
  const text = JSON.stringify(project, null, 2);
  const mine = known.get(keyOf(id, title));
  if (mine?.raw === text) return { state: 'same', created: false, replaced: false };

  const disk = await readDisk(title, path);
  if (disk && options.onlyNew) return { state: 'same', created: false, replaced: false };
  if (disk?.raw === text) {
    rememberProjectFile(id, title, text, !mine);
    return { state: 'same', created: false, replaced: false };
  }
  const foreign = disk !== null && disk.raw !== mine?.raw;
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
  await folderRequest(title, 'overwrite', {
    path,
    data: toBase64(text),
    ...(disk ? { mtime: String(disk.mtime) } : { create: '1' }),
  });
  rememberProjectFile(id, title, text);
  if (worked(project)) {
    // El proyecto ya está guardado: esta copia es una red más y su fallo no lo invalida
    await saveBackup(title, { kind: 'fichas', from: '', project }).catch((e) => console.info('Sin copia de fichas:', e));
  }
  return { state: 'saved', created: !disk, replaced };
}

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
