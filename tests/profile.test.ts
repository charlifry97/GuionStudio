import JSZip from 'jszip';
import { beforeEach, describe, expect, it } from 'vitest';
import worker from '../buzon/worker.js';
import { fakeKV } from './fakeBox';
import { fakeFolders, type FakeFolders } from './fakeFolders';
import { createDocFromProject } from '../src/lib/documents';
import { credited } from '../src/lib/credit';
import { buildSectionBytes, exportCompletePackageZip } from '../src/lib/exporters';
import { fromBase64, toBase64 } from '../src/lib/folderBridge';
import { checkInbox, describeLetter } from '../src/lib/inbox';
import { loadIdentity, saveIdentity } from '../src/lib/lanBase';
import { sendLetter } from '../src/lib/post';
import { backupProfile, createProfile, fileVerdict, forgetProfileInMemory, loadProfile, myself, publishIfNeeded, restoreProfile, retireProfile, signOwn, updateProfile } from '../src/lib/profile';
import { forgetProjectFiles, joinOpened, writeProjectFile } from '../src/lib/projectFile';
import { unlockPack } from '../src/lib/received';
import { makePack, makeReturn, openPack, reviewingOf, type SendPack } from '../src/lib/review';
import { parseImportedFile, plainProject, serializeProject } from '../src/lib/storage';
import { createKeys } from '../src/lib/writerId';
import { blockWriter, impostor, loadWriters, rememberWriter } from '../src/lib/writersBook';
import type { ProjectDocument } from '../src/types/guion';

const DATA = { name: 'Ana Pérez', email: 'ana@ejemplo.test', phone: '+34600000000', share: false, online: true };
const doc = (): ProjectDocument => ({ ...createDocFromProject(parseImportedFile('INT. CASA - NOCHE\n\nAna lee.', 'x.txt').project), projectTitle: 'La casa' });
const all = { story: true, people: true, cards: true, comments: true };
let disk: FakeFolders;
beforeEach(() => {
  disk = fakeFolders();
  forgetProjectFiles();
  forgetProfileInMemory();
});

describe('perfil', () => {
  it('se guarda en el equipo y vuelve igual al abrir el programa', async () => {
    expect(await loadProfile()).toBe('none');
    expect(myself()).toBeNull();
    await createProfile(DATA);
    const { number } = myself()!.me;
    forgetProfileInMemory();
    expect(await loadProfile()).toBe('ok');
    expect(myself()).toMatchObject({ me: { number }, data: { name: 'Ana Pérez', email: DATA.email } });
    // Las llaves no se quedan en el almacén que viaja con la sincronización
    expect(Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i)!)).join()).not.toContain(myself()!.me.keys.sign.d!);
  });
  it('un perfil dañado se dice: no se confunde con no tenerlo', async () => {
    disk.profile = '{"v":1,"me":{"number":"1"}}';
    expect(await loadProfile()).toBe('damaged');
    expect(myself()).toBeNull();
  });
  it('el nombre llena los demás sitios sin romper una sincronización ya hecha', async () => {
    await createProfile(DATA);
    expect([localStorage.getItem('guionstudio.me.v1'), loadIdentity().author]).toEqual(['Ana Pérez', 'Ana Pérez']);
    saveIdentity({ device: 'PC', author: 'Ana P.' });
    await updateProfile({ ...DATA, artistic: 'A. Peral' });
    expect([localStorage.getItem('guionstudio.me.v1'), loadIdentity().author]).toEqual(['A. Peral', 'Ana P.']);
  });
  it('la copia con contraseña lo lleva a otro equipo con el mismo número', async () => {
    await createProfile(DATA);
    const { number } = myself()!.me;
    const raw = await backupProfile('una frase larga');
    expect(raw).not.toContain('Ana Pérez');
    disk.profile = '';
    forgetProfileInMemory();
    expect(await restoreProfile(raw, 'mala')).toBe(false);
    expect(await restoreProfile(raw, 'una frase larga')).toBe(true);
    expect(myself()).toMatchObject({ me: { number }, data: DATA });
    expect(JSON.parse(disk.profile!).me.number).toBe(number);
  });
  it('si no se puede guardar, no se da por creado', async () => {
    disk.fail.add('profile-write');
    await expect(createProfile(DATA)).rejects.toThrow();
    expect(myself()).toBeNull();
  });
});

