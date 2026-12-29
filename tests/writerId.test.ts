import { describe, expect, it } from 'vitest';
import { backupKeys, cardOf, createKeys, normalNumber, openEnvelope, restoreKeys, sealTo, showNumber, signJson, verifyJson } from '../src/lib/writerId';

const ana = await createKeys();
const luis = await createKeys();

describe('número de escritor', () => {
  it('sale de las llaves, siempre el mismo, y cada perfil tiene el suyo', async () => {
    expect(ana.number).toMatch(/^\d{20}$/);
    expect((await cardOf({ sign: ana.card.sign, box: ana.card.box }))?.number).toBe(ana.number);
    expect(luis.number).not.toBe(ana.number);
    expect(showNumber(ana.number)).toMatch(/^GS( \d{4}){5}$/);
    // Con una de las dos llaves cambiada ya no es ese número
    expect((await cardOf({ sign: ana.card.sign, box: luis.card.box }))?.number).not.toBe(ana.number);
    expect(await cardOf({ sign: 'x', box: 'y' })).toBeNull();
  });
  it('un error al escribirlo se nota', () => {
    const n = ana.number;
    expect(normalNumber(` gs-${n.slice(0, 4)} ${n.slice(4)} `)).toBe(n);
    for (let i = 0; i < 20; i++) for (let d = 1; d < 10; d++) expect(normalNumber(n.slice(0, i) + ((Number(n[i]) + d) % 10) + n.slice(i + 1))).toBeNull();
    for (let i = 0; i < 19; i++) if (n[i] !== n[i + 1]) expect(normalNumber(n.slice(0, i) + n[i + 1] + n[i] + n.slice(i + 2))).toBeNull();
    expect(normalNumber('123')).toBeNull();
  });
});

describe('firma', () => {
  const doc = { title: 'La casa', content: 'INT. CASA', metadata: { b: 1, a: [1, { z: 1, y: 2 }] } };
  it('reconoce quién firmó aunque cambie el orden al guardar', async () => {
    const s = await signJson(doc, ana, { name: 'Ana', contact: { email: 'ana@ejemplo.test' } });
    const turned = JSON.parse(JSON.stringify({ signed: s.signed, metadata: { a: [1, { y: 2, z: 1 }], b: 1 }, content: s.content, title: s.title }));
    expect(await verifyJson(turned)).toMatchObject({ state: 'ok', by: { number: ana.number, name: 'Ana', contact: { email: 'ana@ejemplo.test' } } });
    expect(await verifyJson(doc)).toEqual({ state: 'none' });
  });
  it('nota cualquier cambio, también en el nombre y el contacto', async () => {
    const s = await signJson(doc, ana, { name: 'Ana' });
    for (const bad of [{ ...s, content: 'x' }, { ...s, extra: 1 }, { ...s, signed: { ...s.signed, name: 'Luis' } }, { ...s, signed: { ...s.signed, at: 1 } }, { ...s, signed: { ...s.signed, contact: { email: 'x' } } }])
      expect((await verifyJson(bad)).state).toBe('changed');
  });
  it('nadie firma con el número de otro', async () => {
    const s = await signJson(doc, luis, { name: 'Ana' });
    expect(await verifyJson({ ...s, signed: { ...s.signed, number: ana.number } })).toEqual({ state: 'changed' });
    expect(await verifyJson({ ...s, signed: 'x' })).toEqual({ state: 'changed' });
  });
});

describe('sobre cerrado', () => {
  it('solo lo abre el destinatario y no se ve de quién es', async () => {
    const e = await sealTo(luis.card, 'hola', ana, { name: 'Ana' });
    expect(await openEnvelope(e, luis)).toMatchObject({ text: 'hola', by: { number: ana.number, name: 'Ana' } });
    expect(await openEnvelope(e, ana)).toBeNull();
    for (const s of [ana.number, 'Ana', ana.card.sign.slice(0, 20)]) expect(new TextDecoder().decode(e)).not.toContain(s);
    const broken = e.slice();
    broken[broken.length - 1] ^= 1;
    expect(await openEnvelope(broken, luis)).toBeNull();
  });
  it('quien lo recibe no puede reenviarlo a otro como si fuera para él', async () => {
    const eva = await createKeys();
    const got = (await openEnvelope(await sealTo(luis.card, 'hola', ana, { name: 'Ana' }), luis))!;
    const again = await sealTo(eva.card, 'x', luis, { name: 'Luis' }, got.inside);
    expect(await openEnvelope(again, eva)).toBeNull();
  });
});

describe('copia del perfil', () => {
  it('vuelve igual con su contraseña y no enseña la llave', async () => {
    const raw = await backupKeys(ana, { name: 'Ana', email: 'a@b.test' }, 'una frase larga');
    expect(raw).not.toContain('a@b.test');
    expect(raw).not.toContain(ana.keys.sign.d!);
    const back = (await restoreKeys(raw, 'una frase larga'))!;
    expect(back.me.number).toBe(ana.number);
    expect(back.data).toEqual({ name: 'Ana', email: 'a@b.test' });
    expect((await verifyJson(await signJson({ a: 1 }, back.me, { name: 'Ana' }))).state).toBe('ok');
    expect(await restoreKeys(raw, 'otra')).toBeNull();
    expect(await restoreKeys('{}', 'x')).toBeNull();
  });
});
