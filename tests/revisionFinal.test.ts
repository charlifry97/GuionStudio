// Fallos encontrados en la revisión final de la 4.0: cada prueba falló antes de corregirlo.
import { beforeEach, describe, expect, it } from 'vitest';
import { addIdea, arrange, editData, orderOf, removeLoose } from '../src/lib/board';
import { listBackups } from '../src/lib/backups';
import { createCharacter, editCharacter } from '../src/lib/characters';
import { adopt, current, decide, undoMerge, undoStory } from '../src/lib/decisions';
import { createDocFromProject } from '../src/lib/documents';
import { mergeProjects } from '../src/lib/merge';
import { forgetProjectFiles, joinOpened, writeProjectFile } from '../src/lib/projectFile';
import { accept, addBelow, changeLine, importReturn, makePack, makeReturn, openPack, readReviews } from '../src/lib/review';
import { applyScriptEdit, redoScript, reorderScene, undoScript } from '../src/lib/scriptEdits';
import { loadRecoverySessions, parseImportedFile, saveRecoverySession, serializeProject } from '../src/lib/storage';
import { dropReceived, keepReceived, loadReceived } from '../src/lib/wifi';
import type { GuionProjectFile, ProjectDocument } from '../src/types/guion';
import { fakeFolders } from './fakeFolders';
import { random } from './helpers';

const TEXT = 'INT. CASA - DIA\n\nAna entra.\n\nEXT. CALLE - NOCHE\n\nLuis corre.\n\nINT. BAR - DIA\n\nBeben.\n';
const make = (text = TEXT): ProjectDocument =>
  createDocFromProject(serializeProject(createDocFromProject({ ...parseImportedFile(text, 'x.txt').project, title: 'La casa' })));
const file = serializeProject;
const copy = (d: ProjectDocument) => createDocFromProject(file(d));
const sides = { a: { from: 'Móvil', at: 1 }, b: { from: 'PC', at: 2 } };
const merge = (o: GuionProjectFile, a: GuionProjectFile, b: GuionProjectFile) => mergeProjects(o, a, b, sides);
const says = (p: unknown, s: string) => JSON.stringify(p).includes(s);
const none = { story: false, people: false, cards: false, comments: false };

beforeEach(() => {
  localStorage.clear();
  forgetProjectFiles();
});

describe('deshacer una mezcla no borra lo del otro equipo', () => {
  const setup = () => {
    const o = make();
    const phone = applyScriptEdit(copy(o), `${o.content}\nEXT. PLAYA - DIA\n\nEscrito en el móvil.\n`);
    phone.storySections = { ...phone.storySections, Sinopsis: 'Sinopsis del móvil.' };
    const joined = merge(file(o), file(phone), file(o)).project;
    return { o, joined };
  };
  it.each(['Deshacer del aviso', 'Ctrl+Z'])('%s: la próxima vez se pregunta', (how) => {
    const { o, joined } = setup();
    const pc = adopt(copy(o), joined);
    const back = how === 'Ctrl+Z' ? undoScript(pc) : undoMerge(pc, file(o));
    expect(says(back.content, 'Escrito en el móvil')).toBe(false);
    const r = merge(joined, joined, file(back));
    expect(r.project.content).toContain('Escrito en el móvil.');
    expect(r.decisions.map((d) => d.kind)).toContain('scene');
    expect(r.project).not.toHaveProperty('undone_merge');
    // Sin nada nuevo que juntar, no se repite la pregunta
    expect(merge(file(back), { ...file(back), title: 'Otro' }, file(back)).decisions).toEqual([]);
  });
  it('en un texto de la historia tampoco', () => {
    const { o, joined } = setup();
    const back = undoStory(adopt(copy(o), joined), 'Sinopsis');
    expect(back.storySections.Sinopsis).toBe('');
    expect(says(merge(joined, joined, file(back)).project, 'Sinopsis del móvil')).toBe(true);
  });
  it('rehacer lo deja como si no se hubiera deshecho', () => {
    const { o, joined } = setup();
    expect(file(redoScript(undoScript(adopt(copy(o), joined))))).not.toHaveProperty('undone_merge');
  });
  it('lo juntado queda en una copia antes de guardar lo de antes', async () => {
    fakeFolders();
    const { o, joined } = setup();
    await writeProjectFile(joined);
    await writeProjectFile(file(undoMerge(adopt(copy(o), joined), file(o))));
    expect((await listBackups('La casa')).map((b) => b.kind)).toContain('mezcla');
  });
});

