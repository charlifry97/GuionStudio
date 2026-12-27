// «Actualizar programa»: comprueba en GitHub si hay una versión nueva y la instala.
//  - PC, Mac y Windows: lo hace el lanzador (acciones app-update-* del puente de carpetas).
//  - Android: la interfaz consulta GitHub y el módulo nativo descarga el APK y abre el instalador.
//  - iPhone y iPad: solo se comprueba y se explica cómo actualizar (Apple no permite instalar desde aquí).
//  - Navegador sin programa: se comprueba y se enlaza a la página de descargas.
import { androidLan, isAndroidApp, isIOSApp } from './androidBridge';
import { folderRequest, foldersBridge } from './folderBridge';

export const APP_VERSION: string = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';
export const DOWNLOADS_PAGE = 'https://charlifry97.github.io/GuionStudio/#instalar';

export type UpdateMode = 'desktop' | 'android' | 'ios' | 'web';
export type UpdateState = 'idle' | 'checking' | 'uptodate' | 'available' | 'downloading' | 'installing' | 'done' | 'error';
export type UpdateStatus = {
  state: UpdateState;
  current?: string;
  latest?: string;
  notes?: string;
  size?: number;
  progress?: number;
  error?: string;
  /** Linux y Mac: hace falta reiniciar para usar la versión nueva */
  restart?: boolean;
  /** Windows: el programa se cierra solo y lo vuelve a abrir el instalador */
  closing?: boolean;
};

export function updateMode(): UpdateMode {
  if (isIOSApp()) return 'ios';
  if (isAndroidApp()) return 'android';
  if (foldersBridge()) return 'desktop';
  return 'web';
}

const REPOS: Record<Exclude<UpdateMode, 'desktop'>, string> = {
  android: 'charlifry97/guionstudio-android',
  ios: 'charlifry97/guionstudio-apple',
  web: 'charlifry97/GuionStudio',
};
const ASSET: Partial<Record<UpdateMode, string>> = { android: 'GuionStudio-android.apk' };

const versionParts = (v = '') => (v.match(/\d+/g) ?? ['0']).slice(0, 3).map(Number);
export function isNewer(latest: string, current: string): boolean {
  const a = versionParts(latest), b = versionParts(current);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return false;
}

/** Android, iOS y navegador: la última release se consulta directamente en GitHub */
async function latestRelease(mode: Exclude<UpdateMode, 'desktop'>) {
  const reply = await fetch(`https://api.github.com/repos/${REPOS[mode]}/releases/latest`, {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!reply.ok) throw new Error(`GitHub respondió ${reply.status}`);
  const data = (await reply.json()) as { tag_name?: string; body?: string; assets?: { name: string; browser_download_url: string; size: number }[] };
  const asset = data.assets?.find((a) => a.name === ASSET[mode]);
  return { latest: String(data.tag_name ?? '').replace(/^v/i, ''), notes: (data.body ?? '').slice(0, 1200), url: asset?.browser_download_url ?? '', size: asset?.size ?? 0 };
}

let androidUrl = '';

export async function checkForUpdate(): Promise<UpdateStatus> {
  const mode = updateMode();
  if (mode === 'desktop') return startDesktop('app-update-check');
  try {
    const r = await latestRelease(mode);
    androidUrl = r.url;
    if (!isNewer(r.latest, APP_VERSION)) return { state: 'uptodate', current: APP_VERSION, latest: r.latest, notes: r.notes };
    if (mode === 'android' && !r.url) return { state: 'error', latest: r.latest, error: 'La versión nueva todavía no tiene el APK; prueba en unos minutos' };
    return { state: 'available', current: APP_VERSION, latest: r.latest, notes: r.notes, size: r.size };
  } catch (e) {
    return { state: 'error', error: `No se pudo comprobar: ${e instanceof Error ? e.message : e}` };
  }
}

/** PC, Mac y Windows: el lanzador trabaja en segundo plano; se pregunta su estado */
async function startDesktop(action: string): Promise<UpdateStatus> {
  return (await folderRequest('', action, { current: APP_VERSION })) as unknown as UpdateStatus;
}
export const desktopStatus = () => startDesktop('app-update-status');
export const desktopRestart = () => startDesktop('app-update-restart');

/** Instala la versión nueva; onProgress recibe 0–1 (Android y escritorio) */
export async function applyUpdate(onProgress: (p: number) => void): Promise<UpdateStatus> {
  const mode = updateMode();
  if (mode === 'desktop') return startDesktop('app-update-apply');
  if (mode !== 'android') throw new Error('Este sistema no puede instalar la actualización desde aquí');
  const lan = androidLan() as unknown as {
    installUpdate?: (o: { url: string }) => Promise<void>;
    addListener?: (e: 'updateProgress', cb: (p: { bytes: number; total: number }) => void) => Promise<{ remove: () => unknown }> | { remove: () => unknown };
  };
  if (!lan?.installUpdate) throw new Error('Esta versión de la app no puede actualizarse sola: descarga el APK desde la página');
  const handle = await lan.addListener?.('updateProgress', (p) => p.total > 0 && onProgress(p.bytes / p.total));
  try {
    await lan.installUpdate({ url: androidUrl });
  } finally {
    await handle?.remove();
  }
  return { state: 'done' };
}
