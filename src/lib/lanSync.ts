// Sincronización LAN entre GuionStudio para Android (cliente) y GuionStudio
// de escritorio (servidor en gnome/guionstudio.py, puerto LAN_PORT).
// El móvil crea el punto de acceso wifi, el PC se conecta a él y el móvil
// busca al PC en esa red. La total junta lo que ha cambiado en los dos comparándolo con
// la última vez (syncBase.ts); lo dudoso se pregunta y nunca se elige por la fecha.
import { androidFs, androidLan, isIOSApp, type LanHost, type LanManifest } from './androidBridge';
import { androidFolderRequest, androidProjectRoot, androidRootPath, androidStorage, storageDir } from './androidFolders';
import { saveBackup } from './backups';
import { buildWorkspaceFile, sectionForPath } from './exporters';
import { folderRequest, fromBase64, toBase64 } from './folderBridge';
import { readDocument } from './importers';
import { mergeProjects, sameId, sameProject, sameText, sameWork, type MergeResult } from './merge';
import { newId } from './sceneCards';
import { projectFileName, readProject } from './projectFile';
import { readRecentsState, readSyncState, writeRecentsState, writeSyncState, type SyncState } from './syncBase';
import type { ExportFormat, GuionProjectFile } from '../types/guion';
import { loadIdentity, mergeBase, mergeIncoming, planBase, readBase, writeBase, type Base, type BaseChange, type BasePlan, type Identity } from './lanBase';

export const LAN_PORT = 47831;
const PAIRS_KEY = 'guionstudio.lan.v1';

/** «total»: en las dos direcciones, juntando lo de los dos */
export type Direction = 'movil-pc' | 'pc-movil' | 'total';
/** Dirección de una copia concreta (la total se reparte en estas dos) */
export type OneWay = 'movil-pc' | 'pc-movil';
export type PcLink = { ip: string; id: string; name: string; token: string; author?: string; lan?: number };

export type SyncPlan = {
  direction: OneWay;
  remoteProject: string;
  localProject: string;
  localRoot: string;
  /** `replaces`: huella de lo que hay en el PC; si ya no es esa, no se pisa */
  copy: { path: string; size: number; isNew: boolean; sha1: string; replaces?: string; /** Hacia el móvil: lo que había al comparar ('' si nada) */ was?: string }[];
  mkdirs: string[];
  remove: { path: string; dir: boolean }[];
  same: number;
  /** Proyectos (.guion) que se juntan */
  merges?: ProjectMerge[];
  /** Final Draft, Word… que salen del proyecto: se rehacen con lo juntado */
  remade?: { path: string; pcSha: string }[];
  /** Cambiados de nombre en el otro equipo */
  renames?: { from: string; to: string; sha1: string }[];
  conflicts?: FileConflict[];
  /** Huella de lo que ya es igual en los dos */
  known?: Record<string, string>;
};

export type ProjectMerge = {
  path: string;
  phoneRaw: string;
  pcRaw: string;
  pcSha: string;
  raw: string;
  phone: GuionProjectFile;
  pc: GuionProjectFile;
  /** Han cambiado los dos: antes de juntarlos se guarda una copia de cada uno */
  both: boolean;
  result: MergeResult;
};
type FileInfo = { size: number; mtime: number; sha1: string };
/** Distinto en los dos equipos, y no se puede juntar */
export type FileConflict = {
  key: string;
  path: string;
  pc: FileInfo;
  phone: FileInfo;
  reason?: 'otro-proyecto' | 'danado';
};
export type FileChoice = 'pc' | 'movil' | 'los-dos' | 'despues';
/** Lo que ha pasado con cada proyecto, para el resumen */
export type MergedProject = { project: string; fromPhone: number; fromPc: number; pending: number };

// ── Escritorio: el servidor del lanzador ──
export type LanEvent = {
  n: number;
  text: string;
  kind: 'info' | 'ok' | 'error' | 'fin' | 'file' | 'start' | 'old';
  /** Archivo copiado (relativo a la Carpeta madre) */
  path?: string;
  /** Hacia dónde va: «pc» o «movil» */
  to?: 'pc' | 'movil';
  total?: number;
  device?: string;
  author?: string;
};
/** Transferencia real en curso: qué archivo, cuántos bytes han pasado y cuántos quedan */
export type Transfer = {
  to: 'pc' | 'movil';
  path: string;
  bytes: number;
  size: number;
  count: number;
  total: number;
  doneBytes: number;
  totalBytes: number;
  active: boolean;
};

export type LanStatus = {
  transfer?: Transfer | null;
  identity: Identity;
  incomingBase: boolean;
  running: boolean;
  code: string;
  port: number;
  addresses: string[];
  events: LanEvent[];
  paired: string[];
  name: string;
};

/** Lo que se le dio al móvil: si algo cambia aquí mientras tanto, no se pierde */
let servedBase: Base | null = null;

export async function desktopLan(
  action: 'lan-start' | 'lan-stop' | 'lan-status' | 'lan-forget' | 'lan-identity',
  after = 0,
  identity?: Identity
): Promise<LanStatus> {
  if (action === 'lan-start') servedBase = readBase();
  const reply = (await folderRequest('', action, {
    after: String(after),
    ...(identity ? { identity: JSON.stringify(identity) } : {}),
    // Al abrir, el PC recibe su base para servirla al móvil
    ...(action === 'lan-start' ? { base: JSON.stringify(servedBase) } : {}),
  })) as unknown as Partial<LanStatus> | null;
  // Un lanzador sin sincronización (2.37 o anterior) contesta con la lista de carpetas
  if (!reply || typeof reply.running !== 'boolean')
    throw new Error(
      'Este GuionStudio de escritorio no tiene la Sincronización LAN: instala la versión 2.38.0 o posterior y vuelve a abrirlo.'
    );
  return {
    running: reply.running,
    code: String(reply.code ?? ''),
    port: Number(reply.port ?? LAN_PORT),
    addresses: Array.isArray(reply.addresses) ? reply.addresses : [],
    events: Array.isArray(reply.events) ? reply.events : [],
    paired: Array.isArray(reply.paired) ? reply.paired : [],
    name: String(reply.name ?? ''),
    identity: {
      device: String(reply.identity?.device ?? ''),
      author: String(reply.identity?.author ?? ''),
    },
    incomingBase: Boolean(reply.incomingBase),
    transfer: reply.transfer && typeof reply.transfer === 'object' ? reply.transfer : null,
  };
}

