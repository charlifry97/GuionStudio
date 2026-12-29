import { describe, expect, it } from 'vitest';
import { addComment, answer, commentAt, readComments, removeComment } from '../src/lib/comments';
import { createCharacter } from '../src/lib/characters';
import { createDocFromProject } from '../src/lib/documents';
import {
  accept, addBelow, changeLine, changesBetween, ownChanges, revertChange, waitingOf, importReturn, keepChange, makePack, makeReturn, openPack, placeOf, placesFor, adoptReturn, readPack, readReviews, reject, reviewingOf, type Pack, type ReturnPack, type SendPack, roleIn,
} from '../src/lib/review';
import { applyScriptEdit, redoScript, reorderScene, undoScript } from '../src/lib/scriptEdits';
import { orderOf } from '../src/lib/board';
import { parseImportedFile, serializeProject } from '../src/lib/storage';
import { random, sceneHeadings } from './helpers';
import type { ProjectDocument } from '../src/types/guion';

const TEXT = `INT. BAR - NOCHE

Ana espera sola en la barra.

ANA
Hola.

EXT. PUERTO - DÍA

Un barco se aleja despacio.

INT. TREN - DÍA

LUIS
Adiós.
`;
const none = { story: false, people: false, cards: false, comments: false };
const doc = (text = TEXT): ProjectDocument => createDocFromProject({ ...parseImportedFile(text, 'x.txt').project, title: 'La casa' });
const travel = <T extends Pack>(p: T): T => {
  const r = readPack(JSON.stringify(p));
  if (!r || 'locked' in r) throw new Error('no se lee');
  return r as T;
};
const send = (d: ProjectDocument, mode: 'comment' | 'edit' = 'edit', include = none) => travel(makePack(d, { from: 'Carlos', to: 'Marta', mode, message: 'Mira', include }));
const edit = (d: ProjectDocument, from: string, to: string) => applyScriptEdit(d, d.content.replace(from, to));
/** Ida y vuelta: Marta cambia el guion con `change` y lo devuelve */
const round = (d: ProjectDocument, change: (r: ProjectDocument) => ProjectDocument, mode: 'comment' | 'edit' = 'edit') =>
  travel(makeReturn(change(openPack(send(d, mode), 'Marta'))));
const got = (d: ProjectDocument, pack: Pack) => importReturn(d, pack)!;
const review = (d: ProjectDocument) => {
  const [rid, r] = Object.entries(readReviews(d))[0];
  return { rid, list: Object.entries(r.changes) };
};

describe('empaquetar', () => {
  it('solo viaja lo que se ha marcado', () => {
    let d = createCharacter(doc(), 'EVA')[0];
    d = addComment({ ...d, storySections: { ...d.storySections, Logline: 'secreto' } }, commentAt(d, 0), 'C', 'privado');
    d = { ...d, cards: { ...d.cards, data: { [d.cards.placed[0].id]: { notes: 'mía' } }, unplaced: [{ id: 'u1', heading: 'x', text: 'fuera', ranges: [], origin: 'idea' }] } };
    const raw = JSON.stringify(send(d));
    for (const s of ['secreto', 'privado', 'mía', 'EVA', 'fuera']) expect(raw).not.toContain(s);
    const all = send(d, 'edit', { story: true, people: true, cards: true, comments: true });
    for (const s of ['secreto', 'privado', 'mía', 'EVA']) expect(JSON.stringify(all)).toContain(s);
    expect(JSON.stringify(all)).not.toContain('fuera');
  });
  it('al abrirlo es un proyecto aparte, con el mismo guion y las mismas escenas', () => {
    const d = doc();
    const r = openPack(send(d), 'Marta');
    expect(r.projectId).not.toBe(d.projectId);
    expect(r.content).toBe(d.content);
    expect(r.cards.placed).toEqual(d.cards.placed);
    expect(reviewingOf(r)).toMatchObject({ from: 'Carlos', me: 'Marta', mode: 'edit', message: 'Mira' });
    const again = createDocFromProject(parseImportedFile(JSON.stringify(serializeProject(r)), 'x.guion').project);
    expect(reviewingOf(again)).toEqual(reviewingOf(r));
  });
  it('no confunde otros archivos con un paquete', () => {
    for (const raw of ['', 'hola', '{}', '[]', JSON.stringify(serializeProject(doc())), '{"application":"GuionStudio","pack":1}', '{"application":"GuionStudio","pack":1,"kind":"send","project":{"content":3}}'])
      expect(readPack(raw)).toBeNull();
  });
  it('un paquete de una versión más nueva se reconoce como tal', () => {
    expect(readPack(JSON.stringify({ ...send(doc()), pack: 2 }))).toEqual({ locked: 'newer' });
  });
});

