import { createTrial, readTrials, removeTrial, setTrialOrder } from '../src/lib/board';
import { hasUserWork } from '../src/lib/sceneCards';
import { decide } from '../src/lib/decisions';
import { describe, expect, it } from 'vitest';
import { createDocFromProject } from '../src/lib/documents';
import { mergeProjects, type MergeResult } from '../src/lib/merge';
import { applyScriptEdit, reorderScene } from '../src/lib/scriptEdits';
import { parseImportedFile, serializeProject } from '../src/lib/storage';
import type { GuionProjectFile, ProjectDocument } from '../src/types/guion';
import { random, sceneHeadings, script } from './helpers';

const A = 'INT. BAR - NOCHE\n\nAna espera.';
const B = 'EXT. PUERTO - DÍA\n\nLuis trabaja.';
const C = 'INT. TREN - DÍA\n\nPasa un túnel.';
const D = 'EXT. PLAYA - DÍA\n\nNadie se baña.';
const sides = { a: { from: 'PC', at: 1 }, b: { from: 'Móvil', at: 2 } };

const project = (content: string): GuionProjectFile => {
  const { project: p } = parseImportedFile(content, 'x.txt');
  return serializeProject(createDocFromProject({ ...p, title: 'La casa' }));
};
const open = (p: GuionProjectFile) => createDocFromProject(p);
const change = (p: GuionProjectFile, f: (d: ProjectDocument) => ProjectDocument) => serializeProject(f(open(p)));
const text = (p: GuionProjectFile, content: string) => change(p, (d) => applyScriptEdit(d, content));
const swap = (p: GuionProjectFile, from: string, to: string) => text(p, p.content.replace(from, to));
const merge = (base: GuionProjectFile | null, a: GuionProjectFile, b: GuionProjectFile): MergeResult => mergeProjects(base, a, b, sides);
const note = (p: GuionProjectFile, scene: number, data: Record<string, unknown>) =>
  change(p, (d) => {
    const { id } = d.cards.placed[scene];
    return { ...d, cards: { ...d.cards, data: { ...d.cards.data, [id]: { ...d.cards.data[id], ...data } } } };
  });
const noteOf = (p: GuionProjectFile, scene: number) => p.cards!.data[p.cards!.placed[scene].id];
const base = () => project(`${script([A, B, C])}\n`);

