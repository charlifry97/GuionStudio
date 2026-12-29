// Cerrar un texto para que solo lo lea quien tenga la contraseña o la llave (AES-GCM del navegador).
import { fromBase64, toBase64 } from './folderBridge';

export interface Sealed {
  salt: string;
  iv: string;
  rounds: number;
  data: string;
}
const ROUNDS = 310_000;
const MAX_ROUNDS = 5_000_000;
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));
const buf = (u: Uint8Array) => u as unknown as BufferSource;

const encrypt = async (key: CryptoKey, iv: Uint8Array, text: string) =>
  new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(iv) }, key, new TextEncoder().encode(text)));
async function decrypt(key: CryptoKey, iv: Uint8Array, data: Uint8Array): Promise<string | null> {
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf(iv) }, key, buf(data)));
  } catch {
    // No es esa contraseña, o el contenido está dañado
    return null;
  }
}

async function fromPassword(password: string, salt: Uint8Array, rounds: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: buf(salt), iterations: rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function sealWithPassword(text: string, password: string): Promise<Sealed> {
  const [salt, iv] = [random(16), random(12)];
  const data = await encrypt(await fromPassword(password, salt, ROUNDS), iv, text);
  return { salt: toBase64(salt), iv: toBase64(iv), rounds: ROUNDS, data: toBase64(data) };
}
export async function openWithPassword(sealed: Sealed, password: string): Promise<string | null> {
  if (!Number.isInteger(sealed.rounds) || sealed.rounds < 1 || sealed.rounds > MAX_ROUNDS) return null;
  try {
    return await decrypt(await fromPassword(password, fromBase64(sealed.salt), sealed.rounds), fromBase64(sealed.iv), fromBase64(sealed.data));
  } catch {
    return null;
  }
}

// ── Con llave al azar, para los enlaces ──

const IV = 12;
const aes = (raw: Uint8Array) => crypto.subtle.importKey('raw', buf(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);
/** Base64 que se puede poner en una dirección web */
const toUrl = (bytes: Uint8Array) => toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromUrl = (s: string) => fromBase64(s.replace(/-/g, '+').replace(/_/g, '/'));

export async function sealWithKey(text: string, key?: string): Promise<{ bytes: Uint8Array; key: string }> {
  const raw = key ? fromUrl(key) : random(32);
  const iv = random(IV);
  const data = await encrypt(await aes(raw), iv, text);
  const bytes = new Uint8Array(IV + data.length);
  bytes.set(iv);
  bytes.set(data, IV);
  return { bytes, key: toUrl(raw) };
}
export async function openWithKey(bytes: Uint8Array, key: string): Promise<string | null> {
  try {
    const raw = fromUrl(key);
    if (raw.length !== 32 || bytes.length <= IV) return null;
    return await decrypt(await aes(raw), bytes.slice(0, IV), bytes.slice(IV));
  } catch {
    return null;
  }
}
