// Enviar un guion con un enlace. El paquete se cierra aquí; el buzón guarda algo que no puede leer y
// la llave viaja en la parte del enlace que el navegador no manda a ningún servidor.
import { toBase64, fromBase64 } from './folderBridge';
import { openWithKey, sealWithKey } from './seal';

/** El buzón de GuionStudio (carpeta buzon/). Vacío: no se ofrece el enlace */
const DEFAULT_BOX = 'https://guionstudio-buzon.guionstudio.workers.dev';
const PAGE = 'https://charlifry97.github.io/GuionStudio/revisar.html';
export const LINK_DAYS = 14;
const MAX = 5 * 1024 * 1024;

const BOX = 'guionstudio.mailbox.v1';
const LINKS = 'guionstudio.links.v1';
const str = (v: unknown): v is string => typeof v === 'string';
const safe = (url: string) => /^https:\/\/[^/?#\s@]+$/.test(url) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url);
export const cleanBox = (text: string): string | null => {
  const s = text.trim().replace(/\/+$/, '');
  return safe(s) ? s : null;
};
export function mailbox(): string {
  try {
    return cleanBox(localStorage.getItem(BOX) ?? '') ?? DEFAULT_BOX;
  } catch {
    return DEFAULT_BOX;
  }
}
/** Otro buzón distinto del de siempre; vacío: el de GuionStudio */
export const saveMailbox = (url: string) => (url ? localStorage.setItem(BOX, url) : localStorage.removeItem(BOX));

export interface OpenLink {
  box: string;
  id: string;
  key: string;
}
export interface SentLink extends OpenLink {
  owner: string;
  url: string;
  title: string;
  to: string;
  at: number;
  /** Revisiones ya incorporadas */
  taken: string[];
}
const url64 = (b: Uint8Array) => toBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = (n: number) => url64(crypto.getRandomValues(new Uint8Array(n)));

export function parseLink(text: string): OpenLink | null {
  const m = text.trim().match(/#v1\.([\w-]{22})\.([\w-]{43})\.([\w+/=-]+)$/);
  if (!m) return null;
  try {
    const box = new TextDecoder().decode(fromBase64(m[3].replace(/-/g, '+').replace(/_/g, '/')));
    return safe(box) ? { id: m[1], key: m[2], box } : null;
  } catch {
    return null;
  }
}

export function loadLinks(): SentLink[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LINKS) ?? '[]');
    const alive = Date.now() - LINK_DAYS * 86_400_000;
    return Array.isArray(raw)
      ? raw.filter((l): l is SentLink => [l?.box, l?.id, l?.key, l?.owner, l?.url, l?.title, l?.to].every(str) && safe(l.box) && l.at > alive && Array.isArray(l.taken))
      : [];
  } catch {
    return [];
  }
}
const saveLinks = (list: SentLink[]) => localStorage.setItem(LINKS, JSON.stringify(list));

