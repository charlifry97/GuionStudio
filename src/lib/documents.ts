// Documentos abiertos: del archivo de proyecto a lo que maneja el programa.
import { DEFAULT_HIGHLIGHT_CATEGORIES } from './constants';
import { readPending } from './pending';
import { newId, readCards } from './sceneCards';
import type { ScriptTemplate } from './scriptTemplates';
import { createEmptyStoryHistory, createEmptyStorySections } from './storage';
import { TEMPLATE_WORK } from './templateWork';
import type { GuionProjectFile, ProjectDocument, Role, SceneCards } from '../types/guion';

export function makeId(prefix = 'doc'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createDocFromProject(
  project: GuionProjectFile,
  opts: {
    fileName?: string | null;
    filePath?: string | null;
    importedFrom?: string | null;
    modified?: boolean;
    autosaveId?: string;
    /** Contenido del .guion: si es anterior a la 4.0, se guardará una copia antes de tocarlo */
    raw?: string | null;
  } = {}
): ProjectDocument {
  const categories =
    Object.keys(project.highlights.categories).length > 0
      ? { ...project.highlights.categories }
      : { ...DEFAULT_HIGHLIGHT_CATEGORIES };
  const activeHighlight = Object.keys(categories)[0];
  const {
    version: _v, application: _a, title: _t, metadata: _m, content: _c, story_sections: _s, highlights: _h,
    recovery: _r, project_id: projectId, cards, pending, ...extra
  } = project;
  return {
    id: makeId('doc'),
    fileName: opts.fileName ?? null,
    filePath: opts.filePath ?? null,
    importedFrom: opts.importedFrom ?? null,
    projectTitle: project.title ?? '',
    metadata: { ...project.metadata },
    content: project.content ?? '',
    storySections: { ...createEmptyStorySections(), ...project.story_sections },
    highlights: {
      categories,
      ranges: project.highlights.ranges.map((r) => ({ ...r })),
    },
    activeHighlight,
    highlightFilter: null,
    viewMode: 'script',
    modified: opts.modified ?? false,
    autosaveId: opts.autosaveId ?? makeId('rec'),
    undoStack: [],
    redoStack: [],
    storyUndo: createEmptyStoryHistory(),
    storyRedo: createEmptyStoryHistory(),
    activeStorySection: 'Argumento',
    projectId: projectId || newId(),
    unidentified: !projectId && opts.raw != null && Boolean(project.title),
    cards: readCards(cards, project.content ?? ''),
    pending: readPending(pending),
    extra,
    original: projectId ? null : (opts.raw ?? null),
  };
}

/** Una plantilla se abre como un proyecto completo: guion, historia, fichas, personajes y modelos */
export function createDocFromTemplate(template: ScriptTemplate): ProjectDocument {
  const work = TEMPLATE_WORK[template.id];
  const doc = createDocFromProject(
    {
      version: 2,
      application: 'GuionStudio',
      title: template.defaultTitle,
      metadata: {
        guionista: '',
        version: '1.0',
        fecha: new Date().toISOString().slice(0, 10),
        productora: '',
        'tipo de metraje': 'Largometraje',
      },
      content: template.content,
      story_sections: { ...createEmptyStorySections(), ...template.storySections, ...work?.story },
      highlights: {
        categories: { ...DEFAULT_HIGHLIGHT_CATEGORIES },
        ranges: [],
      },
    },
    { modified: false }
  );
  if (!work) return doc;
  const known = new Set(work.people.map(([name]) => name));
  const refs = (own: Partial<Record<Role, string[]>>) =>
    Object.fromEntries(Object.entries(own).map(([role, who]) => [role, who.map((w) => (known.has(w) ? `c:${w}` : `t:${w}`))]));
  const models = work.models.map((m, i) => ({ id: newId(), value: { name: m.name, roles: refs(m.roles), at: i + 1 } }));
  const data: SceneCards['data'] = {};
  work.scenes.forEach(([summary, notes, cast = [], ...changes], i) => {
    const card = doc.cards.placed[i];
    if (!card) return;
    const own = changes.flatMap((c, m) => (Object.keys(c).length ? [[models[m].id, refs(c)]] : []));
    data[card.id] = { summary, notes, status: 'done', ...(cast.length ? { cast } : {}), ...(own.length ? { roles: Object.fromEntries(own) } : {}) };
  });
  return {
    ...doc,
    cards: { ...doc.cards, data },
    extra: {
      characters: Object.fromEntries(work.people.map(([name, wants, needs, notes]) => [name, { name, wants, needs, notes }])),
      models: Object.fromEntries(models.map((m) => [m.id, m.value])),
    },
  };
}
