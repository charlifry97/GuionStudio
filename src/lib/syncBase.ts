// Cómo estaba cada cosa la última vez que este móvil se sincronizó con un PC. Con eso se
// sabe quién ha cambiado qué, sin mirar las fechas. Se guarda en el móvil, junto a las
// copias de seguridad: fuera de la Carpeta madre, así que no viaja ni sale en las listas.
import type { GuionProjectFile } from '../types/guion';
import { androidFs } from './androidBridge';
import { androidProjectRoot, storageDir } from './androidFolders';
import { fromBase64, toBase64 } from './folderBridge';

export interface SyncState {
  v: 1;
  /** Con qué proyecto del PC se sincronizó */
  remote: string;
  /** Huella que tenía cada archivo cuando los dos eran iguales */
  files: Record<string, string>;
  /** El proyecto (.guion) tal como quedó en los dos */
  projects: Record<string, string>;
}
export interface RecentsState {
  v: 1;
  recent: Record<string, GuionProjectFile>;
  /** Lo último que se le mandó: vale cuando el PC demuestra que se lo ha quedado */
  sent?: { stamp: string; recent: Record<string, GuionProjectFile> };
}

const safe = (id: string) => id.replace(/[^\w-]/g, '') || 'pc';
const statePath = (project: string, pc: string) =>
  `${androidProjectRoot(project).replace(/\/Carpeta madre$/, '')}/Copias de seguridad/.sincronizado.${safe(pc)}.json`;
const recentsPath = (pc: string) => `GuionStudio/.sincronizado.${safe(pc)}.json`;

async function read(path: string): Promise<Record<string, unknown> | null> {
  try {
    const { data } = await androidFs()!.readFile({ path, directory: storageDir() });
    const value = JSON.parse(new TextDecoder().decode(fromBase64(data))) as Record<string, unknown> | null;
    return value?.v === 1 ? value : null;
  } catch {
    // No existe o está dañado: es como si fuera la primera vez, y se pregunta
    return null;
  }
}

async function write(path: string, value: unknown): Promise<void> {
  const fs = androidFs()!;
  const directory = storageDir();
  await fs.writeFile({ path: `${path}.tmp`, data: toBase64(JSON.stringify(value)), directory, recursive: true });
  await fs.deleteFile({ path, directory }).catch(() => {});
  await fs.rename({ from: `${path}.tmp`, to: path, directory, toDirectory: directory });
}

const texts = (v: unknown): Record<string, string> =>
  Object.fromEntries(Object.entries(v && typeof v === 'object' ? v : {}).filter((e): e is [string, string] => typeof e[1] === 'string'));

export async function readSyncState(project: string, pc: string, remote: string): Promise<SyncState> {
  const saved = await read(statePath(project, pc));
  if (saved?.remote !== remote) return { v: 1, remote, files: {}, projects: {} };
  return { v: 1, remote, files: texts(saved.files), projects: texts(saved.projects) };
}
export const writeSyncState = (project: string, pc: string, state: SyncState) => write(statePath(project, pc), state);

/** Los recientes tal como quedaron en los dos. `pc`: lo que tiene ahora el PC */
export async function readRecentsState(
  id: string,
  pc: { stamps: string[]; has: (name: string, project: GuionProjectFile) => boolean }
): Promise<Record<string, GuionProjectFile>> {
  const saved = (await read(recentsPath(id))) as unknown as RecentsState | null;
  const valid = (x: unknown) =>
    Object.fromEntries(Object.entries((x ?? {}) as Record<string, GuionProjectFile>).filter(([, p]) => typeof p?.content === 'string'));
  const { stamp, recent } = saved?.sent ?? {};
  const took = typeof stamp === 'string' && pc.stamps.includes(stamp);
  // Un PC anterior no lo confirma: se mira proyecto por proyecto si tiene lo que se le mandó
  const arrived = Object.entries(valid(recent)).filter(([name, p]) => took || pc.has(name, p));
  return { ...valid(saved?.recent), ...Object.fromEntries(arrived) };
}
export const writeRecentsState = (id: string, state: Omit<RecentsState, 'v'>) => write(recentsPath(id), { v: 1, ...state } satisfies RecentsState);
