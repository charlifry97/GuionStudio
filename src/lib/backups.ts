// Copias de seguridad: cuáles se hacen, cuáles se conservan y cuáles se borran solas.
// Viven junto a la Carpeta madre y fuera de ella, así que no se sincronizan.
import type { GuionProjectFile } from '../types/guion';
import { folderRequest, foldersBridge, fromBase64, toBase64 } from './folderBridge';

export const MAX_BACKUPS = 5;
const EXT = '.gscopia';
const KINDS = ['original', 'fichas', 'version', 'mezcla'] as const;

/**
 * original: el proyecto tal como estaba antes de la 4.0 · fichas: las últimas fichas
 * version: antes de abrir otra versión · mezcla: antes de juntar dos versiones
 */
export type BackupKind = (typeof KINDS)[number];

export interface Backup {
  v: 1;
  kind: BackupKind;
  at: number;
  /** De quién o de qué aparato viene */
  from: string;
  title: string;
  /** Hay una decisión pendiente sobre ella: no se borra sola */
  pinned?: boolean;
  project: GuionProjectFile;
  /** El archivo original, sin tocar */
  raw?: string;
}

export interface BackupInfo {
  name: string;
  kind: BackupKind;
  at: number;
  from: string;
  size: number;
  pinned: boolean;
}

export type BackupResult = 'saved' | 'same' | 'unavailable';

const encode = (text: string) => toBase64(text).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const decode = (text: string) =>
  new TextDecoder('utf-8', { fatal: true }).decode(fromBase64(text.replaceAll('-', '+').replaceAll('_', '/')));

/** Lo que se ve en la lista va en el nombre, para no tener que abrir cada copia */
export const backupName = (b: Backup): string =>
  `${b.at}.${b.kind}.${b.pinned ? 1 : 0}.${encode([...b.from].slice(0, 40).join(''))}${EXT}`;

export function parseBackupName(name: string, size: number): BackupInfo | null {
  const m = /^(\d+)\.([a-z]+)\.([01])\.([\w-]*)\.gscopia$/.exec(name);
  const kind = KINDS.find((k) => k === m?.[2]);
  if (!m || !kind) return null;
  try {
    return { name, kind, at: Number(m[1]), from: decode(m[4]), size, pinned: m[3] === '1' };
  } catch {
    return null;
  }
}

const newestFirst = (list: BackupInfo[]) => [...list].sort((a, b) => b.at - a.at);

export function backupsToDelete(list: BackupInfo[], max = MAX_BACKUPS): string[] {
  const free = newestFirst(list).filter((b) => !b.pinned);
  return [
    ...free.filter((b) => b.kind === 'fichas').slice(1),
    ...free.filter((b) => b.kind === 'version' || b.kind === 'mezcla').slice(max),
  ].map((b) => b.name);
}

export async function listBackups(title: string): Promise<BackupInfo[]> {
  if (!foldersBridge()) return [];
  const { backups = [] } = await folderRequest(title, 'backup-list');
  return newestFirst(backups.flatMap((b) => parseBackupName(b.name, b.size) ?? []));
}

// Las copias están en la carpeta del título que tenía el proyecto: se recuerdan los anteriores
const TITLES_KEY = 'guionstudio.titles.v1';
function readTitles(): Record<string, string[]> {
  try {
    return (JSON.parse(localStorage.getItem(TITLES_KEY) ?? '{}') ?? {}) as Record<string, string[]>;
  } catch {
    return {};
  }
}

export function rememberTitle(projectId: string, title: string): void {
  if (!title.trim()) return;
  const all = readTitles();
  all[projectId] = [title, ...(all[projectId] ?? []).filter((x) => x !== title)].slice(0, 5);
  try {
    localStorage.setItem(TITLES_KEY, JSON.stringify(all));
  } catch {
    // Sin sitio en el almacenamiento: las copias siguen en su carpeta
  }
}

/** El título actual y los que tuvo antes */
export const titlesOf = (projectId: string, title: string): string[] => [
  ...new Set([title, ...(readTitles()[projectId] ?? [])]),
];

export async function listAllBackups(titles: string[]): Promise<(BackupInfo & { title: string })[]> {
  const lists = await Promise.all(
    titles.map(async (title, i) => {
      // Si falla la carpeta de un título antiguo, se enseñan las demás
      const list = await (i ? listBackups(title).catch(() => []) : listBackups(title));
      return list.map((b) => ({ ...b, title }));
    })
  );
  return lists.flat().sort((a, b) => b.at - a.at);
}

export async function readBackup(title: string, name: string): Promise<Backup> {
  const { data } = await folderRequest(title, 'backup-read', { name });
  try {
    const backup = JSON.parse(new TextDecoder().decode(fromBase64(data ?? ''))) as Backup;
    if (typeof backup.project?.content !== 'string') throw new Error();
    return backup;
  } catch {
    throw new Error('Esta copia está dañada y no se puede abrir');
  }
}

export async function deleteBackup(title: string, name: string): Promise<void> {
  await folderRequest(title, 'backup-delete', { name });
}

const contentOf = (b: Pick<Backup, 'project' | 'raw' | 'pinned'>) =>
  b.raw ?? JSON.stringify([Boolean(b.pinned), b.project]);

async function save(title: string, b: Omit<Backup, 'v' | 'at' | 'title'>): Promise<BackupResult> {
  const list = await listBackups(title);
  // De los originales se miran todos; de las demás, solo la última
  const alike = list.filter((x) => x.kind === b.kind).slice(0, b.kind === 'original' ? undefined : 1);
  for (const info of alike) {
    const old = await readBackup(title, info.name).catch(() => null);
    if (old && contentOf(old) === contentOf(b)) return 'same';
  }
  const at = Math.max(Date.now(), (list[0]?.at ?? 0) + 1);
  const backup: Backup = { ...b, v: 1, at, title };
  const name = backupName(backup);
  const data = toBase64(JSON.stringify(backup));
  await folderRequest(title, 'backup-save', { name, data });
  // La nueva ya está a salvo: si no se puede borrar una antigua, se intentará la próxima vez
  const all = [...list, { name, kind: b.kind, at, from: b.from, size: data.length, pinned: Boolean(b.pinned) }];
  for (const old of backupsToDelete(all)) await deleteBackup(title, old).catch(() => undefined);
  return 'saved';
}

let queue: Promise<unknown> = Promise.resolve();

/** Hace una copia, si hay algo nuevo que guardar. Si no se puede escribir, lanza un error */
export function saveBackup(title: string, b: Omit<Backup, 'v' | 'at' | 'title'>): Promise<BackupResult> {
  if (!foldersBridge()) return Promise.resolve('unavailable');
  const job = queue.then(() => save(title, b));
  queue = job.catch(() => undefined);
  return job;
}
