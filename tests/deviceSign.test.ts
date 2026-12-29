// La misma firma en varios dispositivos del mismo escritor, solo por la red local.
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeFolders, type FakeFolders } from './fakeFolders';
import { fakeHost } from './fakeWifi';
import { createProfile, forDevice, forgetProfileInMemory, fromDevice, loadProfile, myself, takeFromDevice } from '../src/lib/profile';
import { guestSession, hostSession, loadPartners, loadReceived } from '../src/lib/wifi';

const DATA = { name: 'Ana Pérez', email: 'ana@ejemplo.test', share: false, online: true };
let disk: FakeFolders;
beforeEach(() => {
  disk = fakeFolders();
  forgetProfileInMemory();
});
const otherDevice = () => {
  disk.profile = '';
  forgetProfileInMemory();
};

describe('misma firma en otro dispositivo', () => {
  it('llega con el mismo número, y por la red no se ve nada', async () => {
    const { host, guest, log } = fakeHost();
    await createProfile(DATA);
    const { me } = myself()!;
    const pc = await hostSession(host, 'PC de Ana', { own: true });
    const phone = await guestSession(guest, { ip: '192.168.1.5', id: 'pc' }, 'Móvil de Ana', { code: pc.state().code }, { own: true });
    await pc.poll();
    const [p] = pc.state().people;
    expect(p).toMatchObject({ name: 'Móvil de Ana', here: true });
    await pc.send(p.token, forDevice(), '');
    await phone.poll();
    const [got] = phone.state().incoming;
    expect(log.join()).not.toMatch(new RegExp(`${me.number}|${me.keys.sign.d}|Ana Pérez`));

    otherDevice();
    const offer = (await fromDevice(got.raw))!;
    expect(offer).toMatchObject({ number: me.number, name: 'Ana Pérez' });
    // Nada cambia hasta aceptarlo
    expect(myself()).toBeNull();
    await takeFromDevice(offer);
    forgetProfileInMemory();
    expect(await loadProfile()).toBe('ok');
    expect(myself()).toMatchObject({ me: { number: me.number }, data: DATA });
    // Ni la conexión ni la llave quedan guardadas entre las de la colaboración
    expect([loadPartners(), loadReceived()]).toEqual([[], []]);
  });

  it('quien se conectó antes para colaborar no entra aquí, ni al revés', async () => {
    const { host, guest } = fakeHost();
    const luis = await hostSession(host, 'Ana');
    await guestSession(guest, { ip: '192.168.1.5', id: 'pc' }, 'Luis', { code: luis.state().code });
    await luis.poll();
    const [partner] = loadPartners().filter((x) => x.host);
    const own = await hostSession(host, 'PC de Ana', { own: true });
    expect(own.state().people).toEqual([]);
    await expect(guestSession(guest, { ip: '192.168.1.5', id: 'pc' }, 'Luis', { partner })).rejects.toThrow('bad-code');
    // Con el código, pero desde «Colaborar por wifi»
    await expect(guestSession(guest, { ip: '192.168.1.5', id: 'pc' }, 'Luis', { code: own.state().code })).rejects.toThrow('other-door');
    await own.poll();
    expect(own.state().people).toEqual([]);
    const collab = await hostSession(host, 'Ana');
    await expect(guestSession(guest, { ip: '192.168.1.5', id: 'pc' }, 'X', { code: collab.state().code }, { own: true })).rejects.toThrow('other-door');
  });

  it('fuera de la red local no se conecta', async () => {
    const { host, guest, log } = fakeHost();
    const pc = await hostSession(host, 'PC', { own: true });
    for (const ip of ['8.8.8.8', '172.32.0.1', 'malo.example', '192.168.1.5.malo.example'])
      await expect(guestSession(guest, { ip, id: 'pc' }, 'X', { code: pc.state().code }, { own: true })).rejects.toThrow('not-lan');
    expect(log).toEqual([]);
  });

  it('lo que no es una firma completa no se acepta', async () => {
    await createProfile(DATA);
    const good = JSON.parse(forDevice());
    for (const bad of ['', '{}', JSON.stringify({ ...good, me: { ...good.me, number: '1'.repeat(20) } }), JSON.stringify({ ...good, data: {} }), JSON.stringify({ ...good, device: 2 })]) expect(await fromDevice(bad)).toBeNull();
  });
});
