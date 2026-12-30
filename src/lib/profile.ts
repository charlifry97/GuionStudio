// El perfil del escritor de este equipo: sus datos, su número y sus llaves. En el ordenador vive en un
// archivo que solo puede leer su usuario; en el móvil, en el almacén privado de la aplicación.
import { useSyncExternalStore } from 'react';
import { isMobileApp } from './androidBridge';
import { saveMyName } from './collaborators';
import { folderRequest, foldersBridge } from './folderBridge';
import { loadIdentity, saveIdentity } from './lanBase';
import { mailbox } from './mailbox';
import { publishCard, retireCard } from './post';
import { backupKeys, createKeys, readMe, restoreKeys, signJson, verifyJson, type Contact, type Me, type Says, type Verdict } from './writerId';

export interface ProfileData {
  name: string;
  artistic?: string;
  email?: string;
  phone?: string;
  city?: string;
  web?: string;
  registry?: string;
  /** El contacto acompaña a lo que se firma y se envía */
  share: boolean;
  /** Recibir por internet con el número */
  online: boolean;
}
export interface Own {
  me: Me;
  data: ProfileData;
  /** Cuándo se dejaron en el buzón las llaves públicas */
  published?: number;
}
export type ProfileState = 'loading' | 'none' | 'ok' | 'damaged';
const KEY = 'guionstudio.profile.v1';
const LATER = 'guionstudio.profile.later.v1';
const DAY = 86_400_000;
export const CONTACT = ['email', 'phone', 'city', 'web', 'registry'] as const;

let own: Own | null = null;
let state: ProfileState = 'loading';
const watchers = new Set<() => void>();
const set = (next: Own | null, how: ProfileState) => {
  own = next;
  state = how;
  watchers.forEach((w) => w());
};
const watch = (w: () => void) => {
  watchers.add(w);
  return () => void watchers.delete(w);
};
export const myself = (): Own | null => own;
export const useMyself = (): Own | null => useSyncExternalStore(watch, myself, myself);
export const useProfileState = (): ProfileState => useSyncExternalStore(watch, () => state, () => state);
/** Como si el programa se acabara de abrir */
export const forgetProfileInMemory = () => set(null, 'loading');

const onDisk = () => Boolean(foldersBridge()) && !isMobileApp();
const read = async (): Promise<string> => (onDisk() ? ((await folderRequest('', 'profile-read')).text ?? '') : (localStorage.getItem(KEY) ?? ''));
async function write(next: Own): Promise<void> {
  const text = JSON.stringify({ v: 1, ...next });
  if (onDisk()) await folderRequest('', 'profile-write', { text });
  else localStorage.setItem(KEY, text);
}

const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
function cleanData(v: unknown): ProfileData {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const rest = Object.fromEntries((['artistic', ...CONTACT] as const).map((k) => [k, text(o[k])] as const).filter(([, x]) => x));
  return { name: text(o.name, 80), ...rest, share: o.share === true, online: o.online !== false };
}
/** El nombre que ven los demás */
export const penName = (d: ProfileData): string => d.artistic?.slice(0, 80) || d.name;
const contactOf = (d: ProfileData): Contact => Object.fromEntries(CONTACT.map((k) => [k, d[k]] as const).filter(([, v]) => v));
export const contactLine = (d: ProfileData): string => CONTACT.map((k) => d[k]).filter(Boolean).join(' · ');
export const whatISay = (d: ProfileData): Says => ({ name: penName(d), ...(d.share ? { contact: contactOf(d) } : {}) });

export async function loadProfile(): Promise<ProfileState> {
  try {
    const raw = await read();
    if (!raw) set(null, 'none');
    else {
      const o = JSON.parse(raw) as Record<string, unknown>;
      const me = o.me ? await readMe(o.me) : null;
      const data = cleanData(o.data);
      if (me && data.name) set({ me, data, ...(typeof o.published === 'number' ? { published: o.published } : {}) }, 'ok');
      // Retirado: se guardan los datos, pero ya no hay número
      else set(null, o.me ? 'damaged' : 'none');
    }
  } catch {
    set(null, 'damaged');
  }
  return state;
}