describe('firma de los archivos', () => {
  const onDisk = () => new TextDecoder().decode(fromBase64(disk.files.get('La casa.guion')!.data));
  it('cada proyecto propio se guarda firmado, y volver a guardarlo igual no lo toca', async () => {
    await createProfile(DATA);
    const d = doc();
    await writeProjectFile(serializeProject(d));
    const raw = onDisk();
    expect(await fileVerdict(raw)).toMatchObject({ state: 'ok', by: { name: 'Ana Pérez', number: myself()!.me.number } });
    expect(raw).not.toContain(DATA.phone);
    expect(raw).not.toContain(DATA.email);
    expect(plainProject(raw)).toBe(JSON.stringify(serializeProject(d), null, 2));
    expect((await writeProjectFile(serializeProject(d))).state).toBe('same');
    // Recién abierto el programa tampoco lo confunde con otra versión
    forgetProjectFiles();
    expect((await writeProjectFile(serializeProject(d))).state).toBe('same');
    expect(onDisk()).toBe(raw);
    expect(joinOpened('otra cosa', raw, serializeProject(d), 'x.guion')).toBeNull();
  });
  it('un cambio hecho después de firmar se nota; la firma no se cuela en el proyecto', async () => {
    await createProfile(DATA);
    await writeProjectFile(serializeProject(doc()));
    const changed = onDisk().replace('Ana lee.', 'Ana ríe.');
    expect((await fileVerdict(changed)).state).toBe('changed');
    expect(parseImportedFile(changed, 'x.guion').project).not.toHaveProperty('signed');
    expect((await fileVerdict('INT. CASA')).state).toBe('none');
  });
  it('el contacto solo viaja si se marca, y el nombre artístico sustituye al real', async () => {
    await createProfile({ ...DATA, artistic: 'A. Peral', share: true });
    const signed = JSON.stringify(await signOwn({ a: 1 }));
    expect(signed).toContain(DATA.email);
    expect(signed).toContain('A. Peral');
    expect(signed).not.toContain('Ana Pérez');
  });
  it('el guion de otra persona no se firma como propio', async () => {
    await createProfile(DATA);
    const other = openPack(makePack(doc(), { from: 'Luis', to: '', mode: 'edit', message: '', include: all }), 'Ana');
    expect(await signOwn(serializeProject(other))).not.toHaveProperty('signed');
  });
  it('sin perfil todo sigue como antes', async () => {
    await writeProjectFile(serializeProject(doc()));
    expect(JSON.parse(onDisk())).not.toHaveProperty('signed');
  });
});

describe('paquetes', () => {
  it('quien lo recibe sabe de quién es, y a qué número devolverlo', async () => {
    await createProfile(DATA);
    const pack = makePack(doc(), { from: 'Ana', to: 'Luis', mode: 'edit', message: '', include: all });
    const got = (await unlockPack(JSON.stringify(await signOwn(pack)), '')) as SendPack;
    expect(got.by).toEqual({ number: myself()!.me.number, name: 'Ana Pérez' });
    const review = openPack(got, 'Luis');
    expect(reviewingOf(review)?.by).toEqual(got.by);
    expect(JSON.stringify(makeReturn(review))).not.toContain('"by":{');
    // Y sigue ahí al guardar y volver a abrir
    expect(reviewingOf(createDocFromProject(parseImportedFile(JSON.stringify(serializeProject(review)), 'x.guion').project))?.by).toEqual(got.by);
    const bad = await unlockPack(JSON.stringify({ ...(await signOwn(pack)), message: 'otra' }), '');
    expect([bad.by, bad.tampered]).toEqual([undefined, true]);
    // Nadie se atribuye un número escribiéndolo dentro
    expect((await unlockPack(JSON.stringify({ ...pack, by: { number: '1', name: 'x' } }), '')).by).toBeUndefined();
  });
});

