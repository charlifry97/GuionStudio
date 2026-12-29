// Identidad de cada escritor: dos pares de llaves hechas en su equipo. De las públicas sale su número,
// así que nadie lo reparte y nadie puede usar el de otro. Una firma y la otra abre lo que le mandan.
import { fromBase64, toBase64 } from './folderBridge';
import { openWithPassword, sealWithPassword, type Sealed } from './seal';

export interface Card {
  sign: string;
  box: string;
}
export type Contact = Partial<Record<'artistic' | 'email' | 'phone' | 'city' | 'web' | 'registry', string>>;
export interface Me {
  number: string;
  card: Card;
  /** Privadas: solo se guardan en el equipo de su dueño */
  keys: { sign: JsonWebKey; box: JsonWebKey };
}
/** Lo que se dice de uno mismo al firmar */
export interface Says {
  name: string;
  contact?: Contact;
}
export interface Signer extends Says {
  number: string;
  card: Card;
  at: number;
}
export interface Signed extends Signer {
  v: 1;
  sig: string;
}
export type Verdict = { state: 'none' } | { state: 'ok'; by: Signer } | { state: 'changed'; by?: undefined };

const SIGN = { name: 'ECDSA', namedCurve: 'P-256' };
const BOX = { name: 'ECDH', namedCurve: 'P-256' };
const HOW = { name: 'ECDSA', hash: 'SHA-256' };
const buf = (u: Uint8Array) => u as unknown as BufferSource;
const enc = (s: string) => new TextEncoder().encode(s);
export const url64 = (b: Uint8Array) => toBase64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const from64 = (s: string) => fromBase64(s.replace(/-/g, '+').replace(/_/g, '/'));
const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

// ── Número: 19 cifras de las llaves y una de control ──

// Damm: descubre una cifra cambiada y dos cifras seguidas intercambiadas
const DAMM = ['0317598642', '7092154863', '4206871359', '1750983426', '6123045978', '3674209581', '5869720134', '8945362017', '9438617205', '2581436790'];
const control = (digits: string) => [...digits].reduce((c, d) => Number(DAMM[c][Number(d)]), 0);
/** Lento a propósito: encarece fabricar llaves hasta dar con el número de otro */
const ROUNDS = 5000;
async function numberOf(sign: Uint8Array, box: Uint8Array): Promise<string> {
  const both = new Uint8Array([...sign, ...box]);
  const base = await crypto.subtle.importKey('raw', buf(both), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: buf(enc('guionstudio-numero-1')), iterations: ROUNDS }, base, 256));
  let n = 0n;
  for (const b of bits) n = (n << 8n) | BigInt(b);
  const digits = (n % 10n ** 19n).toString().padStart(19, '0');
  return digits + control(digits);
}
export const showNumber = (n: string) => `GS ${n.replace(/(.{4})(?=.)/g, '$1 ')}`;
export function normalNumber(text: string): string | null {
  const s = text.trim().replace(/^gs/i, '').replace(/[\s.-]/g, '');
  return /^\d{20}$/.test(s) && control(s) === 0 ? s : null;
}
const known = new Map<string, string>();
/** Comprueba las llaves públicas y da su número; `null` si no valen */
export async function cardOf(card: unknown): Promise<{ number: string; card: Card } | null> {
  if (!isRecord(card) || typeof card.sign !== 'string' || typeof card.box !== 'string') return null;
  const { sign, box } = card;
  const key = `${sign}.${box}`;
  try {
    if (!known.has(key)) {
      const [s, b] = [from64(sign), from64(box)];
      if (s.length !== 65 || b.length !== 65 || url64(s) !== sign || url64(b) !== box) return null;
      await crypto.subtle.importKey('raw', buf(s), SIGN, false, ['verify']);
      await crypto.subtle.importKey('raw', buf(b), BOX, false, []);
      known.set(key, await numberOf(s, b));
    }
    return { number: known.get(key)!, card: { sign, box } };
  } catch {
    return null;
  }
}

export async function createKeys(): Promise<Me> {
  const sign = (await crypto.subtle.generateKey(SIGN, true, ['sign', 'verify'])) as CryptoKeyPair;
  const box = (await crypto.subtle.generateKey(BOX, true, ['deriveBits'])) as CryptoKeyPair;
  const raw = async (k: CryptoKey) => url64(new Uint8Array(await crypto.subtle.exportKey('raw', k)));
  const card = { sign: await raw(sign.publicKey), box: await raw(box.publicKey) };
  return {
    number: (await cardOf(card))!.number,
    card,
    keys: { sign: await crypto.subtle.exportKey('jwk', sign.privateKey), box: await crypto.subtle.exportKey('jwk', box.privateKey) },
  };
}
/** Un perfil leído del disco o de una copia; `null` si le falta algo o sus llaves no son las de su número */
export async function readMe(v: unknown): Promise<Me | null> {
  if (!isRecord(v) || !isRecord(v.keys)) return null;
  const good = await cardOf(v.card);
  const keys = v.keys as unknown as Me['keys'];
  if (!good || good.number !== v.number) return null;
  try {
    const probe = enc('prueba');
    const sig = await signBytes(keys.sign, probe);
    if (!(await verifyBytes(good.card, probe, sig))) return null;
    const pub = (await crypto.subtle.exportKey('jwk', await crypto.subtle.importKey('raw', buf(from64(good.card.box)), BOX, true, []))) as JsonWebKey;
    if (pub.x !== keys.box.x || pub.y !== keys.box.y) return null;
    await crypto.subtle.importKey('jwk', keys.box, BOX, false, ['deriveBits']);
    return { number: good.number, card: good.card, keys };
  } catch {
    return null;
  }
}

