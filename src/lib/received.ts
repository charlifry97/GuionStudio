// Abrir de una vez lo que manda otra persona, con o sin contraseña.
import { readPack, type Pack } from './review';
import { openWithPassword } from './seal';

/** Errores: need-password, bad-password, newer (hecho con una versión posterior) y not-pack */
export async function unlockPack(raw: string, password: string): Promise<Pack> {
  const outer = readPack(raw);
  if (!outer) throw new Error('not-pack');
  if (!('locked' in outer)) return outer;
  if (outer.locked === 'newer') throw new Error('newer');
  if (!password) throw new Error('need-password');
  const text = await openWithPassword(outer.locked, password);
  if (text === null) throw new Error('bad-password');
  const inside = readPack(text);
  if (!inside || 'locked' in inside) throw new Error('not-pack');
  return inside;
}