/** El nombre ya no hay que escribirlo en ningún otro sitio */
function spread(d: ProfileData): void {
  saveMyName(penName(d));
  const lan = loadIdentity();
  // Solo se sincroniza entre equipos con el mismo autor: si ya hay uno, no se toca
  if (!lan.author) saveIdentity({ ...lan, author: penName(d) });
}
async function keep(next: Own): Promise<Own> {
  await write(next);
  set(next, 'ok');
  spread(next.data);
  return next;
}
export const createProfile = async (data: ProfileData): Promise<Own> => keep({ me: await createKeys(), data: cleanData(data) });
export const updateProfile = async (data: ProfileData): Promise<Own> => keep({ ...own!, data: cleanData(data) });
export const backupProfile = (password: string): Promise<string> => backupKeys(own!.me, own!.data, password);
/** Trae el perfil de una copia. `false`: no es esa contraseña o el archivo no es una copia */
export async function restoreProfile(raw: string, password: string): Promise<boolean> {
  const got = await restoreKeys(raw, password);
  if (!got) return false;
  await keep({ me: got.me, data: cleanData(got.data) });
  return true;
}

// ── Otro dispositivo de la misma persona: solo por la red local, cifrado (wifi.ts) ──

export const forDevice = (): string => JSON.stringify({ application: 'GuionStudio', device: 1, ...own! });
export interface Offer {
  number: string;
  name: string;
  own: Own;
}
/** Comprueba la firma que llega de otro dispositivo, sin guardarla. `null`: no vale */
export async function fromDevice(raw: string): Promise<Offer | null> {
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    const me = o.device === 1 ? await readMe(o.me) : null;
    const data = cleanData(o.data);
    if (!me || !data.name) return null;
    return { number: me.number, name: penName(data), own: { me, data, ...(typeof o.published === 'number' ? { published: o.published } : {}) } };
  } catch {
    return null;
  }
}
export const takeFromDevice = (offer: Offer): Promise<Own> => keep(offer.own);

/** Deja en el buzón las llaves públicas para poder recibir; se renueva cada tres meses */
export async function publishIfNeeded(box = mailbox(), net?: typeof fetch): Promise<void> {
  if (!own?.data.online || !box || (own.published && Date.now() - own.published < 90 * DAY)) return;
  const mine = own;
  await publishCard(mine.me, box, net);
  if (own?.me.number === mine.me.number) await keep({ ...own, published: Date.now() });
}
/** Para siempre: ese número deja de recibir y en este equipo se borran sus llaves */
export async function retireProfile(box = mailbox(), net?: typeof fetch): Promise<void> {
  if (!own) return;
  if (own.published)
    await retireCard(own.me, box, net).catch((e: Error) => {
      if (e.message !== 'retired' && e.message !== 'no-writer') throw e;
    });
  const blank = JSON.stringify({ v: 1, me: null, data: own.data });
  if (onDisk()) await folderRequest('', 'profile-write', { text: blank });
  else localStorage.setItem(KEY, blank);
  set(null, 'none');
}

/** «Ahora no»: no se vuelve a ofrecer al abrir el programa */
export const askedLater = (): boolean => localStorage.getItem(LATER) === '1';
export function askLater(): void {
  try {
    localStorage.setItem(LATER, '1');
  } catch {
    // Sin sitio: se volverá a ofrecer
  }
}

// ── Firma ──

/** Firma lo propio. El guion de otra persona, o sin perfil, queda como está: guardar nunca depende de esto */
export async function signOwn<T extends object>(o: T): Promise<T> {
  if (!own || 'reviewing' in o) return o;
  try {
    return await signJson(o, own.me, whatISay(own.data));
  } catch (e) {
    console.info('Se guarda sin firmar:', e);
    return o;
  }
}
/** La firma de un archivo, tal como está en disco */
export async function fileVerdict(raw: string): Promise<Verdict> {
  if (!raw.includes('"signed"')) return { state: 'none' };
  try {
    return await verifyJson(JSON.parse(raw));
  } catch {
    return { state: 'none' };
  }
}