/** El PC recoge la base que mandó el móvil y la guarda; devuelve cuántos proyectos trae */
export async function desktopTakeBase(): Promise<number | null> {
  const reply = (await folderRequest('', 'lan-take-base')) as unknown as { base: string };
  if (!reply.base) return null;
  const base = JSON.parse(reply.base) as Base;
  writeBase(servedBase ? mergeIncoming(servedBase, readBase(), base) : base);
  return base.recent.length;
}

// ── Android: el cliente ──
function lan() {
  const plugin = androidLan();
  if (!plugin) throw new Error('Falta el módulo de red de GuionStudio en este dispositivo: reinstala la app');
  return plugin;
}

const baseUrl = (ip: string) => `http://${ip}:${LAN_PORT}/gs-sync`;
const qs = (o: Record<string, string>) =>
  Object.entries(o)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');

function savedLinks(): Record<string, PcLink> {
  try {
    return JSON.parse(localStorage.getItem(PAIRS_KEY) ?? '{}') as Record<string, PcLink>;
  } catch {
    return {};
  }
}

export const lastLink = (): PcLink | undefined => Object.values(savedLinks()).pop();
export const linkFor = (id: string): PcLink | undefined => savedLinks()[id];

function saveLink(link: PcLink) {
  const all = savedLinks();
  delete all[link.id];
  all[link.id] = link; // el último queda al final
  localStorage.setItem(PAIRS_KEY, JSON.stringify(all));
}

export function forgetLink(id: string) {
  const all = savedLinks();
  delete all[id];
  localStorage.setItem(PAIRS_KEY, JSON.stringify(all));
}

/** Cabeceras de un móvil emparejado: su token y su autor (codificado, puede llevar tildes) */
const authHeaders = (token: string): Record<string, string> => ({
  'X-GS-Token': token,
  'X-GS-Author': encodeURIComponent(loadIdentity().author),
  'X-GS-Lan': '3',
});

async function call<T>(link: { ip: string; token?: string }, method: string, path: string, body?: unknown): Promise<T> {
  const reply = await lan().request({
    method,
    url: `${baseUrl(link.ip)}${path}`,
    headers: { 'Content-Type': 'application/json', ...(link.token ? authHeaders(link.token) : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse(reply.body || '{}');
  } catch {
    // respuesta sin JSON
  }
  if (reply.status < 200 || reply.status >= 300)
    throw new Error(String(data.error ?? `El PC respondió con el código ${reply.status}`));
  return data as T;
}

/** Busca PCs con GuionStudio y la sincronización abierta en las redes del móvil */
export async function scanForPcs(): Promise<{ hosts: LanHost[]; networks: string[] }> {
  return lan().scan({ port: LAN_PORT });
}

export async function helloPc(ip: string): Promise<LanHost> {
  const data = await call<{ app: string; id: string; name: string; author?: string; lan?: number }>({ ip }, 'GET', '/hola');
  if (data.app !== 'GuionStudio') throw new Error('En esa dirección no hay un GuionStudio');
  if ((data.lan ?? 1) < 2) throw new Error('Actualiza GuionStudio en el PC a la versión 2.38.0 o posterior');
  return { ip, id: data.id, name: data.name, author: data.author ?? '' };
}

const lanVersion = async (ip: string) => (await call<{ lan?: number }>({ ip }, 'GET', '/hola')).lan ?? 1;

export async function pairPc(host: LanHost, code: string): Promise<PcLink> {
  const me = loadIdentity();
  const data = await call<{ token: string; id: string; name: string; author: string }>({ ip: host.ip }, 'POST', '/emparejar', {
    code: code.replace(/\D/g, ''),
    device: me.device || (isIOSApp() ? 'iPhone o iPad' : 'Móvil Android'),
    author: me.author,
  });
  const link = { ip: host.ip, id: data.id, name: data.name, token: data.token, author: data.author, lan: await lanVersion(host.ip) };
  saveLink(link);
  return link;
}

/** Comprueba que el emparejamiento guardado sigue valiendo (y la IP de hoy) */
export async function checkLink(link: PcLink, ip: string): Promise<PcLink> {
  const updated = { ...link, ip, lan: await lanVersion(ip) };
  await call(updated, 'GET', '/proyectos');
  saveLink(updated);
  return updated;
}

export const pcProjects = (link: PcLink) => call<{ projects: string[] }>(link, 'GET', '/proyectos').then((d) => d.projects);

// ── Qué carpetas se sincronizan ──
/** Carpetas de la Carpeta madre que se pueden elegir; «otras» son las creadas a mano y los archivos sueltos */
export const SYNC_FOLDERS = [
  'Guion',
  'Escaleta',
  'Logline',
  'Storyline',
  'Sinopsis',
  'Argumento',
  'Personajes',
  'Locaciones',
  'Investigación',
  'Referencias',
  'Producción',
] as const;
export const OTHER_FOLDERS = '__otras__';
const FOLDERS_KEY = 'guionstudio.lan.folders.v1';

/** Carpetas elegidas la última vez (por defecto, todas) */
export function loadSyncFolders(): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(FOLDERS_KEY) ?? 'null');
    if (Array.isArray(saved)) return saved.filter((f) => typeof f === 'string');
  } catch {
    // sin elección guardada
  }
  return [...SYNC_FOLDERS, OTHER_FOLDERS];
}
export const saveSyncFolders = (folders: string[]) => localStorage.setItem(FOLDERS_KEY, JSON.stringify(folders));