describe('las escenas se juntan solas', () => {
  it('cambios en escenas distintas', () => {
    const o = base();
    const r = merge(o, swap(o, 'espera', 'duerme'), swap(o, 'túnel', 'puente'));
    expect(r.project.content).toBe(o.content.replace('espera', 'duerme').replace('túnel', 'puente'));
    expect(r.decisions).toEqual([]);
    expect([r.fromA, r.fromB]).toEqual([1, 1]);
  });

  it('escenas nuevas en los dos, en su sitio', () => {
    const o = base();
    const r = merge(o, text(o, `${script([A, D, B, C])}\n`), text(o, `${script([A, B, C, 'INT. CUEVA - DÍA\n\nEco.'])}\n`));
    expect(sceneHeadings(r.project.content)).toEqual(['INT. BAR - NOCHE', 'EXT. PLAYA - DÍA', 'EXT. PUERTO - DÍA', 'INT. TREN - DÍA', 'INT. CUEVA - DÍA']);
    expect(r.decisions).toEqual([]);
  });

  it('escenas nuevas en el mismo sitio: las dos, sin mezclarse', () => {
    const o = base();
    const r = merge(o, text(o, `${script([A, D, 'INT. X - DÍA\n\nEquis.', B, C])}\n`), text(o, `${script([A, 'INT. Y - DÍA\n\nI griega.', 'INT. Z - DÍA\n\nZeta.', B, C])}\n`));
    expect(sceneHeadings(r.project.content).slice(1, 5)).toEqual(['EXT. PLAYA - DÍA', 'INT. X - DÍA', 'INT. Y - DÍA', 'INT. Z - DÍA']);
  });

  it('mover en uno y escribir en el otro', () => {
    const o = base();
    const r = merge(o, change(o, (d) => reorderScene(d, 0, 2)), swap(o, 'espera', 'duerme'));
    expect(sceneHeadings(r.project.content)).toEqual(['EXT. PUERTO - DÍA', 'INT. TREN - DÍA', 'INT. BAR - NOCHE']);
    expect(r.project.content).toContain('Ana duerme.');
    expect(r.decisions).toEqual([]);
  });

  it('mover escenas distintas en cada equipo', () => {
    const o = project(`${script([A, B, C, D])}\n`);
    const r = merge(o, change(o, (d) => reorderScene(d, 0, 1)), change(o, (d) => reorderScene(d, 3, -1)));
    expect(sceneHeadings(r.project.content).map((h) => h.split(' ')[1])).toEqual(['PUERTO', 'BAR', 'PLAYA', 'TREN']);
    expect(r.decisions).toEqual([]);
  });

  it('borrar en uno lo que el otro no ha tocado', () => {
    const o = base();
    const r = merge(o, text(o, `${script([A, C])}\n`), swap(o, 'espera', 'duerme'));
    expect(sceneHeadings(r.project.content)).toEqual(['INT. BAR - NOCHE', 'INT. TREN - DÍA']);
    expect(r.project.cards!.unplaced.map((u) => u.heading)).toEqual(['EXT. PUERTO - DÍA']);
    expect(r.decisions).toEqual([]);
  });

  it('solo cambian los espacios: no se pregunta', () => {
    const o = base();
    const r = merge(o, swap(o, 'Ana espera.', 'Ana  espera. '), swap(o, 'Ana espera.', '\nAna duerme.'));
    expect(r.decisions).toEqual([]);
    expect(r.project.content).toContain('Ana duerme.');
  });

  it('si solo ha cambiado uno, queda exactamente como está en él', () => {
    const o = base();
    const b = note(swap(o, 'espera', 'duerme  '), 1, { notes: 'x' });
    expect(merge(o, o, b).project).toEqual(b);
    expect(merge(o, b, o).project).toEqual(b);
    expect(merge(o, b, b).project).toEqual(b);
  });

  it('actos y texto antes de la primera escena', () => {
    const o = project(`PORTADA\n\nACTO 1\n\n${script([A, B])}\n\nACTO 2\n\n${C}\n`);
    const r = merge(o, swap(o, 'PORTADA', 'PORTADA NUEVA'), swap(o, `${B}\n\nACTO 2\n\n`, `ACTO 2\n\n${B}\n\n`));
    expect(r.project.content).toBe(o.content.replace('PORTADA', 'PORTADA NUEVA').replace(`${B}\n\nACTO 2\n\n`, `ACTO 2\n\n${B}\n\n`));
    expect(r.decisions).toEqual([]);
  });
});

