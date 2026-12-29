// Intercambiar paquetes con otra persona por el mismo wifi. Un equipo de escritorio espera y el otro
// (móvil u ordenador) se conecta. Del código salen dos cosas: la entrada, que es lo único que viaja, y la
// llave con la que se cierra todo. El servidor del PC solo mueve sobres que no puede leer.
import { hashOf } from './hash';
import { androidLan, type LanHost } from './androidBridge';
import { folderRequest, fromBase64, toBase64 } from './folderBridge';
import { newId } from './sceneCards';
import { openWithKey, sealWithKey } from './seal';

export const COLLAB_PORT = 47832;

// ── Código ──

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const grouped = (s: string) => s.replace(/(.{4})(?=.)/g, '$1-');
export const newCode = (): string => grouped([...crypto.getRandomValues(new Uint8Array(12))].map((b) => ALPHABET[b & 31]).join(''));
export function normalCode(text: string): string | null {
  const s = text.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[\s-]/g, '');
  return s.length === 12 && [...s].every((c) => ALPHABET.includes(c)) ? grouped(s) : null;
}
export interface Door {
  token: string;
  key: string;
}
const urlSafe = (b: Uint8Array) => toBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** Lento a propósito: con la entrada en la mano no se puede ir probando códigos */
export async function doorOf(code: string): Promise<Door> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  const part = async (what: string) =>
    urlSafe(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(`guionstudio-wifi-${what}`), iterations: 310_000 }, base, 256)));
  const [token, key] = await Promise.all([part('entrada'), part('llave')]);
  return { token, key };
}

// ── Personas ya conectadas alguna vez ──

export interface Partner extends Door {
  name: string;
  /** Equipo al que se llama; sin él, es alguien que se conecta a este */
  host?: string;
}
const PARTNERS = 'guionstudio.wifi.v1';
const str = (v: unknown): v is string => typeof v === 'string';
export function loadPartners(): Partner[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(PARTNERS) ?? '[]');
    return Array.isArray(raw) ? raw.filter((p): p is Partner => str(p?.name) && str(p.token) && str(p.key) && (p.host === undefined || str(p.host))) : [];
  } catch {
    return [];
  }
}
// ── Lo recibido que aún no se ha abierto ──
// Quien lo envía ya ve que ha llegado: se guarda antes de decírselo, por si se cancela.

export interface Received {
  id: string;
  from: string;
  title: string;
  at: number;
  raw: string;
}
const RECEIVED = 'guionstudio.wifi.received.v1';
export function loadReceived(): Received[] {
  try {
    const all: unknown = JSON.parse(localStorage.getItem(RECEIVED) ?? '[]');
    return Array.isArray(all) ? all.filter((r): r is Received => [r?.id, r?.from, r?.title, r?.raw].every(str)) : [];
  } catch {
    return [];
  }
}
/** `null` si no cabe */
export function keepReceived(item: Omit<Received, 'id' | 'at'>): string | null {
  const id = hashOf(item.raw);
  try {
    localStorage.setItem(RECEIVED, JSON.stringify([{ ...item, id, at: Date.now() }, ...loadReceived().filter((r) => r.id !== id)]));
    return id;
  } catch {
    return null;
  }
}
export function dropReceived(id: string): void {
  try {
    localStorage.setItem(RECEIVED, JSON.stringify(loadReceived().filter((r) => r.id !== id)));
  } catch {
    // Seguirá en la lista: se puede quitar otra vez
  }
}

const savePartners = (list: Partner[]) => {
  try {
    localStorage.setItem(PARTNERS, JSON.stringify(list.slice(0, 30)));
  } catch {
    // Sin sitio: la próxima vez habrá que usar otro código
  }
};
const isHost = (p: Partner) => p.host !== undefined;
const rememberPartner = (p: Partner) => savePartners([p, ...loadPartners().filter((x) => x.token !== p.token || isHost(x) !== isHost(p))]);
export const forgetPartner = (token: string) => savePartners(loadPartners().filter((p) => p.token !== token));

// ── Sobres ──

interface Letter {
  /** De qué lado viene: un sobre propio devuelto no se toma por uno del otro */
  side: 'host' | 'guest';
  id?: string;
  name: string;
  title?: string;
  raw?: string;
  /** Conexión entre dos dispositivos de la misma persona, para llevar su firma */
  own?: boolean;
}
/** `own`: código nuevo cada vez, y ni se usan ni se guardan las personas de la colaboración */
export interface WifiOptions {
  own?: boolean;
}
const seal = async (l: Letter, key: string) => toBase64((await sealWithKey(JSON.stringify(l), key)).bytes);
async function unseal(data: string, key: string, side: Letter['side'], id?: string): Promise<Letter | null> {
  try {
    const text = await openWithKey(fromBase64(data), key);
    const l = text === null ? null : (JSON.parse(text) as Letter);
    return l && l.side === side && l.id === id && str(l.name) ? { ...l, name: l.name.trim().slice(0, 80) || '?' } : null;
  } catch {
    return null;
  }
}

// ── Conversación ──

