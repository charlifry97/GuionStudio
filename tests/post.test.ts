import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../buzon/worker.js';
import { fakeKV } from './fakeBox';
import { dropLetter, findCard, publishCard, readLetters, retireCard, sendLetter } from '../src/lib/post';
import { createKeys } from '../src/lib/writerId';

const BOX = 'https://buzon.test';
const [ana, luis, eva] = await Promise.all([createKeys(), createKeys(), createKeys()]);
let all: ReturnType<typeof fakeKV>['all'];
let net: typeof fetch;
beforeEach(() => {
  const f = fakeKV();
  all = f.all;
  net = ((url: string, init?: RequestInit) => worker.fetch(new Request(url, init), { PAQUETES: f.kv })) as unknown as typeof fetch;
});
const send = (text: string, to = luis) => sendLetter(ana, { name: 'Ana Secreta' }, to.number, text, BOX, net);

describe('enviar a un número', () => {
  it('llega solo a su dueño, y el buzón no sabe quién escribe ni qué', async () => {
    await publishCard(luis, BOX, net);
    await send('INT. CASA');
    const got = await readLetters(luis, BOX, net);
    expect(got.map((l) => [l.text, l.by.number, l.by.name])).toEqual([['INT. CASA', ana.number, 'Ana Secreta']]);
    const stored = [...all].map(([k, e]) => k + JSON.stringify(e.metadata) + new TextDecoder().decode(e.value)).join();
    for (const s of ['CASA', 'Secreta', ana.number, ana.card.sign]) expect(stored).not.toContain(s);
    // Hasta que se quita sigue esperando
    expect(await readLetters(luis, BOX, net)).toHaveLength(1);
    await dropLetter(luis, got[0].id, BOX, net);
    expect(await readLetters(luis, BOX, net)).toEqual([]);
  });
  it('a un número que no existe o retirado no se envía', async () => {
    await expect(send('x')).rejects.toThrow('no-writer');
    await publishCard(luis, BOX, net);
    await retireCard(luis, BOX, net);
    await expect(send('x')).rejects.toThrow('retired');
    await expect(publishCard(luis, BOX, net)).rejects.toThrow('retired');
    expect([...all.keys()].filter((k) => k.startsWith('c:'))).toEqual([]);
  });
  it('nadie da de alta, mira, borra ni retira el número de otro', async () => {
    await publishCard(luis, BOX, net);
    await send('x');
    const fake = { ...eva, number: luis.number };
    await expect(publishCard(fake, BOX, net)).rejects.toThrow();
    await expect(readLetters(fake, BOX, net)).rejects.toThrow();
    await expect(retireCard(fake, BOX, net)).rejects.toThrow();
    const [l] = await readLetters(luis, BOX, net);
    await expect(dropLetter(fake, l.id, BOX, net)).rejects.toThrow();
    expect(await findCard(luis.number, BOX, net)).toEqual(luis.card);
  });
  it('si el buzón cambia las llaves de alguien, se nota y no se envía', async () => {
    await publishCard(luis, BOX, net);
    all.get(`n:${luis.number}`)!.value = new TextEncoder().encode(JSON.stringify(eva.card));
    await expect(send('x')).rejects.toThrow('failed');
  });
  it('una petición copiada no sirve más tarde ni para otra cosa', async () => {
    await publishCard(luis, BOX, net);
    let seen: Request | null = null;
    const spy = ((u: string, i?: RequestInit) => { seen = new Request(u, i); return net(u, i); }) as unknown as typeof fetch;
    await readLetters(luis, BOX, spy);
    const h = Object.fromEntries((seen as unknown as Request).headers);
    expect((await net(`${BOX}/n/${luis.number}`, { method: 'DELETE', headers: h })).status).toBe(403);
    expect((await net(`${BOX}/n/${luis.number}/c`, { headers: { ...h, 'X-GS-Time': String(Date.now() - 600_000) } })).status).toBe(403);
  });
  it('con el buzón lleno lo dice, y lo que no se entiende se salta', async () => {
    await publishCard(luis, BOX, net);
    await net(`${BOX}/n/${luis.number}/c`, { method: 'POST', body: 'basura' });
    for (let i = 0; i < 19; i++) await send(String(i));
    await expect(send('una más')).rejects.toThrow('full');
    expect(await readLetters(luis, BOX, net)).toHaveLength(19);
    // Lo ilegible se borra: no ocupa sitio
    expect([...all.keys()].filter((k) => k.startsWith('c:'))).toHaveLength(19);
  });
});