describe('lo que se pregunta', () => {
  it('lo que está por decidir no cuenta como aportado por nadie', () => {
    const o = base();
    const r = merge(o, swap(o, 'espera', 'corre'), swap(o, 'espera', 'duerme'));
    expect([r.decisions.length, r.fromA, r.fromB]).toEqual([1, 0, 0]);
  });
  it('la misma escena cambiada en los dos', () => {
    const o = base();
    const r = merge(o, swap(o, 'espera', 'entra despacio'), swap(o, 'espera', 'entra corriendo'));
    expect(r.decisions).toHaveLength(1);
    expect(r.decisions[0]).toMatchObject({
      kind: 'scene',
      key: o.cards!.placed[0].id,
      label: 'INT. BAR - NOCHE',
      a: { from: 'PC', at: 1, text: 'INT. BAR - NOCHE\n\nAna entra despacio.' },
      b: { from: 'Móvil', at: 2, text: 'INT. BAR - NOCHE\n\nAna entra corriendo.' },
    });
    expect(r.project.content).toContain('despacio');
    expect(r.project.pending).toEqual(r.decisions);
  });

  it('borrada en uno y cambiada en el otro: mientras tanto, no se borra', () => {
    const o = base();
    const gone = text(o, `${script([A, C])}\n`);
    const edited = swap(o, 'trabaja', 'descansa');
    for (const [x, y, who] of [[gone, edited, 'Móvil'], [edited, gone, 'PC']] as const) {
      const r = merge(o, x, y);
      expect(r.project.content).toContain('Luis descansa.');
      expect(sceneHeadings(r.project.content)).toHaveLength(3);
      expect(r.project.cards!.unplaced).toEqual([]);
      expect(r.decisions).toMatchObject([{ kind: 'scene', a: { from: who }, b: { gone: true, text: '' } }]);
    }
  });

  it('colocada en sitios distintos: se pregunta el orden', () => {
    const o = project(`${script([A, B, C, D])}\n`);
    const r = merge(o, change(o, (d) => reorderScene(d, 0, 1)), change(o, (d) => reorderScene(d, 0, 3)));
    expect(sceneHeadings(r.project.content)[0]).toBe('EXT. PUERTO - DÍA');
    expect(r.decisions).toMatchObject([{ kind: 'order' }]);
    expect(r.decisions[0].b.order!.map((k) => k.label.split(' ')[1])).toEqual(['PUERTO', 'TREN', 'PLAYA', 'BAR']);
  });

  it('la primera vez, sin nada con lo que comparar', () => {
    const o = base();
    const a = swap(o, 'espera', 'duerme');
    const b = text(o, `${script([A, B, C, D])}\n`);
    const r = merge(null, a, b);
    expect(sceneHeadings(r.project.content)).toHaveLength(4);
    expect(r.decisions).toHaveLength(1);
    expect(r.decisions[0].b.text).toContain('Ana espera.');
  });

  it('una nota cambiada en los dos', () => {
    const o = note(base(), 0, { notes: 'uno', color: 'rojo' });
    const r = merge(o, note(o, 0, { notes: 'dos' }), note(o, 0, { notes: 'tres', color: 'azul' }));
    expect(noteOf(r.project, 0)).toEqual({ notes: 'dos', color: 'azul' });
    expect(r.decisions).toMatchObject([{ kind: 'field', label: 'INT. BAR - NOCHE', a: { value: 'dos' }, b: { value: 'tres' } }]);
    expect(JSON.parse(r.decisions[0].key)).toEqual(['cards', o.cards!.placed[0].id, 'notes']);
  });

  it('datos del proyecto y campos que este programa no conoce', () => {
    const o = { ...base(), futuro: { x: 1 } } as GuionProjectFile;
    const a = { ...o, metadata: { ...o.metadata, guionista: 'Ana' }, futuro: { x: 2 } };
    const b = { ...o, metadata: { ...o.metadata, productora: 'P' }, otro: 1 };
    const r = merge(o, a, b);
    expect(r.project).toMatchObject({ metadata: { guionista: 'Ana', productora: 'P' }, futuro: { x: 2 }, otro: 1 });
    expect(r.decisions).toEqual([]);
    expect(merge(o, a, { ...b, metadata: { ...b.metadata, guionista: 'Eva' } }).decisions).toHaveLength(1);
  });
});

