import { describe, expect, it } from 'vitest';
import { addComment, answer, commentAt, commentsFrom, findSpot, readComments, removeComment, setDone } from '../src/lib/comments';
import { createDocFromProject } from '../src/lib/documents';
import { mergeProjects } from '../src/lib/merge';
import { applyScriptEdit, reorderScene } from '../src/lib/scriptEdits';
import { parseImportedFile, serializeProject } from '../src/lib/storage';
import type { ProjectDocument } from '../src/types/guion';

const TEXT = `INT. BAR - NOCHE

Ana espera sola en la barra.

ANA
Hola.

EXT. PUERTO - DÍA

Un barco se aleja despacio.

ANA
Hola.
`;
const doc = (text = TEXT): ProjectDocument => createDocFromProject({ ...parseImportedFile(text, 'x.txt').project, title: 'La casa' });
const only = (d: ProjectDocument) => Object.entries(readComments(d))[0];
const quoted = (d: ProjectDocument) => {
  const s = findSpot(d)(only(d)[1]);
  return s && { text: d.content.slice(s.start, s.end), exact: s.exact };
};

describe('comentarios', () => {
  it('guarda la escena y la línea, y viaja en el proyecto', () => {
    const base = doc();
    const d = addComment(base, commentAt(base, 0), 'Carlos', 'Más corto');
    const at = TEXT.lastIndexOf('Hola.');
    const e = addComment(base, commentAt(base, at), 'Carlos', '¿Otra vez?');
    expect(only(d)[1]).toMatchObject({ by: 'Carlos', text: 'Más corto', quote: 'INT. BAR - NOCHE' });
    const back = createDocFromProject(parseImportedFile(JSON.stringify(serializeProject(e)), 'x.guion').project);
    expect(findSpot(back)(only(back)[1])!.start).toBe(at);
  });
  it('sigue a su línea al escribir delante y al mover la escena', () => {
    const base = doc();
    let d = addComment(base, commentAt(base, TEXT.lastIndexOf('Hola.')), 'C', 'x');
    d = applyScriptEdit(d, `INT. NUEVA - DÍA\n\nHola.\n\n${d.content}`);
    expect(findSpot(d)(only(d)[1])!.start).toBe(d.content.lastIndexOf('Hola.'));
    d = reorderScene(d, 2, -2);
    expect(findSpot(d)(only(d)[1])!.start).toBe(d.content.indexOf('Hola.'));
  });
  it('si la línea cambia un poco la encuentra; si desaparece, queda en su escena', () => {
    const base = doc();
    const c = addComment(base, commentAt(base, TEXT.indexOf('Un barco')), 'C', 'x');
    expect(quoted(applyScriptEdit(c, TEXT.replace('despacio', 'muy despacio')))).toEqual({ text: 'Un barco se aleja muy despacio.', exact: false });
    expect(quoted(applyScriptEdit(c, TEXT.replace('Un barco se aleja despacio.', 'Nadie.')))).toEqual({ text: 'EXT. PUERTO - DÍA', exact: false });
  });
  it('si la escena ya no está, no se pierde', () => {
    const base = doc();
    const c = addComment(base, commentAt(base, TEXT.indexOf('Un barco')), 'C', 'x');
    const d = applyScriptEdit(c, TEXT.slice(0, TEXT.indexOf('EXT.')));
    expect(quoted(d)).toBeNull();
    expect(only(d)[1].quote).toBe('Un barco se aleja despacio.');
  });
  it('un comentario general no tiene sitio', () => {
    const d = addComment(doc(), commentAt(doc(), null), 'C', 'Muy bien');
    expect(quoted(d)).toBeNull();
  });
  it('responder, resolver y quitar; uno en blanco no se guarda', () => {
    let d = addComment(doc(), commentAt(doc(), 0), 'C', 'x');
    const [id] = only(d);
    d = setDone(answer(d, id, 'Marta', 'Vale'), id, true);
    expect(only(d)[1].done).toBe(true);
    expect(Object.values(only(d)[1].replies!)).toMatchObject([{ by: 'Marta', text: 'Vale' }]);
    expect(answer(d, id, 'M', '  ')).toBe(d);
    expect(readComments(removeComment(d, id))).toEqual({});
    expect(addComment(d, commentAt(d, 0), 'C', ' ')).toBe(d);
  });
  it('salta los dañados', () => {
    const d = { ...doc(), extra: { comments: { a: 3, b: { text: 'x' }, c: { by: 'C', at: 1, text: 'bien', scene: '' }, d: { by: 'C', at: 1, text: 'y', scene: '', replies: { r: 4 } } } } };
    expect(Object.keys(readComments(d))).toEqual(['c', 'd']);
    expect(readComments(d).d.replies).toEqual({});
  });
  it('al sincronizar se suman los de los dos equipos, y las respuestas', () => {
    const base = addComment(doc(), commentAt(doc(), 0), 'C', 'uno');
    const [id] = only(base);
    const a = answer(base, id, 'C', 'desde el PC');
    const b = addComment(answer(base, id, 'C', 'desde el móvil'), commentAt(base, 0), 'C', 'dos');
    const m = mergeProjects(serializeProject(base), serializeProject(a), serializeProject(b), { a: { from: 'PC', at: 1 }, b: { from: 'Móvil', at: 2 } });
    const merged = createDocFromProject(m.project);
    expect(m.decisions).toEqual([]);
    expect(Object.values(readComments(merged)).map((c) => c.text).sort()).toEqual(['dos', 'uno']);
    expect(Object.keys(readComments(merged)[id].replies!)).toHaveLength(2);
  });
});

it('dos equipos comentan y responden a la vez: se juntan todos', () => {
  const base = addComment(doc(), commentAt(doc(), 0), 'Ana', 'uno');
  const [id] = Object.keys(readComments(base));
  const a = addComment(answer(base, id, 'Ana', 'respuesta de Ana'), commentAt(base, 30), 'Ana', 'dos');
  const b = setDone(answer(base, id, 'Luis', 'respuesta de Luis'), id, true);
  const { project } = mergeProjects(serializeProject(base), serializeProject(a), serializeProject(b), { a: { from: 'A', at: 1 }, b: { from: 'B', at: 2 } });
  const all = commentsFrom(project.comments);
  expect(Object.keys(all)).toHaveLength(2);
  expect(all[id].done).toBe(true);
  expect(Object.values(all[id].replies!).map((r) => r.text).sort()).toEqual(['respuesta de Ana', 'respuesta de Luis']);
  expect(project.pending ?? []).toEqual([]);
});
