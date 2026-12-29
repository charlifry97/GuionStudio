import { describe, expect, it } from 'vitest';
import { unlockPack } from '../src/lib/received';
import { sealWithPassword } from '../src/lib/seal';
import { makePack } from '../src/lib/review';
import { createDocFromProject } from '../src/lib/documents';
import { parseImportedFile } from '../src/lib/storage';

const plain = JSON.stringify(makePack(createDocFromProject(parseImportedFile('INT. CASA - DÍA\n\nAna lee.', 'x.txt').project), { from: 'Ana', to: 'Marta', mode: 'edit', message: '', include: { story: true, people: true, cards: false, comments: false } }));
const sealed = async (text = plain) => JSON.stringify({ application: 'GuionStudio', pack: 1, sealed: await sealWithPassword(text, 'mar azul') });
const why = (p: Promise<unknown>) => p.then(() => 'abierto', (e: Error) => e.message);

describe('abrir lo que manda otra persona', () => {
  it('sin contraseña se abre aunque se haya escrito una de más', async () => {
    expect((await unlockPack(plain, '')).kind).toBe('send');
    expect((await unlockPack(plain, 'sobra')).kind).toBe('send');
  });
  it('con contraseña: la pide, avisa si no es y abre con la buena', async () => {
    const raw = await sealed();
    expect(await why(unlockPack(raw, ''))).toBe('need-password');
    expect(await why(unlockPack(raw, 'mar'))).toBe('bad-password');
    expect(await unlockPack(raw, 'mar azul')).toMatchObject({ kind: 'send', from: 'Ana' });
  });
  it('lo que no es un paquete se dice', async () => {
    expect(await why(unlockPack('hola', ''))).toBe('not-pack');
    expect(await why(unlockPack(await sealed('hola'), 'mar azul'))).toBe('not-pack');
  });
});
