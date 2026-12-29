// El modelo actancial: qué función cumple cada uno en la película y qué cambia en cada escena.
// De una escena solo se guarda lo que se aparta de la película; lo demás la sigue.
import { charactersOf, ensureCharacter, putExtra, strings } from './characters';
import { newId } from './sceneCards';
import type { ProjectDocument, Role, SceneRoles } from '../types/guion';

export const ROLES: Role[] = ['sender', 'object', 'receiver', 'helper', 'subject', 'opponent'];
export type Roles = Record<Role, string[]>;

/** Quien ocupa un papel se guarda como `c:ficha` (personaje) o `t:texto` (idea) */
export type Who = { character: string } | { text: string };
export const refOf = (who: Who): string => ('character' in who ? `c:${who.character}` : `t:${who.text.replace(/\s+/g, ' ').trim()}`);

export interface Model {
  name: string;
  roles: Roles;
  /** Cuándo se creó: así se ordenan */
  at: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const rolesFrom = (v: unknown): Roles => Object.fromEntries(ROLES.map((r) => [r, strings(isRecord(v) ? v[r] : undefined)])) as Roles;

export function readModels(doc: ProjectDocument): Record<string, Model> {
  const raw = doc.extra.models;
  if (!isRecord(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw)
      .filter((e): e is [string, Record<string, unknown>] => isRecord(e[1]) && typeof e[1].name === 'string')
      .map(([id, m]) => [id, { ...m, name: m.name as string, roles: rolesFrom(m.roles), at: typeof m.at === 'number' ? m.at : 0 }])
  );
}
export const modelList = (doc: ProjectDocument): (Model & { id: string })[] =>
  Object.entries(readModels(doc))
    .map(([id, m]) => ({ ...m, id }))
    .sort((a, b) => a.at - b.at);

const putModel = (doc: ProjectDocument, id: string, change: (m: Model) => Model): ProjectDocument => {
  const models = readModels(doc);
  return models[id] ? putExtra(doc, 'models', { ...models, [id]: change(models[id]) }) : doc;
};

export function createModel(doc: ProjectDocument, name: string, subject?: string): [ProjectDocument, string] {
  const id = newId();
  const base = subject ? ensureCharacter(doc, subject) : doc;
  const roles = rolesFrom({ subject: subject ? [refOf({ character: subject })] : [] });
  const at = Math.max(Date.now(), ...modelList(doc).map((m) => m.at + 1));
  return [putExtra(base, 'models', { ...readModels(base), [id]: { name, roles, at } }), id];
}
export const renameModel = (doc: ProjectDocument, id: string, name: string): ProjectDocument => putModel(doc, id, (m) => ({ ...m, name }));

const sceneRoles = (doc: ProjectDocument, scene: string, model: string): SceneRoles => {
  const own = doc.cards.data[scene]?.roles;
  return isRecord(own) && isRecord(own[model]) ? (own[model] as SceneRoles) : {};
};

function putScene(doc: ProjectDocument, scene: string, model: string, own: SceneRoles): ProjectDocument {
  const { roles, ...data } = doc.cards.data[scene] ?? {};
  const { [model]: _old, ...others } = isRecord(roles) ? (roles as Record<string, SceneRoles>) : {};
  const next = Object.keys(own).length ? { ...others, [model]: own } : others;
  return {
    ...doc,
    cards: { ...doc.cards, data: { ...doc.cards.data, [scene]: Object.keys(next).length ? { ...data, roles: next } : data } },
    modified: true,
  };
}

export function removeModel(doc: ProjectDocument, id: string): ProjectDocument {
  const { [id]: _gone, ...rest } = readModels(doc);
  let next = putExtra(doc, 'models', rest);
  for (const scene of Object.keys(doc.cards.data)) if (Object.keys(sceneRoles(doc, scene, id)).length) next = putScene(next, scene, id, {});
  return next;
}

/** Los papeles en la película o, con `scene`, en esa escena */
export function rolesOf(doc: ProjectDocument, model: string, scene?: string): Roles {
  const film = readModels(doc)[model]?.roles ?? rolesFrom({});
  if (!scene) return film;
  const own = sceneRoles(doc, scene, model);
  return Object.fromEntries(ROLES.map((r) => [r, own[r] ? strings(own[r]) : own.blank ? [] : film[r]])) as Roles;
}

const equal = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/** Papeles que en esa escena no son los de la película */
export function changesOf(doc: ProjectDocument, model: string, scene: string): Role[] {
  const [film, here] = [rolesOf(doc, model), rolesOf(doc, model, scene)];
  return ROLES.filter((r) => !equal(film[r], here[r]));
}

function setRole(doc: ProjectDocument, model: string, role: Role, refs: string[], scene?: string): ProjectDocument {
  if (!scene) return putModel(doc, model, (m) => ({ ...m, roles: { ...m.roles, [role]: refs } }));
  const { [role]: _old, ...own } = sceneRoles(doc, scene, model);
  const plain = own.blank ? [] : rolesOf(doc, model)[role];
  return putScene(doc, scene, model, equal(refs, plain) ? own : { ...own, [role]: refs });
}

export function addToRole(doc: ProjectDocument, model: string, role: Role, who: Who, scene?: string): ProjectDocument {
  const ref = refOf(who);
  const now = rolesOf(doc, model, scene)[role];
  if (ref.length <= 2 || now.includes(ref)) return doc;
  return setRole('character' in who ? ensureCharacter(doc, who.character) : doc, model, role, [...now, ref], scene);
}
export const removeFromRole = (doc: ProjectDocument, model: string, role: Role, ref: string, scene?: string): ProjectDocument =>
  setRole(doc, model, role, rolesOf(doc, model, scene)[role].filter((x) => x !== ref), scene);

/** Vuelve a seguir a la película en ese papel, o en todos */
export function resetRole(doc: ProjectDocument, model: string, scene: string, role?: Role): ProjectDocument {
  if (!role) return putScene(doc, scene, model, {});
  const { [role]: _old, blank, ...own } = sceneRoles(doc, scene, model);
  if (!blank) return putScene(doc, scene, model, own);
  // Estaba desde cero: los demás papeles se quedan como se ven
  const here = rolesOf(doc, model, scene);
  const film = rolesOf(doc, model);
  return putScene(doc, scene, model, Object.fromEntries(ROLES.filter((r) => r !== role && !equal(here[r], film[r])).map((r) => [r, here[r]])));
}
/** En esta escena mandan otros: se empieza sin heredar nada */
export const startBlank = (doc: ProjectDocument, model: string, scene: string): ProjectDocument => putScene(doc, scene, model, { blank: true });
export const isBlank = (doc: ProjectDocument, model: string, scene: string): boolean => Boolean(sceneRoles(doc, scene, model).blank);

// ── El recorrido ──

export interface Step {
  scene: string;
  number: number;
  roles: Role[];
  /** Habla, está apuntado o tiene un papel propio en esa escena */
  present: boolean;
  /** Aquí cumple otra función que en la anterior donde estaba */
  turn: boolean;
}
export interface Journey {
  ref: string;
  cells: Step[];
}

export function journeyOf(doc: ProjectDocument, model: string): Journey[] {
  const scenes = doc.cards.placed.map((c) => c.id);
  const film = rolesOf(doc, model);
  const byScene = scenes.map((s) => rolesOf(doc, model, s));
  const own = scenes.map((s) => new Set(ROLES.flatMap((r) => strings(sceneRoles(doc, s, model)[r]))));
  const refs = new Set(ROLES.flatMap((r) => [...film[r], ...byScene.flatMap((x) => x[r])]));
  const people = new Map(charactersOf(doc).map((c) => [c.id, new Set([...c.speaks, ...c.present])]));
  // Una ficha que ya no existe no tiene recorrido
  return [...refs]
    .filter((ref) => !ref.startsWith('c:') || people.has(ref.slice(2)))
    .map((ref) => {
      const where = ref.startsWith('c:') ? people.get(ref.slice(2)) : undefined;
      let last: string | null = null;
      const cells = scenes.map((scene, i) => {
        const roles = ROLES.filter((r) => byScene[i][r].includes(ref));
        const present = where ? where.has(scene) || own[i].has(ref) : roles.length > 0;
        const key = roles.join();
        const turn = present && last !== null && last !== key;
        if (present) last = key;
        return { scene, number: i + 1, roles, present, turn };
      });
      return { ref, cells };
    });
}

/** Escenas donde algún personaje cambia de función, en cualquiera de los modelos */
export function turnsOf(doc: ProjectDocument): Set<string> {
  const out = new Set<string>();
  const touched = Object.values(doc.cards.data).some((d) => isRecord(d.roles) && Object.keys(d.roles).length > 0);
  if (!touched) return out;
  for (const id of Object.keys(readModels(doc)))
    for (const { ref, cells } of journeyOf(doc, id)) if (ref.startsWith('c:')) for (const c of cells) if (c.turn) out.add(c.scene);
  return out;
}
