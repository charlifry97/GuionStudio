import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDocFromProject } from '../src/lib/documents';
import { decide } from '../src/lib/decisions';
import { mergeBase, mergeIncoming, readBase, writeBase } from '../src/lib/lanBase';
import { planAll, runAll, type Direction, type FileChoice } from '../src/lib/lanSync';
import { applyScriptEdit } from '../src/lib/scriptEdits';
import { parseImportedFile, serializeProject } from '../src/lib/storage';
import type { GuionProjectFile, ProjectDocument } from '../src/types/guion';
import { pairDevices, type Device, type Pair } from './fakePhone';
import { random, script } from './helpers';

const T = 'La casa';
const P = 'La casa.guion';
const SCENES = ['INT. CASA - NOCHE\n\nAna lee.', 'EXT. PUERTO - DÍA\n\nLuis trabaja.', 'INT. TREN - DÍA\n\nPasa un túnel.'];
const doc = (content = script(SCENES)): ProjectDocument => ({
  ...createDocFromProject(parseImportedFile(content, 'x.txt').project), projectTitle: T });
const raw = (d: ProjectDocument) => JSON.stringify(serializeProject(d), null, 2);
const open = (d: Device) => createDocFromProject(parseImportedFile(d.read(P), P).project);
const project = (d: Device) => JSON.parse(d.read(P)) as GuionProjectFile;
/** Cambia el guion en un equipo, como si se escribiera en él */
const edit = (d: Device, from: string, to: string) => {
  const now = open(d);
  expect(now.content).toContain(from);
  d.write(P, raw(applyScriptEdit(now, now.content.replace(from, to))));
};

let pair: Pair;
beforeEach(async () => void (pair = await pairDevices()));
afterEach(() => pair.close());

const plan = (direction: Direction = 'total', includeBase = false) =>
  planAll(pair.link, direction, { projects: [{ remote: T, local: T }], removeExtra: false, includeBase });
const conflicts = (p: Awaited<ReturnType<typeof plan>>) => p.projects.flatMap((x) => x.conflicts ?? []);
const sync = async (choice?: FileChoice) => {
  const p = await plan();
  expect(p.skipped).toEqual([]);
  const choices = Object.fromEntries(conflicts(p).map((c) => [c.key, choice ?? 'despues'] as const));
  return { plan: p, result: await runAll(pair.link, p, () => {}, undefined, choices) };
};
const start = async () => {
  pair.pc.write(P, raw(doc()));
  await sync();
  expect(pair.phone.read(P)).toBe(pair.pc.read(P));
};

