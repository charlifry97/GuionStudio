import { describe, expect, it } from 'vitest';
import { openWithKey, openWithPassword, sealWithKey, sealWithPassword } from '../src/lib/seal';

const SECRET = 'INT. BAR - NOCHE · ñ 🎬'.repeat(50);

describe('contraseña', () => {
  it('se abre con ella y no sin ella', async () => {
    const sealed = await sealWithPassword(SECRET, 'mar azul');
    expect(JSON.stringify(sealed)).not.toContain('BAR');
    expect(await openWithPassword(sealed, 'mar azul')).toBe(SECRET);
    expect(await openWithPassword(sealed, 'mar rojo')).toBeNull();
  });
  it('dos veces lo mismo no sale igual, y si se toca no se abre', async () => {
    const [a, b] = [await sealWithPassword('x', 'p'), await sealWithPassword('x', 'p')];
    expect(a.data).not.toBe(b.data);
    expect(await openWithPassword({ ...a, iv: b.iv }, 'p')).toBeNull();
    expect(await openWithPassword({ ...a, rounds: 1e12 }, 'p')).toBeNull();
  });
});
describe('llave del enlace', () => {
  it('la llave va aparte y vale para una dirección web', async () => {
    const { bytes, key } = await sealWithKey(SECRET);
    expect(key).toMatch(/^[\w-]{43}$/);
    expect(new TextDecoder().decode(bytes)).not.toContain('BAR');
    expect(await openWithKey(bytes, key)).toBe(SECRET);
    expect(await openWithKey(bytes, (await sealWithKey('x')).key)).toBeNull();
    expect(await openWithKey(bytes.slice(0, 5), key)).toBeNull();
    expect(await openWithKey(bytes, 'mala')).toBeNull();
  });
});
