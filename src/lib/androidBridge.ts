// Puente con GuionStudio para Android (Capacitor). En escritorio y navegador
// no hace nada: isAndroidApp() es falso. No importa paquetes de Capacitor:
// usa los plugins nativos que Capacitor expone en window.Capacitor.Plugins.

export type FsEntry = { name: string; type: 'file' | 'directory'; size: number; mtime: number; uri: string };

type Dir = 'DOCUMENTS' | 'CACHE' | 'EXTERNAL' | 'DATA';

export type FilesystemPlugin = {
  writeFile: (o: { path: string; data: string; directory: Dir; recursive?: boolean }) => Promise<{ uri: string }>;
  readFile: (o: { path: string; directory: Dir }) => Promise<{ data: string }>;
  readdir: (o: { path: string; directory: Dir }) => Promise<{ files: FsEntry[] }>;
  mkdir: (o: { path: string; directory: Dir; recursive?: boolean }) => Promise<void>;
  rmdir: (o: { path: string; directory: Dir; recursive?: boolean }) => Promise<void>;
  deleteFile: (o: { path: string; directory: Dir }) => Promise<void>;
  rename: (o: { from: string; to: string; directory: Dir; toDirectory?: Dir }) => Promise<void>;
  stat: (o: { path: string; directory: Dir }) => Promise<{ type: 'file' | 'directory'; size: number; uri: string; mtime?: number }>;
  getUri: (o: { path: string; directory: Dir }) => Promise<{ uri: string }>;
};

export type LanHost = { ip: string; name: string; id: string; author?: string };
export type LanManifest = { files: { path: string; size: number; sha1: string; mtime: number }[]; dirs: string[] };
type LanReply = { status: number; body: string };

/** Plugin nativo propio de la app Android (GsLanPlugin.java) */
export type GsLanPlugin = {
  scan: (o: { port: number }) => Promise<{ hosts: LanHost[]; networks: string[] }>;
  request: (o: { method: string; url: string; headers?: Record<string, string>; body?: string }) => Promise<LanReply>;
  /** `id` identifica el archivo en los avisos «progress» (bytes que ya han pasado) */
  download: (o: { url: string; headers?: Record<string, string>; path: string; id?: string }) => Promise<LanReply>;
  upload: (o: { url: string; headers?: Record<string, string>; path: string; id?: string }) => Promise<LanReply>;
  addListener?: (
    event: 'progress',
    callback: (p: { id: string; bytes: number; total: number }) => void
  ) => Promise<{ remove: () => unknown }> | { remove: () => unknown };
  manifest: (o: { path: string }) => Promise<LanManifest>;
  deviceName: () => Promise<{ name: string }>;
  storageStatus?: () => Promise<{ granted: boolean; documents: string; private: string; sdk: number }>;
  requestStorage?: () => Promise<void>;
  migrateStorage?: () => Promise<{ moved: number }>;
};

type CapPlugins = {
  Filesystem?: FilesystemPlugin;
  Share?: {
    share: (o: { title?: string; text?: string; files?: string[]; dialogTitle?: string }) => Promise<unknown>;
  };
  GsLan?: GsLanPlugin;
};

type Cap = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  convertFileSrc?: (uri: string) => string;
  Plugins?: CapPlugins;
};

const cap = (): Cap | undefined => (window as unknown as { Capacitor?: Cap }).Capacitor;

export const isAndroidApp = (): boolean => {
  const c = cap();
  return Boolean(c?.isNativePlatform?.() && c.getPlatform?.() === 'android');
};

/** GuionStudio para iPhone, iPad y Mac (Capacitor iOS, carpeta guionstudio-apple) */
export const isIOSApp = (): boolean => {
  const c = cap();
  return Boolean(c?.isNativePlatform?.() && c.getPlatform?.() === 'ios');
};

/** Cualquier versión móvil (Android o iOS): misma interfaz táctil y Carpeta madre en el dispositivo */
export const isMobileApp = (): boolean => isAndroidApp() || isIOSApp();

export const androidFs = (): FilesystemPlugin | undefined => cap()?.Plugins?.Filesystem;
export const androidLan = (): GsLanPlugin | undefined => cap()?.Plugins?.GsLan;
export const androidFileSrc = (uri: string): string => cap()?.convertFileSrc?.(uri) ?? uri;

export const ANDROID_FOLDER_NOTICE =
  'Esta función no está disponible en el móvil. Usa la Sincronización LAN para pasar la Carpeta madre al PC.';

export function androidToast(message: string) {
  const el = document.createElement('div');
  el.textContent = message;
  el.style.cssText =
    'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);max-width:90vw;z-index:99999;' +
    'background:#222;color:#fff;padding:10px 16px;border-radius:10px;font:14px sans-serif;' +
    'box-shadow:0 4px 16px rgba(0,0,0,.3);text-align:center';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4500);
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** ¿Hay menú Compartir del sistema? */
export const canMobileShare = (): boolean => isMobileApp() && Boolean(cap()?.Plugins?.Share && androidFs());

/** Abre el menú Compartir del móvil con un archivo (WhatsApp, correo…) */
export async function mobileShare(blob: Blob, fileName: string): Promise<void> {
  const plugins = cap()?.Plugins ?? {};
  if (!plugins.Filesystem || !plugins.Share) throw new Error('Falta el menú Compartir');
  const path = fileName.replace(/[\\/:*?"<>|]/g, '_');
  const { uri } = await plugins.Filesystem.writeFile({ path, data: await blobToBase64(blob), directory: 'CACHE', recursive: true });
  await plugins.Share.share({ title: path, files: [uri] });
}

/**
 * Sustituye a la descarga del navegador (que no funciona en el WebView de Android):
 * guarda el archivo en Documentos/GuionStudio y, si no se puede, abre el menú Compartir.
 */
export async function androidSaveFile(blob: Blob, fileName: string): Promise<void> {
  const plugins = cap()?.Plugins ?? {};
  const fs = plugins.Filesystem;
  if (!fs) {
    androidToast('No se pudo guardar: falta el módulo de archivos del móvil.');
    return;
  }
  const safeName = fileName.replace(/[\\/:*?"<>|]/g, '_');
  const data = await blobToBase64(blob);
  try {
    await fs.writeFile({ path: `GuionStudio/${safeName}`, data, directory: 'DOCUMENTS', recursive: true });
    androidToast(`Guardado en Documentos/GuionStudio/${safeName}`);
    return;
  } catch {
    // Sin acceso a Documentos: se comparte desde la caché
  }
  try {
    const { uri } = await fs.writeFile({ path: safeName, data, directory: 'CACHE', recursive: true });
    if (plugins.Share) {
      await plugins.Share.share({ title: safeName, files: [uri], dialogTitle: 'Guardar o enviar archivo' });
    } else {
      androidToast('Archivo creado, pero no se pudo abrir el menú Compartir.');
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!/cancel/i.test(msg)) androidToast(`No se pudo guardar el archivo: ${msg}`);
  }
}