describe('el proyecto', () => {
  it('junta lo escrito en los dos, sin archivos nuevos', async () => {
    await start();
    edit(pair.pc, 'Ana lee', 'Ana escribe');
    edit(pair.phone, 'un túnel', 'un puente');
    const { result } = await sync();
    expect(pair.phone.read(P)).toBe(pair.pc.read(P));
    expect(project(pair.pc)).toMatchObject({ content: expect.stringMatching(/escribe[\s\S]*puente/) });
    expect(project(pair.pc).pending ?? []).toEqual([]);
    expect(project(pair.pc).last_merge).toMatchObject({ a: { from: 'Móvil de Ana', count: 1 }, b: { from: 'PC de Ana', count: 1 } });
    expect(result.merged).toMatchObject([{ project: T, fromPhone: 1, fromPc: 1, pending: 0 }]);
    expect([pair.pc.files(), pair.phone.files()]).toEqual([[P], [P]]);
    expect([pair.pc.backups().length, pair.phone.backups().length]).toEqual([1, 1]);
    const again = await sync();
    expect(again.plan.projects.every((p) => !p.copy.length && !p.merges?.length && !p.conflicts?.length)).toBe(true);
    expect([pair.pc.backups().length, pair.phone.backups().length]).toEqual([1, 1]);
  });

  it('la misma escena: los dos llevan la pregunta, y se responde en cualquiera', async () => {
    await start();
    edit(pair.pc, 'Ana lee', 'Ana corre');
    edit(pair.phone, 'Ana lee', 'Ana duerme');
    await sync();
    expect(pair.phone.read(P)).toBe(pair.pc.read(P));
    const d = open(pair.pc);
    expect(d.pending).toMatchObject([{ kind: 'scene', a: { from: 'Móvil de Ana' }, b: { from: 'PC de Ana' } }]);
    pair.pc.write(P, raw(decide(d, d.pending[0].id, 'b')));
    await sync();
    expect(open(pair.phone)).toMatchObject({ pending: [], content: expect.stringContaining('Ana corre') });
  });

  it('si solo cambió en uno, pasa tal cual aunque su fecha sea más antigua', async () => {
    await start();
    edit(pair.phone, 'Ana lee', 'Ana canta');
    pair.phone.age(P, 1000);
    const mine = pair.phone.read(P);
    await sync();
    expect([pair.pc.read(P), pair.phone.read(P)]).toEqual([mine, mine]);
    expect(pair.pc.backups()).toEqual([]);
  });

  it('si el PC cambia mientras se sincroniza, no se pisa', async () => {
    await start();
    edit(pair.pc, 'Ana lee', 'Ana corre');
    edit(pair.phone, 'un túnel', 'un puente');
    pair.before = (method, url) => {
      if (method === 'POST' && url.includes('/mezcla')) {
        pair.before = () => {};
        edit(pair.pc, 'Luis trabaja', 'Luis descansa');
      }
    };
    await expect(sync()).rejects.toThrow('vuelve a sincronizar');
    expect(pair.pc.read(P)).toContain('Luis descansa');
    await sync();
    expect(pair.phone.read(P)).toBe(pair.pc.read(P));
    for (const text of ['Ana corre', 'Luis descansa', 'un puente']) expect(pair.pc.read(P)).toContain(text);
  });

  it('cortada a mitad, repetirla no duplica escenas ni preguntas', async () => {
    await start();
    edit(pair.pc, 'Ana lee.', 'Ana corre.\n\nEXT. PLAYA - DÍA\n\nOlas.');
    edit(pair.phone, 'Ana lee', 'Ana duerme');
    const { rename } = (window as never as { Capacitor: { Plugins: { Filesystem: Record<string, unknown> } } }).Capacitor.Plugins.Filesystem;
    const fs = (window as never as { Capacitor: { Plugins: { Filesystem: Record<string, unknown> } } }).Capacitor.Plugins.Filesystem;
    fs.rename = async () => Promise.reject(new Error('sin batería'));
    await expect(sync()).rejects.toThrow('sin batería');
    fs.rename = rename;
    await sync();
    const d = open(pair.phone);
    expect(pair.phone.read(P)).toBe(pair.pc.read(P));
    expect(d.pending).toHaveLength(1);
    expect(d.content.match(/EXT\. PLAYA/g)).toHaveLength(1);
  });

  it.each([
    ['de otro proyecto', () => raw(doc('INT. NAVE - DÍA\n\nDespega.')), 'otro-proyecto'],
    ['dañado', () => '{roto', 'danado'],
  ])('uno %s con el mismo nombre no se mezcla: se pregunta', async (_n, other, reason) => {
    pair.pc.write(P, raw(doc()));
    pair.phone.write(P, other());
    const before = [pair.pc.read(P), pair.phone.read(P)];
    const { plan: p } = await sync();
    expect(conflicts(p)).toMatchObject([{ path: P, reason }]);
    expect([pair.pc.read(P), pair.phone.read(P)]).toEqual(before);
    await sync('pc');
    expect(pair.phone.read(P)).toBe(before[0]);
    expect(pair.phone.backups()).toHaveLength(1);
  });

  it('con un PC anterior también junta, y lo dice', async () => {
    pair.close();
    pair = await pairDevices(2);
    await start();
    edit(pair.pc, 'Ana lee', 'Ana escribe');
    edit(pair.phone, 'un túnel', 'un puente');
    const { plan: p } = await sync();
    expect(p.oldPc).toBe(true);
    expect(pair.phone.read(P)).toBe(pair.pc.read(P));
    expect(pair.pc.read(P)).toMatch(/escribe[\s\S]*puente/);
  });
});