const isProjectFile = (path: string) => !path.includes('/') && path.toLowerCase().endsWith('.guion');

/** ¿Entra esta ruta de la Carpeta madre en las carpetas elegidas? */
export function folderFilter(folders: string[] | undefined): ((path: string) => boolean) | undefined {
  if (!folders) return undefined;
  const chosen = new Set(folders);
  const standard = new Set<string>(SYNC_FOLDERS);
  return (path: string) => {
    // El proyecto va siempre: es lo que se sincroniza
    if (isProjectFile(path)) return true;
    const top = path.split('/')[0];
    if (!path.includes('/') && !standard.has(top)) return chosen.has(OTHER_FOLDERS); // archivo suelto
    return standard.has(top) ? chosen.has(top) : chosen.has(OTHER_FOLDERS);
  };
}

const onlyChosen = (m: LanManifest, keep?: (path: string) => boolean): LanManifest =>
  keep ? { files: m.files.filter((f) => keep(f.path)), dirs: m.dirs.filter((d) => keep(d)) } : m;

/** Compara las dos Carpetas madre y decide qué se copiará */
export async function planSync(
  link: PcLink,
  direction: OneWay,
  remoteProject: string,
  localProject: string,
  removeExtra: boolean,
  keep?: (path: string) => boolean
): Promise<SyncPlan> {
  await androidFolderRequest({ action: 'list', project: localProject }); // crea la estructura si falta
  const localRoot = await androidRootPath(localProject);
  const remote = onlyChosen(await call<LanManifest>(link, 'GET', `/manifiesto?${qs({ proyecto: remoteProject })}`), keep);
  const local = onlyChosen(await lan().manifest({ path: localRoot }), keep);
  const [source, target] = direction === 'movil-pc' ? [local, remote] : [remote, local];
  const there = new Map(target.files.map((f) => [f.path, f]));
  const copy = source.files
    .filter((f) => there.get(f.path)?.sha1 !== f.sha1)
    .map((f) => ({ path: f.path, size: f.size, isNew: !there.has(f.path), sha1: f.sha1, replaces: there.get(f.path)?.sha1 ?? '' }));
  const targetDirs = new Set(target.dirs);
  const mkdirs = source.dirs.filter((d) => !targetDirs.has(d));
  const remove: SyncPlan['remove'] = [];
  if (removeExtra) {
    const sourceFiles = new Set(source.files.map((f) => f.path));
    const sourceDirs = new Set(source.dirs);
    const goneDirs = target.dirs.filter((d) => !sourceDirs.has(d));
    // Solo la carpeta más alta que desaparece; lo de dentro se va con ella
    const topDirs = goneDirs.filter((d) => !goneDirs.some((o) => d.startsWith(`${o}/`)));
    remove.push(...topDirs.map((path) => ({ path, dir: true })));
    remove.push(
      ...target.files
        .filter((f) => !sourceFiles.has(f.path) && !topDirs.some((d) => f.path.startsWith(`${d}/`)))
        .map((f) => ({ path: f.path, dir: false }))
    );
  }
  return {
    direction,
    remoteProject,
    localProject,
    localRoot,
    copy,
    mkdirs,
    remove,
    same: source.files.length - copy.length,
    known: Object.fromEntries(source.files.filter((f) => there.get(f.path)?.sha1 === f.sha1).map((f) => [f.path, f.sha1])),
  };
}

const phoneFile = async (project: string, path: string) =>
  fromBase64((await androidFolderRequest({ action: 'read', project, path })).data ?? '');
const phoneText = async (project: string, path: string) => new TextDecoder().decode(await phoneFile(project, path));

/** Contenido de un archivo del PC (pasa por un archivo temporal: puede no ser texto) */
async function pcFile(link: PcLink, project: string, localProject: string, path: string): Promise<Uint8Array> {
  const fs = androidFs()!;
  const temp = `${androidProjectRoot(localProject).replace(/\/Carpeta madre$/, '')}/.recibido.tmp`;
  const absolute = `${(await androidRootPath(localProject)).replace(/\/Carpeta madre$/, '')}/.recibido.tmp`;
  try {
    const url = `${baseUrl(link.ip)}/archivo?${qs({ proyecto: project, ruta: path })}`;
    okReply(await lan().download({ url, headers: authHeaders(link.token), path: absolute }));
    return fromBase64((await fs.readFile({ path: temp, directory: storageDir() })).data);
  } finally {
    await fs.deleteFile({ path: temp, directory: storageDir() }).catch(() => {});
  }
}

function okReply(r: { status: number; body: string }): void {
  if (r.status >= 200 && r.status < 300) return;
  let msg = `El PC respondió con el código ${r.status}`;
  try {
    msg = JSON.parse(r.body).error ?? msg;
  } catch {
    // sin JSON
  }
  throw new Error(msg);
}

const REMADE = ['fountain', 'fdx', 'docx', 'rtf', 'txt', 'html'];
const extOf = (path: string) => path.split('.').pop()?.toLowerCase() ?? '';
const sectionText = (p: GuionProjectFile | null, section: NonNullable<ReturnType<typeof sectionForPath>>) =>
  p && (section === 'Guion' ? p.content : (p.story_sections?.[section] ?? ''));

/**
 * Sincronización total de una Carpeta madre. Lo que solo está en un lado pasa al otro; lo
 * que ha cambiado en uno solo desde la última vez, también. Si ha cambiado en los dos, el
 * proyecto se junta y los demás archivos se preguntan. Nunca borra nada.
 */
