import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../buzon/worker.js';
import { cancelLink, collectReturns, createLink, fetchPack, loadLinks, markTaken, openedLink, parseLink, rememberOpened, returnByLink, sendReturn } from '../src/lib/mailbox';

/** KV de mentira, con caducidad y metadatos */
function fakeKV() {
  const all = new Map<string, { value: Uint8Array; metadata: unknown; ttl?: number }>();
  const kv = {
    async getWithMetadata(k: string) { const e = all.get(k); return { value: e ? e.value.slice().buffer : null, metadata: e?.metadata ?? null }; },
    async get(k: string) { return (await kv.getWithMetadata(k)).value; },
    async put(k: string, v: ArrayBuffer, o: { expirationTtl?: number; metadata?: unknown }) { all.set(k, { value: new Uint8Array(v).slice(), metadata: o.metadata, ttl: o.expirationTtl }); },
    async delete(k: string) { all.delete(k); },
    async list({ prefix }: { prefix: string }) { return { keys: [...all].filter(([k]) => k.startsWith(prefix)).sort().map(([name, e]) => ({ name, metadata: e.metadata })), list_complete: true }; },
  };
  return { kv, all };
}
const BOX = 'https://buzon.test';
let all: ReturnType<typeof fakeKV>['all'];
let env: Record<string, unknown>;
let net: typeof fetch;
const quick = { wait: async () => undefined };
beforeEach(() => {
  localStorage.clear();
  const f = fakeKV();
  all = f.all;
  env = { PAQUETES: f.kv };
  net = ((url: string, init?: RequestInit) => worker.fetch(new Request(url, init), env)) as unknown as typeof fetch;
});
const make = () => createLink({ raw: 'Ana lee una carta', title: 'La casa', to: 'Marta' }, BOX, net);