describe('los demás archivos', () => {
  const N = 'Investigación/nota.txt';
  it('distinto en los dos y sin saber cuál cambió: se pregunta y, mientras tanto, no se toca', async () => {
    pair.pc.write(N, 'del PC');
    pair.phone.write(N, 'del móvil');
    pair.phone.age(N, 1000);
    expect(conflicts((await sync()).plan)).toMatchObject([{ path: N, pc: { size: 6 }, phone: { size: 10 } }]);
    expect([pair.pc.read(N), pair.phone.read(N)]).toEqual(['del PC', 'del móvil']);
    expect(conflicts((await sync('movil')).plan)).toHaveLength(1);
    expect(pair.pc.read(N)).toBe('del móvil');
    expect(conflicts((await sync()).plan)).toEqual([]);
  });
  it('quedarse con los dos: el del móvil lleva su nombre', async () => {
    pair.pc.write(N, 'del PC');
    pair.phone.write(N, 'del móvil');
    await sync('los-dos');
    const both = ['Investigación/nota (Móvil de Ana).txt', N];
    expect([pair.pc.files(), pair.phone.files()]).toEqual([both, both]);
    expect([pair.pc.read(both[0]), pair.phone.read(N)]).toEqual(['del móvil', 'del PC']);
  });
  it('si solo cambió en uno, no pregunta ni mira la fecha', async () => {
    pair.pc.write(N, 'uno');
    await sync();
    pair.pc.write(N, 'dos');
    pair.pc.age(N, 1000);
    expect(conflicts((await sync()).plan)).toEqual([]);
    expect(pair.phone.read(N)).toBe('dos');
  });
  it('un archivo con otro nombre no vuelve con el antiguo', async () => {
    pair.pc.write(N, 'uno');
    await sync();
    pair.phone.write('Investigación/barcos.txt', 'uno');
    const { rmSync } = await import('node:fs');
    rmSync(`${pair.phone.root()}/${N}`);
    await sync();
    expect([pair.pc.files(), pair.phone.files()]).toEqual([['Investigación/barcos.txt'], ['Investigación/barcos.txt']]);
  });
  it('el Final Draft que sale del guion se rehace con lo juntado, sin preguntar', async () => {
    const F = 'Guion/Guion.fountain';
    await start();
    pair.pc.write(F, open(pair.pc).content);
    await sync();
    for (const [d, a, b] of [[pair.pc, 'Ana lee', 'Ana escribe'], [pair.phone, 'un túnel', 'un puente']] as const) {
      edit(d, a, b);
      d.write(F, open(d).content);
    }
    expect(conflicts((await sync()).plan)).toEqual([]);
    expect(pair.pc.read(F)).toMatch(/escribe[\s\S]*puente/);
    expect(pair.phone.read(F)).toBe(pair.pc.read(F));
    const again = await plan();
    expect(again.projects.every((p) => !p.copy.length && !p.conflicts?.length)).toBe(true);
  });
  it('el que ha cambiado otro programa sí se pregunta', async () => {
    const F = 'Guion/Guion.fountain';
    await start();
    pair.pc.write(F, open(pair.pc).content);
    await sync();
    edit(pair.phone, 'un túnel', 'un puente');
    pair.phone.write(F, open(pair.phone).content);
    pair.pc.write(F, `${open(pair.pc).content}\n\nEscrito en Final Draft.`);
    expect(conflicts((await sync()).plan)).toMatchObject([{ path: F }]);
  });
});

it('en una sola dirección se sustituye, con copia de lo que había', async () => {
  await start();
  edit(pair.pc, 'Ana lee', 'Ana corre');
  edit(pair.phone, 'Ana lee', 'Ana duerme');
  pair.phone.write('nota.txt', 'nueva');
  pair.pc.write('nota.txt', 'vieja');
  await runAll(pair.link, await plan('movil-pc'), () => {});
  expect(pair.pc.read(P)).toBe(pair.phone.read(P));
  expect(pair.pc.backups()).toHaveLength(1);
  const { readdirSync } = await import('node:fs');
  expect(readdirSync(`${pair.pc.home}/papelera`)).toEqual(['0-nota.txt']);
});

