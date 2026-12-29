import { beforeEach, describe, expect, it } from 'vitest';
import { forgetPartner, guestSession, hostSession, loadPartners, newCode, normalCode, doorOf, type HostWire, type GuestWire } from '../src/lib/wifi';

/** Lo mismo que hace el servidor del PC: guarda sobres cerrados y los entrega */
function fakeHost() {
  let doors: { token: string; mine: string; hello: string; out: { id: string; data: string }[]; in: { id: string; data: string }[]; have: string[]; answers: Record<string, string>; said: Record<string, string> }[] = [];
  const set = (list: { token: string; hello: string }[]) => {
    doors = list.map((d) => ({ ...(doors.find((x) => x.token === d.token) ?? { token: d.token, hello: '', out: [], in: [], have: [], answers: {}, said: {} }), mine: d.hello }));
  };
  const log: string[] = [];
  const host: HostWire = {
    start: async (list) => set(list),
    doors: async (list) => set(list),
    status: async () => ({
      addresses: ['192.168.1.5'],
      doors: doors.map((d) => ({ token: d.token, hello: d.hello, ago: d.hello ? 0 : null })),
      items: doors.flatMap((d) => d.in.map((i) => ({ token: d.token, id: i.id }))),
      answers: Object.assign({}, ...doors.map((d) => d.answers)),
    }),
    read: async (id) => doors.flatMap((d) => d.in).find((i) => i.id === id)!.data,
    send: async (token, id, data) => { log.push(data); doors.find((d) => d.token === token)!.out.push({ id, data }); },
    answer: async (id, a) => { for (const d of doors) if (d.in.some((i) => i.id === id)) { d.in = d.in.filter((i) => i.id !== id); d.said[id] = a; } },
    stop: async () => { doors = []; },
  };
  const guest: GuestWire = async (_ip, token, body) => {
    log.push(JSON.stringify({ token, body }));
    const d = doors.find((x) => x.token === token);
    if (!d) return { status: 401, reply: null };
    if (body.hello) d.hello = body.hello;
    for (const s of body.send ?? []) if (!d.have.includes(s.id)) { d.have.push(s.id); d.in.push(s); }
    d.out = d.out.filter((o) => !(body.have ?? []).includes(o.id));
    Object.assign(d.answers, body.answers);
    return { status: 200, reply: { hello: d.mine, items: [...d.out], have: d.have, answers: d.said } };
  };
  return { host, guest, log };
}
const pack = JSON.stringify({ application: 'GuionStudio', secreto: 'Ana lee una carta' });

describe('código', () => {
  it('se escribe como se quiera: minúsculas, espacios, y la O o la I por un número', () => {
    const code = newCode();
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(normalCode(` ${code.toLowerCase().replace(/-/g, ' ')} `)).toBe(code);
    expect(normalCode('oil0-abcd-efgh')).toBe('0110-ABCD-EFGH');
    expect(normalCode('ABCD-EFGH')).toBeNull();
  });
  it('el código da la llave y la entrada; ninguna de las dos deja ver el código ni la otra', async () => {
    const [a, b, c] = await Promise.all([doorOf('ABCD-EFGH-JKMN'), doorOf('ABCD-EFGH-JKMN'), doorOf('ABCD-EFGH-JKMP')]);
    expect(a).toEqual(b);
    expect(a.token).not.toBe(c.token);
    expect(a.key).not.toBe(a.token);
  });
});