describe('agenda y buzón', () => {
  const BOX = 'https://buzon.test';
  it('recuerda, confirma, bloquea y avisa de quien usa el nombre de otro', () => {
    const [a, b] = ['1'.repeat(20), '2'.repeat(20)];
    rememberWriter({ number: a, name: 'Luis' });
    expect(loadWriters()[0]).toMatchObject({ number: a, name: 'Luis', confirmed: false });
    rememberWriter({ number: a, name: 'Luis', confirmed: true });
    rememberWriter({ number: a, name: 'Luis G.' });
    expect(loadWriters()).toHaveLength(1);
    expect(loadWriters()[0]).toMatchObject({ name: 'Luis G.', confirmed: true });
    expect(impostor({ number: b, name: 'lUIS  g.' })?.number).toBe(a);
    expect(impostor({ number: a, name: 'Luis G.' })).toBeNull();
    blockWriter({ number: b, name: 'Pesado' });
    expect(loadWriters().find((w) => w.number === b)?.blocked).toBe(true);
  });
  it('lo recibido espera permiso; lo de quien está bloqueado se descarta', async () => {
    const f = fakeKV();
    const net = ((u: string, i?: RequestInit) => worker.fetch(new Request(u, i), { PAQUETES: f.kv })) as unknown as typeof fetch;
    await createProfile(DATA);
    await publishIfNeeded(BOX, net);
    const { number } = myself()!.me;
    const [luis, eva] = [await createKeys(), await createKeys()];
    const pack = JSON.stringify(makePack(doc(), { from: 'Luis', to: 'Ana', mode: 'comment', message: '', include: all }));
    await sendLetter(luis, { name: 'Luis' }, number, pack, BOX, net);
    await sendLetter(eva, { name: 'Eva' }, number, pack, BOX, net);
    await sendLetter(luis, { name: 'Luis' }, number, 'no es un paquete', BOX, net);
    blockWriter({ number: eva.number, name: 'Eva' });
    const got = await checkInbox(BOX, net);
    expect(got.map((l) => [l.by.name, describeLetter(l)])).toEqual([['Luis', { kind: 'send', title: 'La casa' }]]);
    expect([...f.all.keys()].filter((k) => k.startsWith('c:'))).toHaveLength(1);
    await retireProfile(BOX, net);
    expect(myself()).toBeNull();
    await expect(sendLetter(luis, { name: 'Luis' }, number, pack, BOX, net)).rejects.toThrow('retired');
  });
  it('si no se quiere usar internet, no se publica nada', async () => {
    await createProfile({ ...DATA, online: false });
    let calls = 0;
    const net = (async () => { calls++; return new Response(); }) as unknown as typeof fetch;
    await publishIfNeeded(BOX, net);
    expect([await checkInbox(BOX, net), calls]).toEqual([[], 0]);
  });
});

describe('exportar', () => {
  const project = () => {
    const p = serializeProject(doc());
    return { ...p, metadata: { ...p.metadata, guionista: 'Ana Pérez', productora: 'Cine Ana' }, comments: { a: { by: 'Luis' } } } as typeof p;
  };
  const text = (u: Uint8Array | string) => (typeof u === 'string' ? u : new TextDecoder('latin1').decode(u));
  it('lleva nombre y número; el contacto, solo si se pide', async () => {
    await createProfile(DATA);
    const pdf = text(await buildSectionBytes(credited(project(), {}), 'Guion', 'pdf'));
    expect(pdf).toContain('GS ');
    expect(pdf).not.toContain(DATA.email);
    expect(text(await buildSectionBytes(credited(project(), { contact: true }), 'Guion', 'pdf'))).toContain(DATA.email);
    // El número es de Ana: no se pone junto al nombre de otra persona
    const other = project();
    other.metadata.guionista = 'Luis';
    expect(text(await buildSectionBytes(credited(other, { contact: true }), 'Guion', 'pdf'))).not.toMatch(/GS |ejemplo/);
  });
  it('anónimo: nada dice de quién es, en ningún formato', async () => {
    await createProfile(DATA);
    const p = credited(project(), { anonymous: true });
    expect(JSON.stringify(p)).not.toMatch(/Ana Pérez|Cine Ana|Luis|project_id|GS /);
    for (const f of ['pdf', 'txt', 'fountain', 'fdx', 'rtf', 'html'] as const) expect(text(await buildSectionBytes(p, 'Guion', f))).not.toMatch(/Pérez|P\\'e9rez|Cine Ana|GS \d/);
  });
  it('el .guion del paquete va firmado, y sin autor no', async () => {
    await createProfile(DATA);
    const inner = async (p: Parameters<typeof exportCompletePackageZip>[0]) => {
      const kept: Blob[] = [];
      const g = globalThis as { webkit?: unknown; document?: unknown };
      const { webkit, document } = g;
      delete g.webkit;
      g.document = { createElement: () => ({ click() {} }), body: { appendChild() {}, removeChild() {} } };
      URL.createObjectURL = (b) => (kept.push(b as Blob), 'blob:x');
      URL.revokeObjectURL = () => undefined;
      await exportCompletePackageZip(p, 'txt');
      Object.assign(g, { webkit, document });
      const zip = await JSZip.loadAsync(await kept[0].arrayBuffer());
      return zip.file(/\.guion$/)[0].async('string');
    };
    expect(await fileVerdict(await inner(credited(project(), {})))).toMatchObject({ state: 'ok', by: { number: myself()!.me.number } });
    expect(await inner(credited(project(), { anonymous: true }))).not.toContain('signed');
  });
  it('lo exportado con número se vuelve a leer sin que el número acabe en el guion', async () => {
    await createProfile(DATA);
    const { readDocument } = await import('../src/lib/importers');
    const raw = (await buildSectionBytes(credited(project(), { contact: true }), 'Guion', 'txt')) as string;
    const back = await readDocument(new TextEncoder().encode(raw), 'La casa_v1.txt', 'script');
    expect(back.text).not.toMatch(/GS |ejemplo/);
    void toBase64;
  });
});
