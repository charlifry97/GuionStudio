// Sincronización LAN entre GuionStudio para Android (cliente) y GuionStudio
// de escritorio (servidor en gnome/guionstudio.py, puerto LAN_PORT).
// El móvil crea el punto de acceso wifi, el PC se conecta a él y el móvil
// busca al PC en esa red. Solo se copia en una dirección cada vez y nunca se
// borra nada en el destino sin que la persona lo pida.
import { androidFs, androidLan, isIOSApp, type LanHost, type LanManifest } from './androidBridge';
import { androidFolderRequest, androidProjectRoot, androidRootPath, androidStorage, storageDir } from './androidFolders';
import { folderRequest } from './folderBridge';
import { loadIdentity, mergeBase, planBase, readBase, writeBase, type Base, type BaseChange, type BasePlan, type Identity } from './lanBase';

export const LAN_PORT = 47831;
const PAIRS_KEY = 'guionstudio.lan.v1';

/** «total»: en las dos direcciones; de cada archivo o proyecto gana la versión más reciente */
export type Direction = 'movil-pc' | 'pc-movil' | 'total';
/** Dirección de una copia concreta (la total se reparte en estas dos) */
export type OneWay = 'movil-pc' | 'pc-movil';
export type PcLink = { ip: string; id: string; name: string; token: string; author?: string };

export type SyncPlan = {
  direction: OneWay;
  remoteProject: string;
  localProject: string;
  localRoot: string;
  copy: { path: string; size: number; isNew: boolean }[];
  mkdirs: string[];
  remove: { path: string; dir: boolean }[];
  same: number;
};

