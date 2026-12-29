// El proyecto completo (.guion) dentro de la Carpeta madre: un solo archivo que se
// actualiza, sin versiones numeradas y sin pisar nada que no se haya copiado antes.
import type { GuionProjectFile, PlacedCard, ProjectDocument, SceneCards, UnplacedCard } from '../types/guion';
import { listBackups, readBackup, saveBackup, type BackupResult } from './backups';
import { folderRequest, fromBase64, toBase64 } from './folderBridge';
import { safeFileStem } from './parser';
import { followEdit, hasData, hasUserWork, readCards } from './sceneCards';
import { parseImportedFile } from './storage';

export const projectFileName = (title: string) => `${safeFileStem(title) || 'Proyecto'}.guion`;

/** Lo último que este programa leyó o escribió en el archivo */
export interface ProjectLink {
  title: string;
  path: string;
  mtime: number;
  saved: string;
}

export type WriteResult =
  | { state: 'same' | 'saved'; link: ProjectLink }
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
  /** Solo crear el archivo: si ya existe, se deja como está */
  onlyNew?: boolean;
}

async function write(
  project: GuionProjectFile,
  link: ProjectLink | null,
  { withoutCards, onlyNew }: WriteOptions
): Promise<WriteResult> {
  const title = project.title;
  const path = projectFileName(title);
  const text = JSON.stringify(project, null, 2);
  const mine = link?.title === title && link.path === path ? link : null;
  if (mine?.saved === text) return { state: 'same', link: mine };

  const disk = await readDisk(title, path);
  if (disk && (onlyNew || disk.raw === text))
    return { state: 'same', link: { title, path, mtime: disk.mtime, saved: disk.raw } };
  if (disk && disk.raw !== mine?.saved) {
    // Lo que hay no lo ha escrito este documento: antes de cambiarlo se guarda una copia
    const previous = readProject(disk.raw, path);
    if (previous && !withoutCards && worked(previous) && !worked(project)) return { state: 'lost-cards', previous };
    await saveBackup(title, {
      kind: previous?.project_id ? 'version' : 'original',
      from: '',
      project: previous ?? project,
      ...(previous?.project_id ? {} : { raw: disk.raw }),
    });
  }
  const reply = await folderRequest(title, 'overwrite', {
    path,
    data: toBase64(text),
    ...(disk ? { mtime: String(disk.mtime) } : { create: '1' }),
  });
  if (worked(project)) {
    // El proyecto ya está guardado: esta copia es una red más y su fallo no lo invalida
    await saveBackup(title, { kind: 'fichas', from: '', project }).catch((e) => console.info('Sin copia de fichas:', e));
  }
  return { state: 'saved', link: { title, path, mtime: reply.mtime ?? 0, saved: text } };
}

let queue: Promise<unknown> = Promise.resolve();

/** Guarda el proyecto en la raíz de su Carpeta madre. Las escrituras van de una en una */
export function writeProjectFile(
  project: GuionProjectFile,
  link: ProjectLink | null,
  options: WriteOptions = {}
): Promise<WriteResult> {
  const job = queue.then(() => write(project, link, options));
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
    cards: { ...both(doc.cards), data },
    undoStack: doc.undoStack.map(both),
    redoStack: doc.redoStack.map(both),
    modified: true,
  };
}