export async function planTotal(
  link: PcLink,
  remoteProject: string,
  localProject: string,
  keep?: (path: string) => boolean
): Promise<SyncPlan[]> {
  await androidFolderRequest({ action: 'list', project: localProject });
  const localRoot = await androidRootPath(localProject);
  const pc = onlyChosen(await call<LanManifest>(link, 'GET', `/manifiesto?${qs({ proyecto: remoteProject })}`), keep);
  const phone = onlyChosen(await lan().manifest({ path: localRoot }), keep);
  const state = await readSyncState(localProject, link.id, remoteProject);
  const onPc = new Map(pc.files.map((f) => [f.path, f]));
  const onPhone = new Map(phone.files.map((f) => [f.path, f]));
  const toPc: SyncPlan['copy'] = [];
  const toPhone: SyncPlan['copy'] = [];
  const conflicts: FileConflict[] = [];
  const merges: ProjectMerge[] = [];
  const known: Record<string, string> = {};
  const pcToPhone = (path: string) => {
    const f = onPc.get(path)!;
    toPhone.push({ path, size: f.size, isNew: !onPhone.has(path), sha1: f.sha1, was: onPhone.get(path)?.sha1 ?? '' });
  };
  const phoneToPc = (path: string) => {
    const f = onPhone.get(path)!;
    toPc.push({ path, size: f.size, isNew: !onPc.has(path), sha1: f.sha1, replaces: onPc.get(path)?.sha1 ?? '' });
  };
  const info = (f: LanManifest['files'][number]): FileInfo => ({ size: f.size, mtime: f.mtime, sha1: f.sha1 });
  const ask = (path: string, reason?: FileConflict['reason']) =>
    conflicts.push({
      key: `${localProject}/${path}`,
      path,
      pc: info(onPc.get(path)!),
      phone: info(onPhone.get(path)!),
      ...(reason ? { reason } : {}),
    });

  // Primero los proyectos: los demás archivos pueden salir de ellos
  const both = phone.files.filter((f) => onPc.has(f.path));
  for (const f of both.filter((x) => isProjectFile(x.path) && onPc.get(x.path)!.sha1 !== x.sha1)) {
    const there = onPc.get(f.path)!;
    const phoneRaw = await phoneText(localProject, f.path);
    const pcRaw = new TextDecoder().decode(await pcFile(link, remoteProject, localProject, f.path));
    const [a, b] = [readProject(phoneRaw, f.path), readProject(pcRaw, f.path)];
    if (!a || !b) ask(f.path, 'danado');
    else {
      const base = state.projects[f.path] ? readProject(state.projects[f.path], f.path) : null;
      // Mismo nombre no es mismo proyecto. Sin identificadores que lo digan, se miran las escenas
      const missing = !a.project_id || !b.project_id;
      if (!sameId(a, b) && !(missing && base) && !sameWork(a, b)) {
        ask(f.path, 'otro-proyecto');
        continue;
      }
      const result = mergeProjects(base, a, b, {
        a: { from: loadIdentity().device || 'Móvil', at: f.mtime },
        b: { from: link.name, at: there.mtime },
      });
      const raw = sameProject(result.project, a) ? phoneRaw : sameProject(result.project, b) ? pcRaw : JSON.stringify(result.project, null, 2);
      const changed = (p: GuionProjectFile) => !base || !sameProject(base, p);
      merges.push({ path: f.path, phoneRaw, pcRaw, pcSha: there.sha1, raw, phone: a, pc: b, both: changed(a) && changed(b), result });
    }
  }

  // ¿Sale del proyecto? Entonces no hay nada que elegir: se rehace con lo juntado
  const main = merges.find((m) => m.path === projectFileName(localProject));
  const mainBase = main && state.projects[main.path] ? readProject(state.projects[main.path], main.path) : null;
  const remade: NonNullable<SyncPlan['remade']> = [];
  const derived = async (path: string): Promise<boolean> => {
    const section = sectionForPath(path);
    if (!main?.both || !section || !REMADE.includes(extOf(path))) return false;
    const name = path.split('/').pop()!;
    const kind = section === 'Guion' ? 'script' : 'story';
    const versions = [main.phone, main.pc, mainBase].map((p) => sectionText(p, section)).filter((x): x is string => x !== null);
    const target = sectionText(main.result.project, section)!;
    try {
      const mine = (await readDocument(await phoneFile(localProject, path), name, kind)).text;
      const theirs = (await readDocument(await pcFile(link, remoteProject, localProject, path), name, kind)).text;
      const comes = (text: string) => versions.some((v) => sameText(v, text));
      if (!comes(mine) || !comes(theirs)) return false;
      if (sameText(mine, target)) phoneToPc(path);
      else if (sameText(theirs, target)) pcToPhone(path);
      else remade.push({ path, pcSha: onPc.get(path)!.sha1 });
      return true;
    } catch {
      return false; // no se puede leer: se pregunta
    }
  };

  for (const f of both) {
    const there = onPc.get(f.path)!;
    if (there.sha1 === f.sha1) known[f.path] = f.sha1;
    else if (isProjectFile(f.path)) continue;
    else if (await derived(f.path)) continue;
    else if (state.files[f.path] === there.sha1) phoneToPc(f.path);
    else if (state.files[f.path] === f.sha1) pcToPhone(f.path);
    else ask(f.path);
  }

  // Un archivo renombrado en un equipo no vuelve con el nombre antiguo
  const renamesFor = (here: typeof onPc, other: typeof onPc) => {
    const list: NonNullable<SyncPlan['renames']> = [];
    for (const f of here.values()) {
      if (other.has(f.path) || state.files[f.path] !== f.sha1) continue;
      const to = [...other.values()].filter((o) => o.sha1 === f.sha1 && !here.has(o.path) && !(o.path in state.files) && !isProjectFile(o.path));
      if (to.length === 1 && !list.some((x) => x.to === to[0].path)) list.push({ from: f.path, to: to[0].path, sha1: f.sha1 });
    }
    return list;
  };
  const renamesPc = renamesFor(onPc, onPhone);
  const renamesPhone = renamesFor(onPhone, onPc);
  const settled = new Set([...renamesPc, ...renamesPhone].flatMap((x) => [x.from, x.to]));
  for (const f of phone.files) if (!onPc.has(f.path) && !settled.has(f.path)) phoneToPc(f.path);
  for (const f of pc.files) if (!onPhone.has(f.path) && !settled.has(f.path)) pcToPhone(f.path);

  const pcDirs = new Set(pc.dirs);
  const phoneDirs = new Set(phone.dirs);
  const base = { remoteProject, localProject, localRoot, remove: [] as SyncPlan['remove'] };
  return [
    {
      ...base,
      direction: 'movil-pc',
      copy: toPc,
      mkdirs: phone.dirs.filter((d) => !pcDirs.has(d)),
      same: Object.keys(known).length,
      merges,
      remade,
      renames: renamesPc,
      conflicts,
      known,
    },
    {
      ...base,
      direction: 'pc-movil',
      copy: toPhone,
      mkdirs: pc.dirs.filter((d) => !phoneDirs.has(d)),
      same: 0,
      renames: renamesPhone,
    },
  ];
}