describe('escenas quitadas en un equipo y trabajadas en el otro', () => {
  it('lo escrito en una escena que luego se retiró sigue en «Sin colocar»', () => {
    const o = make();
    const id = o.cards.placed[1].id;
    const phone = applyScriptEdit(copy(o), o.content.replace('corre.', 'corre. Párrafo nuevo.'));
    const retired = arrange(phone, orderOf(phone).filter((k) => k !== id), 'X');
    const pc = applyScriptEdit(copy(o), o.content.replace('corre.', 'corre deprisa.'));
    const r = merge(file(o), file(retired), file(pc)).project;
    expect(r.content).toContain('corre deprisa.');
    expect(r.cards!.unplaced.map((u) => u.text).join()).toContain('Párrafo nuevo.');
  });
  it('las notas nuevas de una escena borrada en el otro no se pierden: se pregunta', () => {
    const o = editData(make(), make().cards.placed[1].id, {});
    const id = o.cards.placed[1].id;
    const a = editData(copy(o), id, { notes: 'Nota importante' });
    const gone = removeLoose(arrange(copy(o), orderOf(o).filter((k) => k !== id), 'X'), id);
    const r = merge(file(o), file(a), file(gone));
    expect(r.project.cards!.data[id]?.notes).toBe('Nota importante');
    expect(r.decisions.map((d) => d.b.gone)).toEqual([true]);
  });
  it('al azar: ninguna palabra escrita desaparece', () => {
    for (let s = 1; s <= 400; s++) {
      const rnd = random(s);
      const pick = <T,>(l: T[]) => l[Math.floor(rnd() * l.length)];
      const heads = ['INT. CASA - DIA', 'EXT. CALLE - NOCHE', 'INT. BAR - DIA'];
      let t = 0;
      const o = make(Array.from({ length: 4 }, () => `${pick(heads)}\n\nbase${t++} acción.\n\n`).join(''));
      const work = (tag: string) => {
        let d = copy(o);
        for (let i = 0; i < 3; i++) {
          const [z, word, order] = [rnd(), `${tag}${t++}tok`, orderOf(d)];
          const at = d.content.indexOf('\n', Math.floor(rnd() * d.content.length));
          if (z < 0.35 && at >= 0) d = applyScriptEdit(d, `${d.content.slice(0, at)} ${word}${d.content.slice(at)}`);
          else if (z < 0.6 && order.length > 1) { const id = pick(order); d = arrange(d, order.filter((k) => k !== id), 'INT. X'); }
          else if (z < 0.75) d = reorderScene(d, 0, 1);
          else if (z < 0.9 && d.cards.placed.length) d = editData(d, pick(d.cards.placed).id, { notes: word });
          else d = addIdea(d, `i${word}`, word);
        }
        return file(d);
      };
      const [a, b] = [work('A'), work('B')];
      const words = (p: GuionProjectFile) => new Set(JSON.stringify(p).match(/[AB]\d+tok/g) ?? []);
      const kept = words(merge(file(o), a, b).project);
      expect([...words(a), ...words(b)].filter((w) => !kept.has(w)), `semilla ${s}`).toEqual([]);
    }
  });
});

describe('decidir después de seguir escribiendo', () => {
  const setup = () => {
    let o = createCharacter(make(), 'ANA')[0];
    const id = o.cards.placed[0].id;
    o = editCharacter(editData(o, id, { notes: 'n' }), 'ANA', { notes: 'c' });
    const w = (v: string) => file(editCharacter(editData(copy(o), id, { notes: `nota ${v}` }), 'ANA', { notes: `persona ${v}` }));
    const d = copy(createDocFromProject(merge(file(o), w('uno'), w('dos')).project));
    return editCharacter(editData(d, id, { notes: 'nota uno\nSeguido después' }), 'ANA', { notes: 'persona uno\nSeguido también' });
  };
  it.each(['b', 'both'] as const)('elegir «%s» conserva lo escrito', (choice) => {
    let d = setup();
    expect(d.pending).toHaveLength(2);
    expect(current(d, d.pending[0]).a.text).toContain('Seguido');
    for (const p of d.pending) d = decide(d, p.id, choice);
    for (const s of ['Seguido después', 'Seguido también', 'nota dos', 'persona dos']) expect(says(file(d), s)).toBe(true);
  });
});