describe('historia, resaltados y fichas', () => {
  const story = (p: GuionProjectFile, Argumento: string) => ({ ...p, story_sections: { ...p.story_sections, Argumento } });

  it('párrafos distintos de la historia se juntan', () => {
    const o = story(base(), 'Uno.\n\nDos.\n\nTres.');
    const r = merge(o, story(o, 'Uno, más.\n\nDos.\n\nTres.'), story(o, 'Uno.\n\nDos.\n\nTres.\n\nCuatro.'));
    expect(r.project.story_sections.Argumento).toBe('Uno, más.\n\nDos.\n\nTres.\n\nCuatro.');
    expect(r.decisions).toEqual([]);
  });

  it('el mismo párrafo se pregunta, y cada opción trae lo demás ya junto', () => {
    const o = story(base(), 'Uno.\n\nDos.\n\nTres.');
    const r = merge(o, story(o, 'Uno A.\n\nDos.\n\nTres.'), story(o, 'Uno B.\n\nDos.\n\nTres B.'));
    expect(r.decisions).toMatchObject([{ kind: 'story', key: 'Argumento', a: { text: 'Uno A.\n\nDos.\n\nTres B.' }, b: { text: 'Uno B.\n\nDos.\n\nTres B.' } }]);
    expect(r.project.story_sections.Argumento).toBe('Uno A.\n\nDos.\n\nTres B.');
  });

  it('los resaltados siguen a su texto', () => {
    const o = base();
    const mark = (p: GuionProjectFile, word: string) => {
      const start = p.content.indexOf(word);
      return { ...p, highlights: { ...p.highlights, ranges: [...p.highlights.ranges, { category: 'Acción', start, end: start + word.length }] } };
    };
    const r = merge(o, mark(swap(o, 'Ana espera.', 'Hace frío. Ana espera.'), 'frío'), mark(mark(o, 'espera'), 'túnel'));
    expect(r.project.highlights.ranges.map((x) => r.project.content.slice(x.start, x.end))).toEqual(['frío', 'espera', 'túnel']);
  });

  it('un lado guardado por la 3.3 conserva las fichas del otro', () => {
    const o = note(base(), 1, { notes: 'mía' });
    const { cards: _c, project_id: _i, ...old } = swap(o, 'espera', 'duerme');
    for (const r of [merge(o, old as GuionProjectFile, o), merge(o, o, old as GuionProjectFile), merge(null, o, old as GuionProjectFile)]) {
      expect(noteOf(r.project, 1)).toEqual({ notes: 'mía' });
      expect(r.project.project_id).toBe(o.project_id);
      expect(r.project.cards!.placed.map((c) => c.id)).toEqual(o.cards!.placed.map((c) => c.id));
    }
  });

  it('el mismo proyecto antiguo abierto por separado en cada equipo no se duplica', () => {
    const content = `${script([A, B, C])}\n`;
    const a = note(project(content), 0, { notes: 'del PC' });
    const b = note(swap(project(content), 'túnel', 'puente'), 1, { notes: 'del móvil' });
    const r = merge(null, a, b);
    expect(sceneHeadings(r.project.content)).toHaveLength(3);
    expect([noteOf(r.project, 0), noteOf(r.project, 1)]).toEqual([{ notes: 'del PC' }, { notes: 'del móvil' }]);
    expect(r.decisions).toHaveLength(1);
  });

  it('una escena retirada en uno no queda a la vez dentro y fuera', () => {
    const o = base();
    const r = merge(o, note(o, 1, { notes: 'n' }), text(o, `${script([A, C])}\n`));
    expect(r.project.cards!.unplaced).toHaveLength(1);
    expect(r.project.cards!.data[r.project.cards!.unplaced[0].id]).toEqual({ notes: 'n' });
  });
});

describe('repetir y decidir después', () => {
  it('repetir la mezcla no duplica ni vuelve a preguntar', () => {
    const o = base();
    const a = swap(o, 'espera', 'uno');
    const m = merge(o, a, swap(o, 'espera', 'dos')).project;
    expect(merge(o, a, m).project).toEqual(m);
    expect(merge(o, m, a).project).toEqual(m);
    expect(merge(m, m, m).project).toEqual(m);
  });

  it('una decisión resuelta en un equipo desaparece en el otro', () => {
    const o = base();
    const m = merge(o, swap(o, 'espera', 'uno'), swap(o, 'espera', 'dos')).project;
    const solved = { ...swap(m, 'uno', 'dos') };
    delete solved.pending;
    const r = merge(m, swap(m, 'túnel', 'puente'), solved);
    expect(r.project.pending ?? []).toEqual([]);
    expect(r.project.content).toContain('Ana dos.');
    expect(r.project.content).toContain('puente');
  });

  it('con cambios al azar ninguna línea desaparece sin preguntar', () => {
    for (let seed = 1; seed <= 150; seed++) {
      const rnd = random(seed);
      const pick = (n: number) => Math.floor(rnd() * n);
      const blocks = Array.from({ length: 3 + pick(6) }, (_, i) => `INT. SITIO ${pick(4)} - DÍA\n\nLínea ${seed}-${i}.`);
      if (pick(2)) blocks.splice(pick(blocks.length), 0, `ACTO ${1 + pick(2)}`);
      const o = project(`${script(blocks)}\n`);
      const written = new Set<string>();
      const edit = (who: string) => {
        let d = open(o);
        for (let k = 0; k < 1 + pick(4); k++) {
          const line = `${who} ${seed}-${k}.`;
          const kind = pick(3);
          if (kind === 0) {
            const at = pick(d.cards.placed.length);
            const end = d.content.indexOf('\n\n', d.cards.placed[at].offset) + 2;
            d = applyScriptEdit(d, `${d.content.slice(0, end)}${line}\n\n${d.content.slice(end)}`);
            written.add(line);
          } else if (kind === 1) {
            const at = d.cards.placed[pick(d.cards.placed.length)].offset;
            d = applyScriptEdit(d, `${d.content.slice(0, at)}INT. NUEVO - DÍA\n\n${line}\n\n${d.content.slice(at)}`);
            written.add(line);
          } else d = reorderScene(d, pick(blocks.length), pick(5) - 2);
        }
        return serializeProject(d);
      };
      const [a, b] = [edit('PC'), edit('Móvil')];
      const r = merge(o, a, b);
      const all = JSON.stringify([r.project.content, r.decisions]);
      for (const l of [...written, ...o.content.split('\n').filter((x) => x.startsWith('Línea'))]) expect(all, `${seed}: ${l}`).toContain(l);
      for (const l of written) expect(r.project.content.split(l).length, `${seed}: ${l}`).toBeLessThanOrEqual(2);
      // Los dos equipos terminan con lo mismo, y volver a mezclar no cambia nada
      expect(merge(o, a, r.project).project, String(seed)).toEqual(r.project);
      expect(merge(r.project, r.project, r.project).project).toEqual(r.project);
      expect(r.project.cards!.placed).toHaveLength(sceneHeadings(r.project.content).length);
    }
  });
});