// ── Escritorio: el servidor del lanzador ──
export type LanEvent = {
  n: number;
  text: string;
  kind: 'info' | 'ok' | 'error' | 'fin' | 'file' | 'start';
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

export async function desktopLan(
  action: 'lan-start' | 'lan-stop' | 'lan-status' | 'lan-forget' | 'lan-identity',
  after = 0,
  identity?: Identity
): Promise<LanStatus> {
  const reply = (await folderRequest('', action, {
    after: String(after),
    ...(identity ? { identity: JSON.stringify(identity) } : {}),
    // Al abrir, el PC recibe su base para servirla al móvil
    ...(action === 'lan-start' ? { base: JSON.stringify(readBase()) } : {}),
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
  writeBase(base);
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

export async function pairPc(host: LanHost, code: string): Promise<PcLink> {
  const me = loadIdentity();
  const data = await call<{ token: string; id: string; name: string; author: string }>({ ip: host.ip }, 'POST', '/emparejar', {
    code: code.replace(/\D/g, ''),
    device: me.device || (isIOSApp() ? 'iPhone o iPad' : 'Móvil Android'),
    author: me.author,
  });
  const link = { ip: host.ip, id: data.id, name: data.name, token: data.token, author: data.author };
  saveLink(link);
  return link;
}

/** Comprueba que el emparejamiento guardado sigue valiendo (y la IP de hoy) */
export async function checkLink(link: PcLink, ip: string): Promise<PcLink> {
  const updated = { ...link, ip };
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

/** ¿Entra esta ruta de la Carpeta madre en las carpetas elegidas? */
export function folderFilter(folders: string[] | undefined): ((path: string) => boolean) | undefined {
  if (!folders) return undefined;
  const chosen = new Set(folders);
  const standard = new Set<string>(SYNC_FOLDERS);
  return (path: string) => {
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
    .map((f) => ({ path: f.path, size: f.size, isNew: !there.has(f.path) }));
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
  };
}

/**
 * Sincronización total de una Carpeta madre: lo que solo está en un lado pasa al
 * otro y, si un archivo es distinto en los dos, gana el modificado más tarde.
 * Devuelve dos copias, una hacia el PC y otra hacia el móvil. Nunca borra nada.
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
  const onPc = new Map(pc.files.map((f) => [f.path, f]));
  const onPhone = new Map(phone.files.map((f) => [f.path, f]));
  const toPc: SyncPlan['copy'] = [];
  const toPhone: SyncPlan['copy'] = [];
  let same = 0;
  for (const f of phone.files) {
    const there = onPc.get(f.path);
    if (!there) toPc.push({ path: f.path, size: f.size, isNew: true });
    else if (there.sha1 === f.sha1) same += 1;
    else if (f.mtime > there.mtime) toPc.push({ path: f.path, size: f.size, isNew: false });
    else toPhone.push({ path: there.path, size: there.size, isNew: false });
  }
  for (const f of pc.files) if (!onPhone.has(f.path)) toPhone.push({ path: f.path, size: f.size, isNew: true });
  const pcDirs = new Set(pc.dirs);
  const phoneDirs = new Set(phone.dirs);
  const base = { remoteProject, localProject, localRoot, remove: [] as SyncPlan['remove'] };
  return [
    { ...base, direction: 'movil-pc', copy: toPc, mkdirs: phone.dirs.filter((d) => !pcDirs.has(d)), same },
    { ...base, direction: 'pc-movil', copy: toPhone, mkdirs: pc.dirs.filter((d) => !phoneDirs.has(d)), same: 0 },
  ];
}

/** Ejecuta lo decidido en planSync, con avisos de progreso */
export async function runSync(
  link: PcLink,
  plan: SyncPlan,
  onProgress: (done: number, total: number, path: string) => void,
  options: { quiet?: boolean; onBytes?: (path: string, bytes: number, size: number) => void; onFileDone?: (path: string, size: number) => void } = {}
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
  const ok = (r: { status: number; body: string }) => {
    if (r.status < 200 || r.status >= 300) {
      let msg = `El PC respondió con el código ${r.status}`;
      try {
        msg = JSON.parse(r.body).error ?? msg;
      } catch {
        // sin JSON
      }
      throw new Error(msg);
    }
  };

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
    for (const file of plan.copy) {
      const url = `${baseUrl(link.ip)}/archivo?${remote(file.path)}`;
      const path = `${plan.localRoot}/${file.path}`;
      current = { path: file.path, size: file.size };
      options.onBytes?.(file.path, 0, file.size);
      ok(
        plan.direction === 'movil-pc'
          ? await net.upload({ url, headers, path, id: file.path })
          : await net.download({ url, headers, path, id: file.path })
      );
      current = null;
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
  let base: BasePlan | null = null;
  if (options.includeBase) {
    const pcBase = await call<Base>(link, 'GET', '/base');
    const phoneBase = readBase();
    if (direction === 'total') {
      const merged = mergeBase(phoneBase, pcBase);
      return { direction, projects, skipped, base: merged.plan, baseToPhone: merged.toPhone, baseToPc: merged.toPc };
    }
    base = direction === 'movil-pc' ? planBase(phoneBase, pcBase, options.removeExtra) : planBase(pcBase, phoneBase, options.removeExtra);
  }
  return { direction, projects, skipped, base };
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
  onTransfer?: (t: Transfer) => void
): Promise<{ summary: string; baseApplied: boolean }> {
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
  for (const p of plan.projects) {
    const size = p.mkdirs.length + p.copy.length + p.remove.length;
    await runSync(link, p, (done, _t, path) => onProgress(offset + done, total, `${p.remoteProject}/${path}`, path), {
      quiet: true,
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
    offset += size;
    files += p.copy.length;
    removed += p.remove.length;
  }
  let baseApplied = false;
  if (plan.base) {
    onProgress(offset, total, 'Base de proyectos');
    if (plan.direction === 'total') {
      // Los dos equipos se quedan con la misma base
      await call(link, 'PUT', '/base', plan.base.result);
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
  return { summary, baseApplied };
}

export const formatSize = (n: number) =>
  n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`;