describe('cada propuesta va a su línea', () => {
  const back = (d: ProjectDocument, r: ProjectDocument) => importReturn(d, makeReturn(r))!;
  const send = (d: ProjectDocument) => openPack(makePack(d, { from: 'c', to: 'r', mode: 'edit', message: '', include: none }), 'Marta');
  const talk = 'INT. CASA - DIA\n\nANA\n¿Quieres café?\n\nLUIS\nSí.\n\nANA\n¿Y me quieres a mí?\n\nLUIS\nSí.\n\nSe besan.\n';
  it('con dos diálogos iguales, en el que es', () => {
    const d = make(talk);
    let r = send(d);
    r = addBelow(r, r.content.lastIndexOf('LUIS'), '(mintiendo)');
    const got = back(d, r).doc;
    const [[rid, review]] = Object.entries(readReviews(got));
    expect(accept(got, rid, Object.keys(review.changes)[0])!.content).toBe(r.content);
  });
  it('si esa línea ya no está, no se pone en la otra', () => {
    const d = make(talk);
    let r = send(d);
    r = changeLine(r, r.content.lastIndexOf('Sí.'), 'No.');
    const mine = applyScriptEdit(d, d.content.replace(/LUIS\nSí\.\n\nSe besan/, 'LUIS\nQuizá.\n\nSe besan'));
    const got = back(mine, r).doc;
    const [[rid, review]] = Object.entries(readReviews(got));
    const done = accept(got, rid, Object.keys(review.changes)[0]);
    expect((done ?? got).content).toContain('¿Quieres café?\n\nLUIS\nSí.');
  });
  it('al azar: aceptarlo todo da el guion de quien revisó', () => {
    for (let s = 1; s <= 500; s++) {
      const rnd = random(s);
      let text = '';
      for (let i = 0, n = 2 + Math.floor(rnd() * 3); i < n; i++) text += `INT. SITIO ${i} - DIA\n\n${rnd() < 0.5 ? 'ANA\nHola.\n\n' : ''}acción ${i}.\n\nANA\nHola.\n\n`;
      const d = make(text);
      let r = send(d);
      for (let i = 0; i < 1 + Math.floor(rnd() * 4); i++) {
        const lines = [...r.content.matchAll(/^.+$/gm)].filter((m) => !m[0].startsWith('INT')).map((m) => m.index!);
        const at = lines[Math.floor(rnd() * lines.length)];
        const z = rnd();
        r = z < 0.4 ? changeLine(r, at, `nuevo ${i}.`) : z < 0.6 ? changeLine(r, at, '') : addBelow(r, at, `puesto ${i}.`);
      }
      let got = back(d, r).doc;
      for (const [rid, review] of Object.entries(readReviews(got))) for (const c of Object.keys(review.changes)) got = accept(got, rid, c) ?? got;
      const flat = (x: string) => x.replace(/\s+/g, ' ').trim();
      expect(flat(got.content), `semilla ${s}`).toBe(flat(r.content));
    }
  });
});

describe('guardar, recuperar y recibir', () => {
  it('un proyecto con ideas o personajes, aún sin guion, también se recupera', () => {
    const save = (id: string, d: ProjectDocument) => saveRecoverySession({ id, title: 't', savedAt: 1, baseFile: '', project: file(d) });
    save('idea', addIdea(make(''), 'x1', 'Una idea larga'));
    save('persona', createCharacter(make(''), 'ANA')[0]);
    save('nada', make(''));
    expect(loadRecoverySessions().map((e) => e.id).sort()).toEqual(['idea', 'persona']);
  });
  it('guardar con Ctrl+S junta lo que otro programa cambió en ese archivo', () => {
    const o = make();
    const raw = JSON.stringify(file(o), null, 2);
    const mine = file(applyScriptEdit(copy(o), o.content.replace('entra', 'sale')));
    const theirs = JSON.stringify(file(applyScriptEdit(copy(o), o.content.replace('Beben', 'Bailan'))), null, 2);
    expect(joinOpened(raw, raw, mine, 'x.guion')).toBeNull();
    expect(joinOpened(raw, JSON.stringify(file(o)), mine, 'x.guion')).toBeNull();
    const r = joinOpened(raw, theirs, mine, 'x.guion');
    expect(r && r !== 'other' && r.project.content).toContain('Ana sale.');
    expect(r && r !== 'other' && r.project.content).toContain('Bailan.');
    expect(joinOpened(raw, JSON.stringify(file(make('INT. X - DIA\n\nNada que ver.\n'))), mine, 'x.guion')).toBe('other');
    expect(joinOpened(raw, '{roto', mine, 'x.guion')).toBe('other');
  });
  it('lo recibido por wifi se guarda hasta abrirlo', () => {
    const id = keepReceived({ raw: 'paquete', from: 'Marta', title: 'La casa' })!;
    expect(loadReceived()).toMatchObject([{ id, raw: 'paquete', from: 'Marta', title: 'La casa' }]);
    expect(keepReceived({ raw: 'paquete', from: 'Marta', title: 'La casa' })).toBe(id);
    dropReceived(id);
    expect(loadReceived()).toEqual([]);
  });
});