describe('enlace cifrado', () => {
  it('quien tiene el enlace lo lee; el buzón no', async () => {
    const link = await make();
    expect(link.url).toMatch(/^https:\/\/charlifry97\.github\.io\/GuionStudio\/revisar\.html#/);
    const got = parseLink(link.url)!;
    expect(await fetchPack(got, net, quick)).toBe('Ana lee una carta');
    const stored = [...all].map(([k, e]) => k + JSON.stringify(e.metadata) + new TextDecoder().decode(e.value)).join();
    for (const s of ['carta', 'La casa', 'Marta', got.key, link.owner]) expect(stored).not.toContain(s);
    expect([...all.values()].every((e) => e.ttl === 14 * 24 * 3600)).toBe(true);
  });

  it('la revisión vuelve por el mismo enlace, cada una una sola vez', async () => {
    const link = await make();
    const got = parseLink(link.url)!;
    await sendReturn(got, 'revisión de Marta', net);
    await sendReturn(got, 'revisión de Luis', net);
    const first = await collectReturns(net);
    expect(first.found.map((x) => x.raw).sort()).toEqual(['revisión de Luis', 'revisión de Marta']);
    // Hasta que se incorporan siguen esperando
    expect((await collectReturns(net)).found).toHaveLength(2);
    for (const x of first.found) markTaken(x);
    expect((await collectReturns(net)).found).toEqual([]);
  });

  it('solo quien lo creó recoge y anula; después ya no se abre', async () => {
    const link = await make();
    const got = parseLink(link.url)!;
    await sendReturn(got, 'vuelta', net);
    expect((await net(`${BOX}/p/${got.id}/r`)).status).toBe(403);
    expect((await net(`${BOX}/p/${got.id}`, { method: 'DELETE', headers: { 'X-GS-Owner': 'otro' } })).status).toBe(403);
    await cancelLink(link, net);
    expect(all.size).toBe(0);
    expect(loadLinks()).toEqual([]);
    await expect(fetchPack(got, net, quick)).rejects.toThrow('gone');
    expect((await net(`${BOX}/p/${got.id}/r`, { method: 'POST', body: 'x' })).status).toBe(404);
  });

  it('un envío recién subido puede tardar: se vuelve a intentar', async () => {
    const got = parseLink((await make()).url)!;
    let n = 0;
    const slow = (async (...a: Parameters<typeof fetch>) => (++n < 4 ? new Response('', { status: 404 }) : net(...a))) as typeof fetch;
    let waits = 0;
    expect(await fetchPack(got, slow, { wait: async () => void waits++ })).toBe('Ana lee una carta');
    expect(waits).toBe(3);
  });

  it('distingue lo que falla', async () => {
    const got = parseLink((await make()).url)!;
    const other = parseLink((await make()).url)!;
    await expect(fetchPack({ ...got, key: other.key }, net, quick)).rejects.toThrow('bad-link');
    await expect(fetchPack(got, (async () => { throw new TypeError('red'); }) as typeof fetch, quick)).rejects.toThrow('offline');
    await expect(createLink({ raw: 'x'.repeat(5 * 1024 * 1024 + 10), title: '', to: '' }, BOX, net)).rejects.toThrow('too-big');
    for (const bad of ['', '#', 'https://x/#v1', 'https://x/#v1.a.b.c', '#v2.' + got.id]) expect(parseLink(bad), bad).toBeNull();
    expect(parseLink(`https://x/#v1.${got.id}.${got.key}.${btoa('http://malo.test')}`)).toBeNull();
  });

  it('una revisión estropeada no impide recoger las demás', async () => {
    const link = await make();
    const got = parseLink(link.url)!;
    await net(`${BOX}/p/${got.id}/r`, { method: 'POST', body: 'basura' });
    await sendReturn(got, 'buena', net);
    expect((await collectReturns(net)).found.map((x) => x.raw)).toEqual(['buena']);
    const down = await collectReturns((async () => { throw new TypeError('red'); }) as typeof fetch);
    expect(down).toEqual({ found: [], failed: 1 });
  });
});

describe('buzón', () => {
  const id = 'a'.repeat(22);
  const put = (body: BodyInit, owner = 'o'.repeat(43), at = id) => net(`${BOX}/p/${at}`, { method: 'PUT', body, headers: { 'X-GS-Owner': owner } });
  it('no deja sustituir lo de otro, ni pasarse de tamaño, ni guardar en cualquier sitio', async () => {
    expect((await put('uno')).status).toBe(201);
    expect((await put('dos')).status).toBe(409);
    expect((await put(new Uint8Array(5 * 1024 * 1024 + 1), undefined, 'b'.repeat(22))).status).toBe(413);
    expect((await put('x', undefined, 'corto')).status).toBe(404);
    expect((await put('', undefined, 'c'.repeat(22))).status).toBe(400);
    expect((await put('x', '', 'd'.repeat(22))).status).toBe(400);
  });
  it('acepta diez respuestas como mucho', async () => {
    await put('uno');
    const codes = [];
    for (let i = 0; i < 12; i++) codes.push((await net(`${BOX}/p/${id}/r`, { method: 'POST', body: `r${i}` })).status);
    expect(codes.filter((c) => c === 201)).toHaveLength(10);
    expect(codes.slice(10)).toEqual([429, 429]);
  });
  it('frena a quien envía demasiado y deja entrar desde la página y la app', async () => {
    env.LIMITE = { limit: async () => ({ success: false }) };
    const r = await put('x');
    expect(r.status).toBe(429);
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect((await net(`${BOX}/p/${id}`, { method: 'OPTIONS' })).status).toBe(204);
  });
});

it('recuerda por qué enlace llegó cada guion', async () => {
  const got = parseLink((await make()).url)!;
  rememberOpened('pack1', got);
  expect(openedLink('pack1')).toEqual(got);
  expect(openedLink('otro')).toBeNull();
  localStorage.setItem('guionstudio.opened.v1', '{"pack1":{"box":"http://malo.test","id":"a","key":"b"}}');
  expect(openedLink('pack1')).toBeNull();
});

describe('devolver siempre se puede por enlace', () => {
  const what = { raw: 'revisión', title: 'La casa', to: 'Ana' };
  it('por el mismo enlace si sigue vivo', async () => {
    const link = await make();
    expect(await returnByLink(parseLink(link.url), what, BOX, net)).toBeNull();
    expect((await collectReturns(net)).found.map((x) => x.raw)).toEqual(['revisión']);
  });
  it('con uno nuevo si llegó por wifi o archivo, o si el enlace ya no existe', async () => {
    const link = await make();
    await cancelLink(link, net);
    for (const via of [null, parseLink(link.url)]) {
      const made = (await returnByLink(via, what, BOX, net))!;
      expect(await fetchPack(parseLink(made.url)!, net, quick)).toBe('revisión');
    }
  });
  it('sin conexión no crea otro: avisa', async () => {
    const link = await make();
    const off = (async () => { throw new TypeError('x'); }) as unknown as typeof fetch;
    await expect(returnByLink(parseLink(link.url), what, BOX, off)).rejects.toThrow('offline');
  });
});