// ── Firma ──

async function signBytes(key: JsonWebKey, data: Uint8Array): Promise<string> {
  const k = await crypto.subtle.importKey('jwk', key, SIGN, false, ['sign']);
  return url64(new Uint8Array(await crypto.subtle.sign(HOW, k, buf(data))));
}
async function verifyBytes(card: Card, data: Uint8Array, sig: string): Promise<boolean> {
  const k = await crypto.subtle.importKey('raw', buf(from64(card.sign)), SIGN, false, ['verify']);
  return crypto.subtle.verify(HOW, k, buf(from64(sig)), buf(data));
}
/** Para pedir al buzón lo propio y para retirar el número */
export const signText = (me: Me, text: string) => signBytes(me.keys.sign, enc(text));

/** El mismo texto para el mismo contenido, esté en el orden que esté */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => canonical(x ?? null)).join(',')}]`;
  if (isRecord(v))
    return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}
const toSign = (o: object, signed: Omit<Signed, 'sig'>, purpose: string) => enc(`guionstudio-firma-1\n${purpose}\n${canonical({ ...o, signed })}`);

export async function signJson<T extends object>(o: T, me: Me, says: Says, purpose = 'archivo'): Promise<T & { signed: Signed }> {
  const contact = Object.fromEntries(Object.entries(says.contact ?? {}).filter(([, v]) => v));
  const signed = { v: 1 as const, number: me.number, card: me.card, name: says.name, at: Date.now(), ...(Object.keys(contact).length ? { contact } : {}) };
  return { ...o, signed: { ...signed, sig: await signBytes(me.keys.sign, toSign(o, signed, purpose)) } };
}
export async function verifyJson(o: unknown, purpose = 'archivo'): Promise<Verdict> {
  if (!isRecord(o) || o.signed === undefined) return { state: 'none' };
  const { signed, ...rest } = o;
  if (!isRecord(signed) || typeof signed.sig !== 'string') return { state: 'changed' };
  const { sig, ...data } = signed;
  try {
    const good = await cardOf(data.card);
    if (!good || good.number !== data.number || !(await verifyBytes(good.card, toSign(rest, data as Omit<Signed, 'sig'>, purpose), sig as string))) return { state: 'changed' };
  } catch {
    return { state: 'changed' };
  }
  const contact = isRecord(data.contact) ? Object.fromEntries(Object.entries(data.contact).filter(([, v]) => typeof v === 'string').map(([k, v]) => [k, (v as string).slice(0, 200)])) : null;
  return {
    state: 'ok',
    by: { number: data.number as string, card: data.card as Card, name: String(data.name ?? '').trim().slice(0, 80), at: Number(data.at) || 0, ...(contact ? { contact } : {}) },
  };
}

// ── Sobres: solo los abre su destinatario; quien los guarda no ve ni de quién son ──

async function shared(secret: CryptoKey, pub: Uint8Array, other: Uint8Array, eph: Uint8Array): Promise<CryptoKey> {
  const k = await crypto.subtle.importKey('raw', buf(pub), BOX, false, []);
  const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: k }, secret, 256);
  const base = await crypto.subtle.importKey('raw', bits, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: buf(new Uint8Array([...eph, ...other])), info: buf(enc('guionstudio-sobre-1')) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
/** `inside`: solo para comprobar que un contenido ajeno reenviado no cuela */
export async function sealTo(to: Card, text: string, me: Me, says: Says, inside?: string): Promise<Uint8Array> {
  const target = (await cardOf(to))!;
  const plain = inside ?? JSON.stringify(await signJson({ to: target.number, text }, me, says, 'sobre'));
  const pair = (await crypto.subtle.generateKey(BOX, true, ['deriveBits'])) as CryptoKeyPair;
  const eph = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const box = from64(to.box);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(iv) }, await shared(pair.privateKey, box, box, eph), buf(enc(plain))));
  const out = new Uint8Array(77 + data.length);
  out.set(eph);
  out.set(iv, 65);
  out.set(data, 77);
  return out;
}
export async function openEnvelope(bytes: Uint8Array, me: Me): Promise<{ text: string; by: Signer; inside: string } | null> {
  try {
    const eph = bytes.slice(0, 65);
    const secret = await crypto.subtle.importKey('jwk', me.keys.box, BOX, false, ['deriveBits']);
    const key = await shared(secret, eph, from64(me.card.box), eph);
    const inside = new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf(bytes.slice(65, 77)) }, key, buf(bytes.slice(77))));
    const o = JSON.parse(inside) as Record<string, unknown>;
    const v = await verifyJson(o, 'sobre');
    return v.state === 'ok' && o.to === me.number && typeof o.text === 'string' ? { text: o.text, by: v.by, inside } : null;
  } catch {
    return null;
  }
}

// ── Copia del perfil con contraseña ──

export async function backupKeys(me: Me, data: object, password: string): Promise<string> {
  return JSON.stringify({ application: 'GuionStudio', profile: 1, sealed: await sealWithPassword(JSON.stringify({ me, data }), password) });
}
export async function restoreKeys(raw: string, password: string): Promise<{ me: Me; data: unknown } | null> {
  try {
    const o = JSON.parse(raw) as { profile?: unknown; sealed?: Sealed };
    const text = o.profile === 1 && o.sealed ? await openWithPassword(o.sealed, password) : null;
    const inside = text === null ? null : (JSON.parse(text) as { me: unknown; data: unknown });
    const me = inside && (await readMe(inside.me));
    return me ? { me, data: inside!.data } : null;
  } catch {
    return null;
  }
}