describe('lo que vuelve', () => {
  it('sin cambios no trae nada', () => {
    const d = doc();
    expect(got(d, round(d, (r) => r))).toMatchObject({ comments: 0, changes: 0 });
  });
  it('no cambia el guion por sí solo; aceptar aplica solo ese cambio, y se deshace', () => {
    const d = doc();
    const r = got(d, round(d, (x) => edit(edit(x, 'sola en la barra', 'de pie'), 'Adiós.', 'Hasta nunca.')));
    expect(r.changes).toBe(2);
    expect(r.doc.content).toBe(TEXT);
    const { rid, list } = review(r.doc);
    const one = accept(r.doc, rid, list[0][0])!;
    expect(one.content).toBe(TEXT.replace('sola en la barra', 'de pie'));
    expect(review(one).list[0][1].state).toBe('yes');
    const back = undoScript(one);
    expect(back.content).toBe(TEXT);
    expect(review(back).list[0][1].state).toBeUndefined();
    expect(review(redoScript(back)).list[0][1].state).toBe('yes');
  });
  it('rechazar no lo borra de la revisión', () => {
    const d = doc();
    const r = got(d, round(d, (x) => edit(x, 'Adiós.', 'Hasta nunca.'))).doc;
    const { rid, list } = review(r);
    const no = reject(r, rid, list[0][0]);
    expect(no.content).toBe(TEXT);
    expect(review(no).list[0][1]).toMatchObject({ state: 'no', after: 'Hasta nunca.\n' });
  });
  it('se aplica aunque el original haya cambiado entretanto', () => {
    const d = doc();
    const pack = round(d, (x) => edit(x, 'Adiós.', 'Hasta nunca.'));
    let mine = reorderScene(edit(d, 'Ana espera', 'Ana bebe'), 2, -2);
    mine = got(mine, pack).doc;
    const { rid, list } = review(mine);
    const after = accept(mine, rid, list[0][0])!;
    expect(after.content).toContain('Hasta nunca.');
    expect(after.content).toContain('Ana bebe');
    expect(sceneHeadings(after.content)[0]).toBe('INT. TREN - DÍA');
  });
  it('si ese mismo trozo ha cambiado, no lo pisa: se puede guardar aparte', () => {
    const d = doc();
    const pack = round(d, (x) => edit(x, 'Adiós.', 'Hasta nunca.'));
    const mine = got(edit(d, 'Adiós.', 'Me voy.'), pack).doc;
    const { rid, list } = review(mine);
    expect(placeOf(mine)(list[0][1]).fits).toBe(false);
    expect(accept(mine, rid, list[0][0])).toBeNull();
    const kept = keepChange(mine, rid, list[0][0]);
    expect(kept.content).toContain('Me voy.');
    expect(kept.cards.unplaced[0]).toMatchObject({ from: 'Marta' });
    expect(kept.cards.unplaced[0].text).toContain('Hasta nunca.');
  });
  it('escena nueva, escena quitada y escena movida', () => {
    const d = doc();
    const added = got(d, round(d, (x) => edit(x, 'INT. TREN', 'EXT. PLAYA - DÍA\n\nOlas.\n\nINT. TREN'))).doc;
    const a = review(added);
    expect(a.list.map(([, c]) => c.kind)).toEqual(['add']);
    const withIt = accept(added, a.rid, a.list[0][0])!;
    expect(sceneHeadings(withIt.content)).toEqual(['INT. BAR - NOCHE', 'EXT. PUERTO - DÍA', 'EXT. PLAYA - DÍA', 'INT. TREN - DÍA']);
    expect(withIt.content).toContain('despacio.\n\nEXT. PLAYA - DÍA\n\nOlas.\n\nINT. TREN');
    expect(undoScript(withIt).content).toBe(TEXT);

    const removed = got(d, round(d, (x) => edit(x, 'EXT. PUERTO - DÍA\n\nUn barco se aleja despacio.\n\n', ''))).doc;
    const b = review(removed);
    expect(b.list.map(([, c]) => c.kind)).toEqual(['remove']);
    const without = accept(removed, b.rid, b.list[0][0])!;
    expect(sceneHeadings(without.content)).toEqual(['INT. BAR - NOCHE', 'INT. TREN - DÍA']);
    expect(without.cards.unplaced[0].text).toContain('Un barco');

    const moved = got(d, round(d, (x) => reorderScene(x, 2, -2))).doc;
    const m = review(moved);
    expect(m.list.map(([, c]) => c.kind)).toEqual(['move']);
    expect(orderOf(accept(moved, m.rid, m.list[0][0])!)).toEqual([2, 0, 1].map((i) => d.cards.placed[i].id));
  });
  it('un párrafo nuevo entra detrás del suyo, aunque haya otros iguales', () => {
    const text = TEXT.replace('LUIS\nAdiós.', 'ANA\nHola.\n\nLUIS\nAdiós.');
    const d = doc(text);
    const at = text.lastIndexOf('Hola.') + 'Hola.\n'.length;
    const r = got(d, round(d, (x) => applyScriptEdit(x, `${text.slice(0, at)}\nSilencio.\n${text.slice(at)}`))).doc;
    const { rid, list } = review(r);
    expect(accept(r, rid, list[0][0])!.content).toBe(`${text.slice(0, at)}\nSilencio.\n${text.slice(at)}`);
  });
  it('si solo podía comentar, no trae cambios', () => {
    const d = doc();
    expect(got(d, round(d, (x) => edit(x, 'Adiós.', 'NO'), 'comment'))).toMatchObject({ changes: 0 });
  });
  it('los comentarios llegan una sola vez y no pisan los que hay', () => {
    const d = addComment(doc(), commentAt(doc(), 0), 'Carlos', 'mío');
    const [id] = Object.keys(readComments(d));
    const pack = travel(makeReturn(answer(addComment(openPack(send(d, 'comment', { ...none, comments: true }), 'Marta'), commentAt(d, 40), 'Marta', 'suyo'), id, 'Marta', 'respuesta')));
    const bad = JSON.parse(JSON.stringify(pack));
    bad.project.comments[id].text = 'cambiado';
    const one = got(d, travel(bad));
    expect(one.comments).toBe(2);
    expect(readComments(one.doc)[id].text).toBe('mío');
    expect(Object.values(readComments(one.doc)[id].replies!)[0].text).toBe('respuesta');
    expect(got(one.doc, pack)).toMatchObject({ comments: 0, changes: 0 });
  });
  it('un comentario que el autor quitó mientras tanto no vuelve', () => {
    const d = addComment(doc(), commentAt(doc(), 0), 'Carlos', 'mío');
    const pack = travel(makeReturn(openPack(send(d, 'comment', { ...none, comments: true }), 'Marta')));
    expect(readComments(got(removeComment(d, Object.keys(readComments(d))[0]), pack).doc)).toEqual({});
  });
  it('si devuelve otra vez, lo decidido se queda y lo demás se actualiza', () => {
    const d = doc();
    const r1 = edit(edit(openPack(send(d), 'Marta'), 'Adiós.', 'Uno.'), 'despacio', 'deprisa');
    let mine = got(d, travel(makeReturn(r1))).doc;
    const { rid, list } = review(mine);
    mine = reject(mine, rid, list.find(([, c]) => c.after.includes('deprisa'))![0]);
    mine = got(mine, travel(makeReturn(edit(r1, 'Uno.', 'Dos.')))).doc;
    const now = review(mine).list.map(([, c]) => [c.after.trim(), c.state]);
    expect(now).toEqual(expect.arrayContaining([['Un barco se aleja deprisa.', 'no'], ['Dos.', undefined]]));
    expect(now).toHaveLength(2);
  });
  it('dos personas a la vez: cada revisión por su lado', () => {
    const d = doc();
    let mine = got(d, round(d, (x) => edit(x, 'Adiós.', 'Uno.'))).doc;
    mine = got(mine, travel(makeReturn(edit(openPack(send(d), 'Luis'), 'Adiós.', 'Dos.')))).doc;
    expect(Object.values(readReviews(mine)).map((r) => r.by).sort()).toEqual(['Luis', 'Marta']);
  });
  it('de otro proyecto, no entra', () => {
    expect(importReturn(doc(), round(doc(), (x) => x))).toBeNull();
  });
  it('al azar: aceptarlo todo sobre el original deja el guion de quien revisa', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const rnd = random(seed);
      const pick = (n: number) => Math.floor(rnd() * n);
      const text = Array.from({ length: 5 }, (_, i) => `INT. SITIO ${i} - DÍA\n\nLínea ${i} a.\n\nIgual.\n\nANA\nFrase ${i}.\n`).join('\n');
      const d = doc(text);
      const pack = round(d, (x) => {
        let r = x;
        for (let k = 0; k < 4; k++) {
          const lines = r.content.split('\n');
          const at = lines.map((l, i) => (l.trim() && !l.startsWith('INT') ? i : -1)).filter((i) => i >= 0);
          const i = at[pick(at.length)];
          const what = pick(3);
          if (what === 0) lines[i] = `Otra ${seed}-${k}.`;
          else if (what === 1) lines.splice(i + 1, 0, '', `Nueva ${seed}-${k}.`);
          else lines.splice(i, 1);
          r = applyScriptEdit(r, lines.join('\n'));
        }
        return r;
      });
      let mine = got(d, pack).doc;
      const { rid, list } = review(mine).list.length ? review(mine) : { rid: '', list: [] };
      for (const [id] of list) mine = accept(mine, rid, id) ?? mine;
      expect(mine.content.replace(/\n+/g, '\n').trim(), `semilla ${seed}`).toBe(pack.project.content.replace(/\n+/g, '\n').trim());
    }
  });
});

