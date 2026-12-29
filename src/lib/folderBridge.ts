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
  /** Copias de seguridad del proyecto (acciones «backup-…») */
  backups?: { name: string; size: number; mtime: number }[];
  /** Fecha de modificación (ms) del archivo leído o guardado */
  mtime?: number;
};

type Bridge = { postMessage: (msg: string) => Promise<string> };

// En Android la Carpeta madre la gestiona androidFolders.ts con el mismo formato
const androidBridge: Bridge = {
  postMessage: async (msg: string) => JSON.stringify(await androidFolderRequest(JSON.parse(msg))),
};

// En el Mac (macos/guionstudio_mac.py) la app es pywebview: la ventana abre la interfaz con
// ?gs-host=pywebview y la Carpeta madre se pide a window.pywebview.api.folders(mensaje)
type PywebviewApi = { folders: (msg: string) => Promise<string> };
type PywebviewWindow = { pywebview?: { api?: Partial<PywebviewApi> } };

const HOST_KEY = 'guionstudio.host';
export const isPywebviewApp = (() => {
  try {
    if (new URLSearchParams(window.location.search).get('gs-host') === 'pywebview')
      sessionStorage.setItem(HOST_KEY, 'pywebview');
    return sessionStorage.getItem(HOST_KEY) === 'pywebview';
  } catch {
    return false;
  }
})();

/** El puente de pywebview aparece un poco después de cargar la página (evento pywebviewready) */
function pywebviewApi(): Promise<PywebviewApi> {
  const w = window as unknown as PywebviewWindow;
  if (w.pywebview?.api?.folders) return Promise.resolve(w.pywebview.api as PywebviewApi);
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error('La app no responde: ciérrala y vuelve a abrirla')), 15000);
    window.addEventListener(
      'pywebviewready',
      () => {
        window.clearTimeout(timer);
        resolve(w.pywebview!.api as PywebviewApi);
      },
      { once: true }
    );
  });
}

const pywebviewBridge: Bridge = {
  postMessage: async (msg: string) => {
    const reply = JSON.parse(await (await pywebviewApi()).folders(msg)) as { ok: boolean; reply?: unknown; error?: string };
    if (!reply.ok) throw new Error(reply.error || 'Error de la Carpeta madre');
    return JSON.stringify(reply.reply);
  },
};

export const foldersBridge = (): Bridge | undefined =>
  (window as unknown as { webkit?: { messageHandlers?: { folders?: Bridge } } }).webkit?.messageHandlers
    ?.folders ?? (isPywebviewApp ? pywebviewBridge : isAndroidApp() ? androidBridge : undefined);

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