it('los recientes también se juntan', async () => {
  const entry = (d: ProjectDocument, updatedAt: number) => ({ id: 'x', name: P, title: T, updatedAt, project: serializeProject(d) });
  const d = doc();
  const put = (x: ProjectDocument) => writeBase({ ...readBase(), recent: [entry(x, 9)] });
  put(d);
  await pair.ask({ base: JSON.stringify({ v: 2, recent: [entry(d, 1)], recovery: [], dictionaries: {} }) });
  await runAll(pair.link, await plan('total', true), () => {});
  put(applyScriptEdit(d, d.content.replace('un túnel', 'un puente')));
  const pc = applyScriptEdit(d, d.content.replace('Ana lee', 'Ana escribe'));
  await pair.ask({ base: JSON.stringify({ v: 2, recent: [entry(pc, 1)], recovery: [], dictionaries: {} }) });
  await runAll(pair.link, await plan('total', true), () => {});
  const { incoming } = await pair.ask();
  for (const base of [readBase(), JSON.parse(incoming!)]) {
    expect(base.recent).toHaveLength(1);
    expect(base.recent[0].project.content).toMatch(/escribe[\s\S]*puente/);
    expect(base.recent[0].project.pending ?? []).toEqual([]);
  }
});

it('dos proyectos distintos con el mismo nombre se quedan los dos en recientes', () => {
  const entry = (text: string, updatedAt: number) => ({ id: text, name: P, title: T, updatedAt, project: serializeProject(doc(text)) });
  const base = (r: ReturnType<typeof entry>) => ({ v: 2 as const, recent: [r], recovery: [], dictionaries: {} });
  const sides = { a: { from: 'Móvil', at: 0 }, b: { from: 'PC', at: 0 } };
  const { plan: p } = mergeBase(base(entry('INT. A - DÍA', 1)), base(entry('INT. B - DÍA', 2)), { sides });
  expect(p.result.recent.map((r) => r.name)).toEqual([P, 'La casa (Móvil).guion']);
});

it('50 sincronizaciones no llenan las carpetas ni las copias', async () => {
  await start();
  const rand = random(7);
  for (let i = 0; i < 50; i++) {
    for (const d of [pair.pc, pair.phone]) {
      if (rand() < 0.3) continue;
      const now = open(d);
      const words = [...now.content.matchAll(/[a-zá-ú]{3,}/g)];
      const w = words[Math.floor(rand() * words.length)];
      d.write(P, raw(applyScriptEdit(now, `${now.content.slice(0, w.index)}pal${'abcdefghij'[i % 10]}${now.content.slice(w.index)}`)));
    }
    await sync();
    expect(pair.phone.read(P)).toBe(pair.pc.read(P));
    const d = open(pair.pc);
    if (d.pending.length) pair.pc.write(P, raw(decide(d, d.pending[0].id, rand() < 0.5 ? 'a' : 'b')));
  }
  expect([pair.pc.files(), pair.phone.files()]).toEqual([[P], [P]]);
  expect(Math.max(pair.pc.backups().length, pair.phone.backups().length)).toBeLessThanOrEqual(5);
}, 60000);

it('lo que se cambia en el PC mientras llega la base no se pierde', () => {
  const d = doc();
  const base = (x: ProjectDocument) => ({
    v: 2 as const, recovery: [], dictionaries: {}, recent: [{ id: 'x', name: P, title: T, updatedAt: 1, project: serializeProject(x) }] });
  const mine = applyScriptEdit(d, d.content.replace('Ana lee', 'Ana corre'));
  const theirs = applyScriptEdit(d, d.content.replace('un túnel', 'un puente'));
  const { recent } = mergeIncoming(base(d), base(mine), base(theirs));
  expect(recent).toHaveLength(1);
  expect(recent[0].project.content).toMatch(/corre[\s\S]*puente/);
  expect(mergeIncoming(base(d), base(d), base(theirs)).recent[0].project).toEqual(serializeProject(theirs));
});