/** Junta el proyecto en los dos equipos: primero el PC, que comprueba que sigue siendo el que se comparó */
async function runMerge(link: PcLink, plan: SyncPlan, m: ProjectMerge): Promise<void> {
  const me = loadIdentity().device || 'Móvil';
  const check = async () => {
    if ((await phoneText(plan.localProject, m.path)) !== m.phoneRaw)
      throw new Error('El proyecto ha cambiado en el móvil mientras se juntaba: vuelve a sincronizar');
  };
  await check();
  if (m.raw !== m.pcRaw) {
    const url = qs({ proyecto: plan.remoteProject });
    if ((link.lan ?? 1) >= 3)
      await call(link, 'POST', `/mezcla?${url}`, { path: m.path, expected: m.pcSha, data: m.raw, backup: m.both });
    else {
      // Un PC anterior no sabe juntar: se le manda el archivo ya hecho
      const reply = await lan().request({
        method: 'PUT',
        url: `${baseUrl(link.ip)}/archivo?${qs({ proyecto: plan.remoteProject, ruta: m.path })}`,
        headers: authHeaders(link.token),
        body: m.raw,
      });
      okReply(reply);
    }
  }
  if (m.raw !== m.phoneRaw) {
    if (m.both) await saveBackup(plan.localProject, { kind: 'mezcla', from: me, project: m.phone });
    // La respuesta del PC tarda: se ha podido seguir escribiendo
    await check();
    await androidFolderRequest({ action: 'overwrite', project: plan.localProject, path: m.path, data: toBase64(m.raw) });
  }
}

/** Vuelve a hacer el Final Draft o el Word del proyecto y lo deja igual en los dos */
async function remake(link: PcLink, plan: SyncPlan, path: string, pcSha: string, project: GuionProjectFile): Promise<string> {
  const section = sectionForPath(path)!;
  const bytes = await buildWorkspaceFile(
    section,
    sectionText(project, section)!,
    plan.localProject,
    project.metadata,
    extOf(path) as ExportFormat,
    section === 'Guion' ? project.highlights : undefined,
    true
  );
  await androidFolderRequest({ action: 'overwrite', project: plan.localProject, path, data: toBase64(bytes) });
  const folder = path.split('/').slice(0, -1).join('/');
  const { files } = await lan().manifest({ path: `${plan.localRoot}/${folder}` });
  okReply(
    await lan().upload({
      url: `${baseUrl(link.ip)}/archivo?${qs({ proyecto: plan.remoteProject, ruta: path })}`,
      headers: { ...authHeaders(link.token), 'X-GS-Replaces': pcSha },
      path: `${plan.localRoot}/${path}`,
      id: path,
    })
  );
  return files.find((f) => `${folder}/${f.path}` === path)?.sha1 ?? '';
}