type Net = typeof fetch;
const go: Net = (...a) => fetch(...a);
/** Errores: offline, busy (demasiados envíos), too-big, gone, bad-link, failed */
async function call(net: Net, url: string, init?: RequestInit): Promise<Response> {
  let r: Response;
  try {
    r = await net(url, { ...init, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  } catch {
    throw new Error('offline');
  }
  if (r.ok) return r;
  throw new Error(r.status === 404 ? 'gone' : r.status === 413 ? 'too-big' : r.status === 429 ? 'busy' : 'failed');
}
const body = (b: Uint8Array) => b as unknown as BodyInit;

export async function createLink(what: { raw: string; title: string; to: string }, box = mailbox(), net: Net = go): Promise<SentLink> {
  const { bytes, key } = await sealWithKey(what.raw);
  if (bytes.length > MAX) throw new Error('too-big');
  const [id, owner] = [random(16), random(32)];
  await call(net, `${box}/p/${id}`, { method: 'PUT', body: body(bytes), headers: { 'X-GS-Owner': owner } });
  const url = `${PAGE}#v1.${id}.${key}.${url64(new TextEncoder().encode(box))}`;
  const link: SentLink = { box, id, key, owner, url, title: what.title, to: what.to, at: Date.now(), taken: [] };
  saveLinks([link, ...loadLinks()]);
  return link;
}

const later = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export async function fetchPack(link: OpenLink, net: Net = go, { wait = later }: { wait?: (ms: number) => Promise<void> } = {}): Promise<string> {
  // Lo recién enviado puede tardar un minuto en verse desde otro lugar
  for (let n = 0; ; n++) {
    try {
      const r = await call(net, `${link.box}/p/${link.id}`);
      const text = await openWithKey(new Uint8Array(await r.arrayBuffer()), link.key);
      if (text === null) throw new Error('bad-link');
      return text;
    } catch (e) {
      if ((e as Error).message !== 'gone' || n >= 12) throw e;
      await wait(6000);
    }
  }
}
export async function sendReturn(link: OpenLink, raw: string, net: Net = go): Promise<void> {
  const { bytes } = await sealWithKey(raw, link.key);
  if (bytes.length > MAX) throw new Error('too-big');
  await call(net, `${link.box}/p/${link.id}/r`, { method: 'POST', body: body(bytes) });
}

/** Devuelve por el enlace por el que llegó (`null`); si no lo hay o ya no existe, con uno nuevo para mandarlo */
export async function returnByLink(via: OpenLink | null, what: { raw: string; title: string; to: string }, box = mailbox(), net: Net = go): Promise<SentLink | null> {
  if (via)
    try {
      await sendReturn(via, what.raw, net);
      return null;
    } catch (e) {
      if ((e as Error).message !== 'gone' || !box) throw e;
    }
  return createLink(what, box, net);
}

export interface Returned {
  link: string;
  id: string;
  raw: string;
}
/** Lo que han devuelto y aún no se ha incorporado */
export async function collectReturns(net: Net = go): Promise<{ found: Returned[]; failed: number }> {
  const found: Returned[] = [];
  let failed = 0;
  for (const link of loadLinks()) {
    const headers = { 'X-GS-Owner': link.owner };
    try {
      const ids: unknown = await (await call(net, `${link.box}/p/${link.id}/r`, { headers })).json();
      for (const id of Array.isArray(ids) ? ids.filter(str) : []) {
        if (link.taken.includes(id)) continue;
        const r = await call(net, `${link.box}/p/${link.id}/r/${id}`, { headers });
        const raw = await openWithKey(new Uint8Array(await r.arrayBuffer()), link.key);
        if (raw !== null) found.push({ link: link.id, id, raw });
      }
    } catch {
      failed += 1;
    }
  }
  return { found, failed };
}
export const markTaken = (r: Returned) => saveLinks(loadLinks().map((l) => (l.id === r.link ? { ...l, taken: [...l.taken, r.id] } : l)));
export async function cancelLink(link: SentLink, net: Net = go): Promise<void> {
  try {
    await call(net, `${link.box}/p/${link.id}`, { method: 'DELETE', headers: { 'X-GS-Owner': link.owner } });
  } catch (e) {
    // Si ya no está, está anulado
    if ((e as Error).message !== 'gone') throw e;
  }
  saveLinks(loadLinks().filter((l) => l.id !== link.id));
}

// ── Lo que se ha abierto con un enlace: se devuelve por el mismo camino ──

const OPENED = 'guionstudio.opened.v1';
const opened = (): Record<string, OpenLink> => {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(OPENED) ?? '{}');
    return raw && typeof raw === 'object' ? (raw as Record<string, OpenLink>) : {};
  } catch {
    return {};
  }
};
export const rememberOpened = (pack: string, link: OpenLink) =>
  localStorage.setItem(OPENED, JSON.stringify(Object.fromEntries([[pack, link] as const, ...Object.entries(opened()).filter(([k]) => k !== pack)].slice(0, 30))));
export function openedLink(pack: string): OpenLink | null {
  const l = opened()[pack];
  return l && [l.box, l.id, l.key].every(str) && safe(l.box) ? { box: l.box, id: l.id, key: l.key } : null;
}
