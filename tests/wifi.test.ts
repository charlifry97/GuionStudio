import { beforeEach, describe, expect, it } from 'vitest';
import { forgetPartner, guestSession, hostSession, loadPartners, newCode, normalCode, doorOf, type GuestWire } from '../src/lib/wifi';
import { fakeHost } from './fakeWifi';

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
