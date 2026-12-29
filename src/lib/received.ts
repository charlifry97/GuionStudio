// Abrir de una vez lo que manda otra persona, con o sin contraseña.
import { readPack, type Pack } from './review';
import { fileVerdict } from './profile';
import { openWithPassword } from './seal';

/** Errores: need-password, bad-password, newer (hecho con una versión posterior) y not-pack */
export async function unlockPack(raw: string, password: string): Promise<Pack> {
  const outer = readPack(raw);
  if (!outer) throw new Error('not-pack');
  if (!('locked' in outer)) return withSender(outer, raw);
  if (outer.locked === 'newer') throw new Error('newer');
  if (!password) throw new Error('need-password');
  const text = await openWithPassword(outer.locked, password);
  if (text === null) throw new Error('bad-password');
  const inside = readPack(text);
  if (!inside || 'locked' in inside) throw new Error('not-pack');
  return withSender(inside, text);
}
/** Quién firma el paquete, o si lo cambiaron después de firmarlo */
export async function withSender<P extends Pack>(pack: P, raw: string): Promise<P> {
  const v = await fileVerdict(raw);
  if (v.state === 'ok') return { ...pack, by: { number: v.by.number, name: v.by.name } };
  return v.state === 'changed' ? { ...pack, tampered: true } : pack;
}