describe('preguntas que ya estaban', () => {
  const asked = () => {
    const o = base();
    return merge(o, swap(o, 'espera', 'uno'), swap(o, 'espera', 'dos')).project;
  };
  const answer = (p: GuionProjectFile, c: 'a' | 'b' | 'both') => serializeProject(decide(open(p), p.pending![0].id, c));
  it('respuestas contrarias en cada equipo: se vuelve a preguntar', () => {
    const m = asked();
    for (const [x, y] of [['a', 'b'], ['b', 'a'], ['both', 'b']] as const) {
      const r = merge(m, answer(m, x), answer(m, y)).project;
      expect(r.pending).toHaveLength(1);
      expect(JSON.stringify(r)).toMatch(/Ana uno/);
      expect(JSON.stringify(r)).toMatch(/Ana dos/);
    }
    expect(merge(m, answer(m, 'b'), answer(m, 'b')).project.pending ?? []).toEqual([]);
    expect(merge(m, answer(m, 'b'), m).project.pending ?? []).toEqual([]);
  });
  it('guardar con la 3.3 no responde a la pregunta', () => {
    const m = asked();
    const { pending: _q, cards: _c, project_id: _p, last_merge: _l, ...bare } = m;
    const old = { ...bare, content: bare.content.replace('túnel', 'puente') } as GuionProjectFile;
    for (const [x, y] of [[m, old], [old, m]]) {
      const r = merge(m, x, y).project;
      expect(r.pending).toHaveLength(1);
      expect(r.content).toContain('puente');
    }
  });
});

describe('las pruebas de orden', () => {
  const trialOf = (p: GuionProjectFile, id: string, name: string, order?: string[]) =>
    change(p, (d) => {
      const made = readTrials(d.cards)[id] ? d : createTrial(d, id, name);
      return order ? setTrialOrder(made, id, order) : made;
    });
  const names = (p: GuionProjectFile) => Object.values(readTrials(open(p).cards)).map((t) => t.name).sort();
  it('cada equipo crea la suya: se quedan las dos, sin preguntar', () => {
    const o = base();
    const r = merge(o, trialOf(o, 'x', 'Final antes'), trialOf(o, 'y', 'Sin tren'));
    expect(names(r.project)).toEqual(['Final antes', 'Sin tren']);
    expect(r.project.pending ?? []).toEqual([]);
  });
  it('la misma cambiada en los dos: se quedan las dos versiones; borrada en uno e igual en el otro, se va', () => {
    const o = trialOf(base(), 'x', 'Prueba');
    const [a, b, c] = open(o).cards.placed.map((p) => p.id);
    const r = merge(o, trialOf(o, 'x', '', [b, a, c]), trialOf(o, 'x', '', [c, a, b]));
    expect(Object.values(readTrials(open(r.project).cards)).map((t) => t.order[0]).sort()).toEqual([b, c].sort());
    expect(r.project.pending ?? []).toEqual([]);
    expect(names(merge(o, change(o, (d) => removeTrial(d, 'x')), o).project)).toEqual([]);
    expect(names(merge(o, change(o, (d) => removeTrial(d, 'x')), trialOf(o, 'x', '', [c, a, b])).project)).toEqual(['Prueba']);
  });
  it('un proyecto con pruebas tiene trabajo de la persona', () => {
    expect(hasUserWork(open(trialOf(base(), 'x', 'Prueba')).cards)).toBe(true);
  });
});