describe('lo que encontró la revisión', () => {
  it('lo escrito en el móvil después de comparar no se pierde en la siguiente', async () => {
    await start();
    const p = await plan();
    edit(pair.phone, 'Luis trabaja', 'Luis TARDE');
    await runAll(pair.link, p, () => {});
    await sync();
    expect([pair.phone.read(P), pair.pc.read(P)].every((t) => t.includes('TARDE'))).toBe(true);
  });
  it('lo escrito en el móvil mientras contesta el PC no se pisa', async () => {
    await start();
    edit(pair.pc, 'Ana lee', 'Ana PC');
    edit(pair.phone, 'un túnel', 'un FON');
    pair.before = (m, u) => {
      if (m !== 'POST' || !u.includes('/mezcla')) return;
      pair.before = () => {};
      edit(pair.phone, 'Luis trabaja', 'Luis TARDE');
    };
    await expect(sync()).rejects.toThrow(/ha cambiado en el móvil/);
    expect(pair.phone.read(P)).toContain('TARDE');
    await sync();
    for (const d of [pair.phone, pair.pc]) expect(d.read(P)).toMatch(/Ana PC[\s\S]*TARDE[\s\S]*FON/);
  });
  it('un archivo del móvil cambiado después de comparar no se sustituye', async () => {
    pair.pc.write('Guion/a.txt', 'uno');
    await sync();
    pair.pc.write('Guion/a.txt', 'dos');
    const p = await plan();
    pair.phone.write('Guion/a.txt', 'mío');
    await expect(runAll(pair.link, p, () => {})).rejects.toThrow(/ha cambiado en el móvil/);
    expect(pair.phone.read('Guion/a.txt')).toBe('mío');
  });
  it('si el PC no llega a quedarse la lista de recientes, lo del móvil no vuelve atrás', async () => {
    const d = doc();
    const entry = (x: ProjectDocument, updatedAt: number) => ({ id: 'x', name: P, title: T, updatedAt, project: serializeProject(x) });
    const pcBase = JSON.stringify({ v: 2, recent: [entry(d, 1)], recovery: [], dictionaries: {} });
    writeBase({ ...readBase(), recent: [entry(d, 1)] });
    const total = async () => runAll(pair.link, await plan('total', true), () => {});
    await pair.ask({ base: pcBase });
    await total();
    writeBase({ ...readBase(), recent: [entry(applyScriptEdit(d, d.content.replace('un túnel', 'un FON')), 5)] });
    await total(); // el PC cierra la ventana sin guardarla
    await pair.ask({ base: pcBase });
    await total();
    expect(JSON.stringify(readBase().recent)).toContain('un FON');
    // Y cuando sí la guarda, lo que cambie luego en el PC llega
    const taken = JSON.parse((await pair.ask()).incoming!);
    const [r] = taken.recent;
    taken.recent = [{ ...r, updatedAt: 9, project: { ...r.project, content: r.project.content.replace('Ana lee', 'Ana PC') } }];
    await pair.ask({ base: JSON.stringify(taken) });
    await total();
    expect(readBase().recent[0].project).toMatchObject({ content: expect.stringMatching(/Ana PC[\s\S]*un FON/) });
    expect(readBase().recent[0].project.pending ?? []).toEqual([]);
  });
  it('el mismo proyecto de la 3.3 abierto por separado en cada equipo se junta', async () => {
    pair.pc.write(P, raw(doc()));
    pair.phone.write(P, raw(doc()));
    edit(pair.phone, 'un túnel', 'un FON');
    const { plan: p } = await sync();
    expect(conflicts(p)).toEqual([]);
    expect(pair.phone.read(P)).toBe(pair.pc.read(P));
    // Los dos identificadores son desde ahora el mismo proyecto
    expect(project(pair.pc)).toMatchObject({ project_id: expect.any(String), same_as: [expect.any(String)] });
  });
  it('dos proyectos distintos sin identificador no se mezclan', async () => {
    const bare = (d: ProjectDocument) => {
      const { cards: _c, project_id: _p, ...rest } = serializeProject(d);
      return JSON.stringify(rest);
    };
    pair.pc.write(P, bare(doc()));
    pair.phone.write(P, bare(doc('INT. NAVE - DÍA\n\nDespega.\n\nEXT. LUNA - DÍA\n\nPolvo.')));
    expect(conflicts(await plan())).toMatchObject([{ path: P, reason: 'otro-proyecto' }]);
  });
});