it('changesBetween no ve los espacios como cambios', () => {
  const d = doc();
  expect(changesBetween(serializeProject(d), serializeProject(edit(d, 'ANA\n', 'ANA \n')))).toEqual([]);
  expect(changesBetween(serializeProject(d), serializeProject(edit(d, 'ANA\n', 'EVA\n')))).toHaveLength(1);
});

describe('escribir desde la revisión', () => {
  const at = (d: ProjectDocument, s: string) => d.content.indexOf(s);
  it('cambia una línea, y vacía la quita sin dejar huecos', () => {
    const d = doc();
    expect(changeLine(d, at(d, 'Hola.'), 'Buenas.').content).toBe(TEXT.replace('Hola.', 'Buenas.'));
    expect(changeLine(d, at(d, 'Ana espera'), '  ').content).toBe(TEXT.replace('Ana espera sola en la barra.\n\n', ''));
    expect(changeLine(d, at(d, 'Hola.'), '').content).toBe(TEXT.replace('Hola.\n', ''));
    expect(changeLine(d, at(d, 'Hola.'), 'Hola.')).toBe(d);
  });
  it('añade debajo: aparte tras una acción, pegado tras un nombre', () => {
    const d = doc();
    expect(addBelow(d, at(d, 'Ana espera'), 'Bebe.').content).toBe(TEXT.replace('barra.\n', 'barra.\n\nBebe.\n'));
    expect(addBelow(d, at(d, 'LUIS'), '(bajo)').content).toBe(TEXT.replace('LUIS\n', 'LUIS\n(bajo)\n'));
    expect(addBelow(d, at(d, 'Adiós.'), 'Se va.').content).toBe(TEXT.replace('Adiós.\n', 'Adiós.\n\nSe va.\n'));
    expect(addBelow(d, 0, ' ')).toBe(d);
  });
  it('quien revisa puede deshacer un cambio suyo sin tocar los demás', () => {
    const r = openPack(send(doc()), 'Marta');
    const both = edit(edit(r, 'Hola.', 'Buenas.'), 'Adiós.\n', 'Adiós.\n\nEXT. PLAYA - DÍA\n\nOlas.\n');
    const [one, two] = ownChanges(both);
    expect([one.kind, two.kind]).toEqual(['edit', 'add']);
    expect(revertChange(both, one).content).toBe(both.content.replace('Buenas.', 'Hola.'));
    expect(ownChanges(revertChange(both, two)).map((c) => c.kind)).toEqual(['edit']);
    expect(ownChanges(revertChange(revertChange(both, two), one))).toEqual([]);
  });
  it('una escena movida se propone en su sitio nuevo', () => {
    const d = doc();
    const moved = got(d, round(d, (x) => reorderScene(x, 2, -1))).doc;
    const [, c] = review(moved).list[0];
    const place = placeOf(moved)(c);
    // Luis sube, o el puerto baja: en los dos casos entra detrás de quien lleva delante
    expect(place.fits).toBe(true);
    expect([at(d, 'EXT. PUERTO'), d.content.length]).toContain(place.to);
  });
});