export type Answer = 'waiting' | 'yes' | 'no';
export interface Incoming {
  id: string;
  from: string;
  title: string;
  raw: string;
}
export interface WifiState {
  /** Solo quien espera: lo que tiene que escribir una persona nueva */
  code: string;
  addresses: string[];
  people: { token: string; name: string; here: boolean }[];
  incoming: Incoming[];
  sent: Record<string, Answer>;
}
export interface WifiSession {
  state: () => WifiState;
  poll: () => Promise<void>;
  send: (token: string, raw: string, title: string) => Promise<string>;
  answer: (id: string, yes: boolean) => Promise<void>;
  /** Tras olvidar a alguien */
  refresh: () => Promise<void>;
  close: () => Promise<void>;
}
const toIncoming = (id: string, l: Letter): Incoming => ({ id, from: l.name, title: String(l.title ?? ''), raw: String(l.raw ?? '') });

export interface HostStatus {
  addresses: string[];
  doors: { token: string; hello: string; ago: number | null }[];
  items: { token: string; id: string }[];
  answers: Record<string, string>;
}
type Doors = { token: string; hello: string }[];
export interface HostWire {
  start: (doors: Doors) => Promise<unknown>;
  doors: (doors: Doors) => Promise<unknown>;
  status: () => Promise<HostStatus>;
  read: (id: string) => Promise<string>;
  send: (token: string, id: string, data: string) => Promise<unknown>;
  answer: (id: string, a: 'yes' | 'no') => Promise<unknown>;
  stop: () => Promise<unknown>;
}

export async function hostSession(wire: HostWire, me: string, { own = false }: WifiOptions = {}): Promise<WifiSession> {
  const state: WifiState = { code: newCode(), addresses: [], people: [], incoming: [], sent: {} };
  let fresh = await doorOf(state.code);
  let mine: Partner[] = [];
  const known = () => (own ? mine : loadPartners().filter((p) => !isHost(p)));
  const remember = (p: Partner) => (own ? void (mine = [p, ...mine.filter((x) => x.token !== p.token)]) : rememberPartner(p));
  const seen = new Set<string>();
  const doors = () => Promise.all([...known(), fresh].map(async (d) => ({ token: d.token, hello: await seal({ side: 'host', name: me, own }, d.key) })));
  await wire.start(await doors());

  const poll = async () => {
    const s = await wire.status();
    state.addresses = s.addresses;
    const people = known();
    let used = false;
    for (const d of s.doors) {
      if (!d.hello) continue;
      const partner = people.find((p) => p.token === d.token) ?? (d.token === fresh.token ? fresh : null);
      const hi = partner && (await unseal(d.hello, partner.key, 'guest'));
      if (!hi || Boolean(hi.own) !== own) continue;
      if (partner === fresh) used = true;
      if (partner === fresh || (partner as Partner).name !== hi.name) remember({ token: partner.token, key: partner.key, name: hi.name });
    }
    if (used) {
      // El código ya es de esa persona: la siguiente tendrá el suyo
      state.code = newCode();
      fresh = await doorOf(state.code);
      await wire.doors(await doors());
    }
    state.people = known().map((p) => {
      const ago = s.doors.find((d) => d.token === p.token)?.ago ?? null;
      return { token: p.token, name: p.name, here: ago !== null && ago < 8 };
    });
    for (const i of s.items) {
      if (seen.has(i.id)) continue;
      seen.add(i.id);
      const from = known().find((p) => p.token === i.token);
      const l = from && (await unseal(await wire.read(i.id), from.key, 'guest', i.id));
      if (l) state.incoming = [...state.incoming, toIncoming(i.id, l)];
      else await wire.answer(i.id, 'no');
    }
    for (const [id, a] of Object.entries(s.answers)) if (id in state.sent) state.sent = { ...state.sent, [id]: a === 'yes' ? 'yes' : 'no' };
  };
  await poll();
  return {
    state: () => ({ ...state }),
    poll,
    refresh: async () => {
      await wire.doors(await doors());
      await poll();
    },
    send: async (token, raw, title) => {
      const p = known().find((x) => x.token === token);
      if (!p) throw new Error('gone');
      const id = newId();
      await wire.send(token, id, await seal({ side: 'host', id, name: me, title, raw }, p.key));
      state.sent = { ...state.sent, [id]: 'waiting' };
      return id;
    },
    answer: async (id, yes) => {
      await wire.answer(id, yes ? 'yes' : 'no');
      state.incoming = state.incoming.filter((i) => i.id !== id);
    },
    close: async () => void (await wire.stop()),
  };
}

export interface Exchange {
  hello?: string;
  send?: { id: string; data: string }[];
  have?: string[];
  answers?: Record<string, 'yes' | 'no'>;
}
export interface Reply {
  hello: string;
  items: { id: string; data: string }[];
  have: string[];
  answers: Record<string, string>;
}
export type GuestWire = (ip: string, token: string, body: Exchange) => Promise<{ status: number; reply: Reply | null }>;

