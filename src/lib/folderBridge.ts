import { isAndroidApp } from './androidBridge';
import { androidFolderRequest } from './androidFolders';

export type FolderEntry = { path: string; dir: boolean };

export type FolderReply = {
  root: string;
  entries: FolderEntry[];
  notice: string;
  saved?: string;
  /** Dirección local desde la que se ven las fotos y vídeos de la Carpeta madre */
  media?: string;
  /** Rutas antiguas → nuevas tras numerar versiones por posición */
  renamed?: Record<string, string>;
  data?: string;
  text?: string;
  /** Fecha de modificación (ms) del archivo leído o guardado */
  mtime?: number;
};

type Bridge = { postMessage: (msg: string) => Promise<string> };

// En Android la Carpeta madre la gestiona androidFolders.ts con el mismo formato
const androidBridge: Bridge = {
  postMessage: async (msg: string) => JSON.stringify(await androidFolderRequest(JSON.parse(msg))),
};

export const foldersBridge = (): Bridge | undefined =>
  (window as unknown as { webkit?: { messageHandlers?: { folders?: Bridge } } }).webkit?.messageHandlers
    ?.folders ?? (isAndroidApp() ? androidBridge : undefined);

export async function folderRequest(
  project: string,
  action: string,
  extra: Record<string, string> = {}
): Promise<FolderReply> {
  const native = foldersBridge();
  if (!native) throw new Error('Las carpetas solo están disponibles en la aplicación instalada.');
  return JSON.parse(await native.postMessage(JSON.stringify({ action, project, ...extra }))) as FolderReply;
}

export function toBase64(data: Uint8Array | string): string {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export const fromBase64 = (data: string) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