it('lo que espera respuesta: lo de otras personas, sin contar lo propio ni lo ya decidido', () => {
  const d = addComment(doc(), commentAt(doc(), 0), 'Carlos', 'mío');
  expect(waitingOf(d, 'Carlos')).toBeNull();
  const mine = got(d, round(d, (x) => addComment(edit(x, 'Adiós.', 'Uno.'), commentAt(x, 0), 'Marta', 'suyo'))).doc;
  const w = waitingOf(mine, 'Carlos')!;
  expect(w).toMatchObject({ who: 'Marta', comments: 1, changes: 1 });
  const { rid, list } = review(mine);
  const less = waitingOf(reject(mine, rid, list[0][0]), 'Carlos')!;
  expect(less).toMatchObject({ comments: 1, changes: 0 });
  expect(less.mark).not.toBe(w.mark);
});

describe('de quién es cada proyecto', () => {
  it('distingue lo tuyo, la tutoría y la colaboración, también tras guardarlo', () => {
    const own = doc();
    const send = (mode: 'comment' | 'edit') =>
      openPack(makePack(own, { from: 'Ana', to: 'Marta', mode, message: '', include: { story: false, people: false, cards: false, comments: false } }), 'Marta');
    expect(roleIn(serializeProject(own).reviewing)).toEqual({ kind: 'own', from: '' });
    expect(roleIn(serializeProject(send('comment')).reviewing)).toEqual({ kind: 'tutor', from: 'Ana' });
    expect(roleIn(serializeProject(send('edit')).reviewing)).toEqual({ kind: 'collab', from: 'Ana' });
    expect(roleIn('roto')).toEqual({ kind: 'own', from: '' });
  });
});