/** ¿Es una dirección de la red de casa? */
const isLocal = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|127\.)\d+(\.\d+)+$/.test(ip.trim());
/** Errores: `not-lan`, `bad-code` (no es ese código o esa persona ya no te espera), `other-door` (espera para otra cosa) o el de la red */
export async function guestSession(wire: GuestWire, host: { ip: string; id: string }, me: string, how: { code: string } | { partner: Partner }, { own = false }: WifiOptions = {}): Promise<WifiSession> {
  if (own && !isLocal(host.ip)) throw new Error('not-lan');
  const code = 'code' in how ? normalCode(how.code) : null;
  if ('code' in how && !code) throw new Error('bad-code');
  const door: Door = 'partner' in how ? how.partner : await doorOf(code!);
  const first = await wire(host.ip, door.token, { hello: await seal({ side: 'guest', name: me, own }, door.key) });
  const hi = first.reply && (await unseal(first.reply.hello, door.key, 'host'));
  if (first.status === 401 || !hi) throw new Error('bad-code');
  // Cada cosa por su sitio: una firma nunca llega a quien solo colabora
  if (Boolean(hi.own) !== own) throw new Error('other-door');
  if (!own) rememberPartner({ token: door.token, key: door.key, name: hi.name, host: host.id });
  const state: WifiState = { code: '', addresses: [], people: [{ token: door.token, name: hi.name, here: true }], incoming: [], sent: {} };
  const outbox = new Map<string, string>();
  const have: string[] = [];
  const answers: Record<string, 'yes' | 'no'> = {};
  const here = (yes: boolean) => {
    state.people = [{ ...state.people[0], here: yes }];
  };

  const read = async (reply: Reply) => {
    for (const id of reply.have) outbox.delete(id);
    for (const [id, a] of Object.entries(reply.answers)) if (id in state.sent) state.sent = { ...state.sent, [id]: a === 'yes' ? 'yes' : 'no' };
    for (const i of reply.items) {
      if (have.includes(i.id)) continue;
      have.push(i.id);
      const l = await unseal(i.data, door.key, 'host', i.id);
      if (l) state.incoming = [...state.incoming, toIncoming(i.id, l)];
      else answers[i.id] = 'no';
    }
  };
  let turn: Promise<void> = Promise.resolve();
  const exchange = async () => {
    try {
      const { status, reply } = await wire(host.ip, door.token, { send: [...outbox].map(([id, data]) => ({ id, data })), have: [...have], answers: { ...answers } });
      here(status === 200);
      if (reply && status === 200) await read(reply);
    } catch {
      // Sin red un momento: lo que falte sale en la siguiente vuelta
      here(false);
    }
  };
  /** De una en una, para no mandar dos veces lo mismo a la vez */
  const poll = () => (turn = turn.then(exchange));
  await read(first.reply!);
  return {
    state: () => ({ ...state }),
    poll,
    refresh: poll,
    send: async (_token, raw, title) => {
      const id = newId();
      outbox.set(id, await seal({ side: 'guest', id, name: me, title, raw }, door.key));
      state.sent = { ...state.sent, [id]: 'waiting' };
      await poll();
      return id;
    },
    answer: async (id, yes) => {
      answers[id] = yes ? 'yes' : 'no';
      state.incoming = state.incoming.filter((i) => i.id !== id);
      await poll();
    },
    close: async () => undefined,
  };
}

// ── Los cables de verdad ──

const ask = async <T,>(action: string, extra: Record<string, string> = {}): Promise<T> => (await folderRequest('', action, extra)) as unknown as T;
const MY_ID = 'guionstudio.wifi.id.v1';
const myId = () => {
  const id = localStorage.getItem(MY_ID) ?? newId();
  localStorage.setItem(MY_ID, id);
  return id;
};
export const pcWire: HostWire = {
  start: async (doors) => {
    const s = await ask<{ running?: boolean }>('colab-start', { doors: JSON.stringify(doors), id: myId() });
    // Un lanzador anterior contesta con la lista de carpetas
    if (!s?.running) throw new Error('old-launcher');
  },
  doors: (doors) => ask('colab-doors', { doors: JSON.stringify(doors) }),
  status: () => ask('colab-status'),
  read: async (id) => (await ask<{ data: string }>('colab-read', { id })).data,
  send: (token, id, data) => ask('colab-send', { token, id, data }),
  answer: (id, answer) => ask('colab-answer', { id, answer }),
  stop: () => ask('colab-stop'),
};
export const netWire: GuestWire = async (ip, token, body) => {
  const phone = androidLan();
  const text = JSON.stringify(body);
  const r = phone
    ? await phone.request({ method: 'POST', url: `http://${ip}:${COLLAB_PORT}/gs-colab/cambio`, headers: { 'X-GS-Token': token, 'Content-Type': 'application/json' }, body: text })
    : await ask<{ status: number; body: string }>('colab-call', { ip, token, body: text });
  try {
    return { status: r.status, reply: r.status === 200 ? (JSON.parse(r.body) as Reply) : null };
  } catch {
    return { status: r.status, reply: null };
  }
};
export const findHosts = async (): Promise<LanHost[]> => {
  const phone = androidLan();
  return (phone ? await phone.scan({ port: COLLAB_PORT }) : await ask<{ hosts: LanHost[] }>('colab-scan')).hosts ?? [];
};