/** Lo elegido para los archivos distintos pasa a ser copias normales */
async function applyChoices(plan: SyncPlan[], choices: Record<string, FileChoice>): Promise<void> {
  const conflicts = plan.flatMap((p) => p.conflicts ?? []);
  const [toPc, toPhone] = ['movil-pc', 'pc-movil'].map((d) => plan.find((p) => p.direction === d));
  if (!toPc || !toPhone) return;
  const phonePaths = new Set(conflicts.length ? (await lan().manifest({ path: toPc.localRoot })).files.map((f) => f.path) : []);
  const pcPaths = new Set([...Object.keys(toPc.known ?? {}), ...toPhone.copy.map((c) => c.path), ...toPc.copy.map((c) => c.path)]);
  for (const c of conflicts) {
    const choice = choices[c.key] ?? 'despues';
    if (choice === 'movil') toPc.copy.push({ path: c.path, size: c.phone.size, isNew: false, sha1: c.phone.sha1, replaces: c.pc.sha1 });
    if (choice === 'pc') toPhone.copy.push({ path: c.path, size: c.pc.size, isNew: false, sha1: c.pc.sha1, was: c.phone.sha1 });
    if (choice === 'los-dos') {
      const dot = c.path.lastIndexOf('.');
      const [stem, ext] = dot > c.path.lastIndexOf('/') ? [c.path.slice(0, dot), c.path.slice(dot)] : [c.path, ''];
      const who = (loadIdentity().device || 'móvil').replace(/[\\/:*?"<>|]/g, ' ').trim();
      let name = `${stem} (${who})${ext}`;
      for (let i = 2; phonePaths.has(name) || pcPaths.has(name); i++) name = `${stem} (${who} ${i})${ext}`;
      const root = androidProjectRoot(toPc.localProject);
      await androidFs()!.rename({ from: `${root}/${c.path}`, to: `${root}/${name}`, directory: storageDir(), toDirectory: storageDir() });
      phonePaths.add(name);
      toPc.copy.push({ path: name, size: c.phone.size, isNew: true, sha1: c.phone.sha1, replaces: '' });
      toPhone.copy.push({ path: c.path, size: c.pc.size, isNew: true, sha1: c.pc.sha1, was: '' });
    }
  }
}

/** Huella que tiene ahora un archivo del móvil ('' si no está) */
async function phoneSha(plan: SyncPlan, path: string): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const bytes = await phoneFile(plan.localProject, path).catch(() => null);
    if (!bytes) return '';
    const hash = await crypto.subtle.digest('SHA-1', bytes as BufferSource);
    return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Sin cifrado del navegador lo calcula el módulo del móvil, para toda la carpeta
  const folder = path.split('/').slice(0, -1).join('/');
  const { files } = await lan().manifest({ path: folder ? `${plan.localRoot}/${folder}` : plan.localRoot });
  return files.find((f) => f.path === path.split('/').pop())?.sha1 ?? '';
}

/** Copia de lo que se va a sustituir en el móvil */
async function backupReplaced(project: string, path: string): Promise<void> {
  const raw = await phoneText(project, path);
  const readable = readProject(raw, path);
  await saveBackup(project, {
    kind: 'version',
    from: loadIdentity().device || 'Móvil',
    project: readable ?? ({ version: 2, title: project, content: raw } as unknown as GuionProjectFile),
    ...(readable ? {} : { raw }),
  });
}

/** Ejecuta lo decidido en planSync, con avisos de progreso */
export async function runSync(
  link: PcLink,
  plan: SyncPlan,
  onProgress: (done: number, total: number, path: string) => void,
  options: { quiet?: boolean; trash?: boolean; onCopied?: (path: string, sha1: string) => void; onBytes?: (path: string, bytes: number, size: number) => void; onFileDone?: (path: string, size: number) => void } = {}
): Promise<string> {
  const fs = androidFs();
  if (!fs) throw new Error('Falta el módulo de archivos del móvil');
  const net = lan();
  const headers = authHeaders(link.token);
  const total = plan.mkdirs.length + plan.copy.length + plan.remove.length;
  let done = 0;
  const step = (path: string) => onProgress(++done, total, path);
  const remote = (path: string) => qs({ proyecto: plan.remoteProject, ruta: path });
  const localRel = (path: string) => `${androidProjectRoot(plan.localProject)}/${path}`;

  for (const dir of plan.mkdirs) {
    if (plan.direction === 'movil-pc') await call(link, 'POST', `/carpeta?${remote(dir)}`);
    else await fs.mkdir({ path: localRel(dir), directory: storageDir(), recursive: true }).catch(() => {});
    step(dir);
  }
  // Avisos de bytes del módulo nativo: la animación sigue la transferencia real
  let current: { path: string; size: number } | null = null;
  // addListener puede devolver la suscripción directamente o una promesa, según la
  // versión de Capacitor: se aceptan las dos, y si falla la copia sigue sin animación
  let listener: { remove: () => unknown } | undefined;
  if (options.onBytes && net.addListener) {
    try {
      listener = await Promise.resolve(
        net.addListener('progress', (p) => {
          if (current && p.id === current.path) options.onBytes!(current.path, p.bytes, p.total > 0 ? p.total : current.size);
        })
      );
    } catch {
      listener = undefined;
    }
  }
  try {
    for (const { from, to, sha1 } of plan.renames ?? []) {
      if (plan.direction === 'movil-pc') {
        okReply(await net.upload({ url: `${baseUrl(link.ip)}/archivo?${remote(to)}`, headers: { ...headers, 'X-GS-Replaces': '' }, path: `${plan.localRoot}/${to}`, id: to }));
        await call(link, 'POST', `/borrar?${remote(from)}`);
      } else {
        const folder = to.split('/').slice(0, -1).join('/');
        if (folder) await fs.mkdir({ path: localRel(folder), directory: storageDir(), recursive: true }).catch(() => {});
        await fs.rename({ from: localRel(from), to: localRel(to), directory: storageDir(), toDirectory: storageDir() });
      }
      options.onCopied?.(to, sha1);
    }
    for (const file of plan.copy) {
      const url = `${baseUrl(link.ip)}/archivo?${remote(file.path)}`;
      const path = `${plan.localRoot}/${file.path}`;
      current = { path: file.path, size: file.size };
      options.onBytes?.(file.path, 0, file.size);
      if (plan.direction === 'pc-movil' && file.was !== undefined && (await phoneSha(plan, file.path)) !== file.was)
        throw new Error(`«${file.path}» ha cambiado en el móvil mientras se copiaba: vuelve a sincronizar`);
      if (plan.direction === 'pc-movil' && !file.isNew && isProjectFile(file.path)) await backupReplaced(plan.localProject, file.path);
      okReply(
        plan.direction === 'movil-pc'
          ? await net.upload({
              url,
              headers: {
                ...headers,
                ...(file.replaces === undefined ? {} : { 'X-GS-Replaces': file.replaces }),
                ...(options.trash ? { 'X-GS-Trash': '1' } : {}),
              },
              path,
              id: file.path,
            })
          : await net.download({ url, headers, path, id: file.path })
      );
      current = null;
      options.onCopied?.(file.path, file.sha1);
      options.onBytes?.(file.path, file.size, file.size);
      options.onFileDone?.(file.path, file.size);
      step(file.path);
    }
  } finally {
    try {
      await Promise.resolve(listener?.remove());
    } catch {
      // la suscripción ya no existe
    }
  }
  for (const item of plan.remove) {
    if (plan.direction === 'movil-pc') await call(link, 'POST', `/borrar?${remote(item.path)}`);
    else if (item.dir) await fs.rmdir({ path: localRel(item.path), directory: storageDir(), recursive: true });
    else await fs.deleteFile({ path: localRel(item.path), directory: storageDir() });
    step(item.path);
  }
  const summary =
    `${plan.direction === 'movil-pc' ? 'Móvil → PC' : 'PC → móvil'}: ${plan.copy.length} archivos copiados` +
    (plan.remove.length ? `, ${plan.remove.length} borrados` : '');
  if (!options.quiet) {
    await call(link, 'POST', '/fin', { text: `«${plan.remoteProject}» · ${summary}` }).catch(() => {});
    window.dispatchEvent(new Event('gs-refresh'));
  }
  return summary;
}

// ── Todos los proyectos y la base ──

/** Proyectos con Carpeta madre en el móvil */
export async function phoneProjects(): Promise<string[]> {
  const fs = androidFs();
  if (!fs) return [];
  await androidStorage();
  try {
    const { files } = await fs.readdir({ path: 'GuionStudio', directory: storageDir() });
    // Un proyecto que solo tiene copias de seguridad no tiene nada que sincronizar
    const names: string[] = [];
    for (const f of files) {
      if (f.type !== 'directory') continue;
      const has = await fs.stat({ path: `GuionStudio/${f.name}/Carpeta madre`, directory: storageDir() }).catch(() => null);
      if (has) names.push(f.name);
    }
    return names;
  } catch {
    return [];
  }
}

export type FullPlan = {
  direction: Direction;
  projects: SyncPlan[];
  skipped: { project: string; error: string }[];
  base: BasePlan | null;
  /** Solo en la total: qué cambia de la base en cada equipo */
  baseToPhone?: BaseChange[];
  baseToPc?: BaseChange[];
  /** Recientes de los que se partió: los que tienen los dos seguro */
  recentsBase?: Record<string, GuionProjectFile>;
  /** El PC tiene una versión anterior a la 4.0 */
  oldPc: boolean;
};

export async function planAll(
  link: PcLink,
  direction: Direction,
  options: {
    projects: { remote: string; local: string }[];
    removeExtra: boolean;
    includeBase: boolean;
    /** Carpetas de la Carpeta madre que entran (sin indicar: todas) */
    folders?: string[];
  }
): Promise<FullPlan> {
  const projects: SyncPlan[] = [];
  const skipped: FullPlan['skipped'] = [];
  for (const p of options.projects) {
    try {
      const keep = folderFilter(options.folders);
      if (direction === 'total') projects.push(...(await planTotal(link, p.remote, p.local, keep)));
      else projects.push(await planSync(link, direction, p.remote, p.local, options.removeExtra, keep));
    } catch (e) {
      skipped.push({ project: p.remote, error: e instanceof Error ? e.message : String(e) });
    }
  }
  const oldPc = (link.lan ?? 1) < 3;
  let base: BasePlan | null = null;
  if (options.includeBase) {
    const pcBase = await call<Base>(link, 'GET', '/base');
    const phoneBase = readBase();
    if (direction === 'total') {
      const merges = projects.flatMap((p) => p.merges ?? []);
      const recentsBase = await readRecentsState(link.id, {
        stamps: pcBase.stamps ?? [],
        has: (name, project) => pcBase.recent.some((r) => r.name.toLowerCase() === name && sameProject(r.project, project)),
      });
      // Lo que ahora mismo es igual en los dos también es un punto de partida seguro
      for (const { name, project } of phoneBase.recent)
        if (pcBase.recent.some((r) => r.name.toLowerCase() === name.toLowerCase() && sameProject(r.project, project))) recentsBase[name.toLowerCase()] = project;
      const merged = mergeBase(phoneBase, pcBase, {
        base: recentsBase,
        merged: merges.map((m) => ({ a: m.phone, b: m.pc, project: m.result.project })),
        sides: { a: { from: loadIdentity().device || 'Móvil', at: 0 }, b: { from: link.name, at: 0 } },
      });
      return { direction, projects, skipped, oldPc, recentsBase, base: merged.plan, baseToPhone: merged.toPhone, baseToPc: merged.toPc };
    }
    base = direction === 'movil-pc' ? planBase(phoneBase, pcBase, options.removeExtra) : planBase(pcBase, phoneBase, options.removeExtra);
  }
  return { direction, projects, skipped, base, oldPc };
}

/** Proyectos que se sincronizan en «todos»: los que tienen Carpeta madre en el origen */
export async function allProjectPairs(link: PcLink, direction: Direction) {
  const names =
    direction === 'total'
      ? [...new Set([...(await phoneProjects()), ...(await pcProjects(link))])]
      : direction === 'movil-pc'
        ? await phoneProjects()
        : await pcProjects(link);
  return names.map((n) => ({ remote: n, local: n }));
}

export async function runAll(
  link: PcLink,
  plan: FullPlan,
  onProgress: (done: number, total: number, path: string, rel?: string) => void,
  onTransfer?: (t: Transfer) => void,
  /** Qué hacer con cada archivo distinto en los dos (`key` del conflicto); sin elegir, no se toca */
  choices: Record<string, FileChoice> = {}
): Promise<{ summary: string; baseApplied: boolean; merged: MergedProject[]; later: number }> {
  plan = { ...plan, projects: plan.projects.map((p) => ({ ...p, copy: [...p.copy] })) };
  for (const name of new Set(plan.projects.map((p) => p.localProject)))
    await applyChoices(plan.projects.filter((p) => p.localProject === name), choices);
  const conflicts = plan.projects.flatMap((p) => p.conflicts ?? []);
  const later = conflicts.filter((c) => (choices[c.key] ?? 'despues') === 'despues').length;
  const merged: MergedProject[] = [];
  const total = plan.projects.reduce((n, p) => n + p.mkdirs.length + p.copy.length + p.remove.length, 0) + (plan.base ? 1 : 0);
  const fileTotal = plan.projects.reduce((n, p) => n + p.copy.length, 0);
  const totalBytes = plan.projects.reduce((n, p) => n + p.copy.reduce((m, f) => m + f.size, 0), 0);
  // Estado real de la copia, el mismo que el PC lleva en su servidor
  const t: Transfer = {
    to: plan.direction === 'pc-movil' ? 'movil' : 'pc',
    path: '',
    bytes: 0,
    size: 0,
    count: 0,
    total: fileTotal,
    doneBytes: 0,
    totalBytes,
    active: false,
  };
  const emit = () => onTransfer?.({ ...t });
  let offset = 0;
  let files = 0;
  let removed = 0;
  await call(link, 'POST', '/inicio', { total: fileTotal, totalBytes, direction: plan.direction }).catch(() => {});
  emit();
  const states = new Map<string, SyncState>();
  const runProject = async (p: SyncPlan) => {
    const size = p.mkdirs.length + p.copy.length + p.remove.length;
    const state = states.get(p.localProject) ?? (await readSyncState(p.localProject, link.id, p.remoteProject));
    states.set(p.localProject, state);
    Object.assign(state.files, p.known);
    const inSync = new Set(Object.keys(p.known ?? {}).filter(isProjectFile));
    try {
      for (const m of p.merges ?? []) {
        await runMerge(link, p, m);
        state.projects[m.path] = m.raw;
        const pending = m.result.project.pending?.length ?? 0;
        if (m.result.fromA || m.result.fromB || pending)
          merged.push({ project: p.localProject, fromPhone: m.result.fromA, fromPc: m.result.fromB, pending });
      }
      const main = p.merges?.find((m) => m.path === projectFileName(p.localProject));
      for (const { path, pcSha } of main ? (p.remade ?? []) : []) {
        const sha1 = await remake(link, p, path, pcSha, main!.result.project);
        if (sha1) state.files[path] = sha1;
      }
      await copyProject(p, (path, sha1) => {
        state.files[path] = sha1;
        if (isProjectFile(path)) inSync.add(path);
      });
      for (const { from } of p.renames ?? []) delete state.files[from];
    } finally {
      // Aunque se corte, se recuerda lo que ya ha quedado igual
      await (async () => {
        for (const path of inSync) {
          // Si se ha seguido escribiendo, eso ya no es lo que tienen los dos
          if ((await phoneSha(p, path)) === state.files[path]) state.projects[path] = await phoneText(p.localProject, path);
        }
        await writeSyncState(p.localProject, link.id, state);
      })().catch((e) => console.warn('No se pudo recordar la sincronización:', e));
    }
    offset += size;
    files += p.copy.length;
    removed += p.remove.length;
  };
  const copyProject = async (p: SyncPlan, onCopied: (path: string, sha1: string) => void) => {
    await runSync(link, p, (done, _t, path) => onProgress(offset + done, total, `${p.remoteProject}/${path}`, path), {
      quiet: true,
      onCopied,
      // En una sola dirección, o si se ha elegido, lo sustituido en el PC va a su papelera
      trash: plan.direction !== 'total' || conflicts.some((c) => choices[c.key] === 'movil'),
      onBytes: (path, bytes, fileSize) => {
        // En la total cada copia lleva su propia dirección
        Object.assign(t, { path, bytes, size: fileSize, active: bytes < fileSize, to: p.direction === 'movil-pc' ? 'pc' : 'movil' });
        emit();
      },
      onFileDone: (path, fileSize) => {
        Object.assign(t, { path, bytes: fileSize, size: fileSize, active: false, count: t.count + 1, doneBytes: t.doneBytes + fileSize });
        emit();
      },
    });
  };
  for (const p of plan.projects) await runProject(p);
  let baseApplied = false;
  if (plan.base) {
    onProgress(offset, total, 'Base de proyectos');
    if (plan.direction === 'total') {
      // Los dos equipos se quedan con la misma base
      const stamp = newId();
      const recent = Object.fromEntries(plan.base.result.recent.map((x) => [x.name.toLowerCase(), x.project]));
      // El PC se la queda al terminar, y podría no hacerlo: se apunta lo enviado hasta que lo demuestre
      await writeRecentsState(link.id, { recent: plan.recentsBase ?? {}, sent: { stamp, recent } });
      await call(link, 'PUT', '/base', { ...plan.base.result, stamps: [stamp] });
      writeBase(plan.base.result);
    } else if (plan.direction === 'movil-pc') await call(link, 'PUT', '/base', plan.base.result);
    else writeBase(plan.base.result);
    baseApplied = true;
    onProgress(offset + 1, total, 'Base de proyectos');
  }
  const label = plan.direction === 'total' ? 'Sincronización total' : plan.direction === 'movil-pc' ? 'Móvil → PC' : 'PC → móvil';
  const folders = new Set(plan.projects.map((p) => p.remoteProject)).size;
  const summary =
    `${label}: ` +
    `${folders} Carpetas madre, ${files} archivos copiados` +
    (removed ? `, ${removed} borrados` : '') +
    (plan.base ? `; base: ${plan.base.changes.length} cambios` : '');
  await call(link, 'POST', '/fin', { text: summary }).catch(() => {});
  window.dispatchEvent(new Event('gs-refresh'));
  window.dispatchEvent(new Event('gs-synced'));
  return { summary, baseApplied, merged, later };
}

export const formatSize = (n: number) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