describe('dos personas por wifi', () => {
  beforeEach(() => localStorage.clear());

  it('se conectan con el código, se envían y se devuelven, y nada viaja a la vista', async () => {
    const { host, guest, log } = fakeHost();
    const ana = await hostSession(host, 'Ana');
    const code = ana.state().code;
    const marta = await guestSession(guest, { ip: '1', id: 'pc' }, 'Marta', { code });
    expect(marta.state().people.map((p) => p.name)).toEqual(['Ana']);
    await ana.poll();
    const [p] = ana.state().people;
    expect([p.name, p.here]).toEqual(['Marta', true]);

    const id = await ana.send(p.token, pack, 'La casa');
    await marta.poll();
    expect(marta.state().incoming).toMatchObject([{ id, from: 'Ana', title: 'La casa', raw: pack }]);
    await ana.poll();
    expect(ana.state().sent[id]).toBe('waiting');
    await marta.answer(id, true);
    await ana.poll();
    expect(ana.state().sent[id]).toBe('yes');
    expect(marta.state().incoming).toEqual([]);

    const back = await marta.send(marta.state().people[0].token, 'vuelta', 'La casa');
    await ana.poll();
    await ana.poll();
    expect(ana.state().incoming).toMatchObject([{ id: back, from: 'Marta', raw: 'vuelta' }]);
    await ana.answer(back, false);
    await marta.poll();
    expect(marta.state().sent[back]).toBe('no');

    const wire = log.join(' ');
    for (const secret of [code, code.replace(/-/g, ''), 'Marta', 'La casa', 'carta', 'vuelta']) expect(wire).not.toContain(secret);
  });

  it('la segunda vez no hace falta código, y el código usado ya no se ofrece a otra persona', async () => {
    const { host, guest } = fakeHost();
    const ana = await hostSession(host, 'Ana');
    const code = ana.state().code;
    await guestSession(guest, { ip: '1', id: 'pc' }, 'Marta', { code });
    await ana.poll();
    expect(ana.state().code).not.toBe(code);
    const known = loadPartners();
    expect(known.map((x) => [x.name, x.host ?? '']).sort()).toEqual([['Ana', 'pc'], ['Marta', '']]);
    await ana.close();
    const again = await hostSession(host, 'Ana');
    const marta = await guestSession(guest, { ip: '1', id: 'pc' }, 'Marta', { partner: known.find((x) => x.name === 'Ana')! });
    await again.poll();
    expect(again.state().people).toMatchObject([{ name: 'Marta', here: true }]);
    expect(marta.state().people[0].name).toBe('Ana');
  });

  it('quien se olvida deja de poder entrar', async () => {
    const { host, guest } = fakeHost();
    const ana = await hostSession(host, 'Ana');
    await guestSession(guest, { ip: '1', id: 'pc' }, 'Marta', { code: ana.state().code });
    await ana.poll();
    const partner = loadPartners().find((x) => x.name === 'Ana')!;
    forgetPartner(ana.state().people[0].token);
    await ana.refresh();
    expect(ana.state().people).toEqual([]);
    await expect(guestSession(guest, { ip: '1', id: 'pc' }, 'Marta', { partner })).rejects.toThrow('bad-code');
  });

  it('un código equivocado o un equipo que no lo sabe no conectan', async () => {
    const { host, guest } = fakeHost();
    await hostSession(host, 'Ana');
    await expect(guestSession(guest, { ip: '1', id: 'pc' }, 'Marta', { code: '0000-0000-0000' })).rejects.toThrow('bad-code');
    await expect(guestSession(guest, { ip: '1', id: 'pc' }, 'Marta', { code: '00' })).rejects.toThrow('bad-code');
    const liar: GuestWire = async () => ({ status: 200, reply: { hello: 'AAAA', items: [], have: [], answers: {} } });
    await expect(guestSession(liar, { ip: '1', id: 'pc' }, 'Marta', { code: newCode() })).rejects.toThrow('bad-code');
    // Devolver a quien escribe su propio sobre no lo hace pasar por el otro
    const echo: GuestWire = async (_i, _t, b) => ({ status: 200, reply: { hello: b.hello ?? '', items: [], have: [], answers: {} } });
    await expect(guestSession(echo, { ip: '1', id: 'pc' }, 'Marta', { code: newCode() })).rejects.toThrow('bad-code');
  });

  it('si la red falla un momento, lo enviado se vuelve a mandar y llega una sola vez', async () => {
    const { host, guest } = fakeHost();
    const ana = await hostSession(host, 'Ana');
    let down = false;
    const flaky: GuestWire = async (...a) => {
      const r = await guest(...a);
      if (down) throw new Error('sin red');
      return r;
    };
    const marta = await guestSession(flaky, { ip: '1', id: 'pc' }, 'Marta', { code: ana.state().code });
    down = true;
    const id = await marta.send(marta.state().people[0].token, 'vuelta', 'La casa');
    expect(marta.state().people[0].here).toBe(false);
    down = false;
    await marta.poll();
    expect(marta.state().people[0].here).toBe(true);
    await ana.poll();
    await ana.poll();
    expect(ana.state().incoming.map((i) => i.id)).toEqual([id]);
  });
});