describe('una revisión que vuelve siempre tiene dónde ir', () => {
  const named = (title: string, text = TEXT) => createDocFromProject({ ...parseImportedFile(text, 'x.txt').project, title });
  const sentBack = (d: ProjectDocument) => round(d, (r) => addComment(r, commentAt(r, 0), 'Marta', 'nota')) as ReturnPack;
  const place = (key: string, d: ProjectDocument) => ({ key, detail: '', doc: d });

  it('un proyecto antiguo, reabierto con otro identificador, se reconoce por título y contenido', () => {
    const pack = sentBack(named('La casa'));
    const again = named('la casa ');
    expect(importReturn(again, pack)).toBeNull();
    const found = placesFor([place('otro', named('Otra', 'INT. X - DÍA')), place('viejo', named('La casa', 'INT. Y - DÍA')), place('bueno', again)], pack);
    expect(found.places.map((p) => p.key)).toEqual(['bueno', 'viejo', 'otro']);
    expect(found).toMatchObject({ pick: 'bueno', sure: false, twin: true });
    expect(placesFor([place('a', named('La casa')), place('b', named('La casa'))], pack).twin).toBe(false);
    // Al abrir, los títulos pasan a mayúsculas: sigue siendo el mismo texto
    const typed = { ...again, content: `${again.content.toLowerCase()}\n` };
    expect(placesFor([place('a', typed)], pack).twin).toBe(true);
    // Elegido a mano entra, y la próxima vez ya se reconoce solo
    const done = importReturn(adoptReturn(again, pack), pack)!;
    expect(done.comments).toBe(1);
    expect(placesFor([place('a', named('La casa')), place('b', done.doc)], pack)).toMatchObject({ pick: 'b', sure: true });
    expect(serializeProject(done.doc).same_as).toContain(pack.base.project_id);
  });
  it('si no hay ninguno que se parezca no elige por su cuenta, y nunca ofrece un guion ajeno', () => {
    const mine = named('La casa');
    const pack = sentBack(mine);
    const foreign = openPack(send(mine) as SendPack, 'Marta');
    expect(placesFor([place('x', named('Otra', 'INT. X - DÍA')), place('ajeno', foreign)], pack)).toMatchObject({ pick: '', sure: false, places: [{ key: 'x' }] });
  });
  it('sin el proyecto se puede abrir tal como se envió', () => {
    const pack = sentBack(named('La casa'));
    const copy = createDocFromProject(pack.base);
    expect([copy.projectTitle, copy.content, importReturn(copy, pack)!.comments]).toEqual(['La casa', pack.base.content, 1]);
  });
});
