// Comentarios del guion. No guardan una posición, sino la escena y la línea a la que se refieren:
// se buscan cada vez, y así siguen a su línea al escribir, mover, deshacer o sincronizar.
import { partsOf } from './merge';
import { putExtra } from './characters';
import { newId } from './sceneCards';
import type { ProjectDocument } from '../types/guion';

export interface Reply {
  by: string;
  at: number;
  text: string;
}
export interface CommentPlace {
  /** Escena, acto o secuencia; vacío si es sobre todo el guion */
  scene: string;
  quote?: string;
  /** Dónde empezaba la línea, contando desde el inicio de su escena */
  rel?: number;
}
export interface ScriptComment extends CommentPlace, Reply {
  done?: boolean;
  replies?: Record<string, Reply>;
}
export interface Spot {
  start: number;
  end: number;
  /** La línea sigue igual que cuando se comentó */
  exact: boolean;
}

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const isReply = (v: unknown): v is Record<string, unknown> & Reply =>
  isRecord(v) && typeof v.by === 'string' && typeof v.at === 'number' && typeof v.text === 'string';

/** Lee los comentarios de un proyecto; los dañados se saltan */
export function commentsFrom(raw: unknown): Record<string, ScriptComment> {
  if (!isRecord(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).flatMap(([id, c]) => {
      if (!isReply(c) || typeof c.scene !== 'string') return [];
      const replies = isRecord(c.replies)
        ? Object.fromEntries(Object.entries(c.replies).flatMap(([r, v]) => (isReply(v) ? [[r, { by: v.by, at: v.at, text: v.text }]] : [])))
        : undefined;
      const comment: ScriptComment = {
        scene: c.scene,
        by: c.by,
        at: c.at,
        text: c.text,
        ...(typeof c.quote === 'string' ? { quote: c.quote } : {}),
        ...(typeof c.rel === 'number' ? { rel: c.rel } : {}),
        ...(c.done === true ? { done: true } : {}),
        ...(replies ? { replies } : {}),
      };
      return [[id, comment]];
    })
  );
}
export const readComments = (doc: ProjectDocument): Record<string, ScriptComment> => commentsFrom(doc.extra.comments);
export const putComments = (doc: ProjectDocument, all: Record<string, ScriptComment>): ProjectDocument => putExtra(doc, 'comments', all as Record<string, unknown>);

/** El sitio de la línea que hay en `offset`; `null`: un comentario general */
export function commentAt(doc: ProjectDocument, offset: number | null): CommentPlace {
  if (offset === null) return { scene: '' };
  const start = doc.content.lastIndexOf('\n', offset - 1) + 1;
  const end = doc.content.indexOf('\n', offset);
  const quote = doc.content.slice(start, end < 0 ? undefined : end).trim();
  const part = [...partsOf(doc.content, doc.cards.placed)].reverse().find((p) => p.start <= start);
  return { scene: part?.key ?? '', quote, rel: start - (part?.start ?? 0) };
}

const words = (s: string) => s.toLocaleLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
/** Cuántas palabras comparten dos líneas, de 0 a 1 */
export function likeness(a: string, b: string): number {
  const [x, y] = [words(a), words(b)];
  if (!x.length || !y.length) return 0;
  const left = [...y];
  let shared = 0;
  for (const w of x) {
    const i = left.indexOf(w);
    if (i >= 0) shared++, left.splice(i, 1);
  }
  return (2 * shared) / (x.length + y.length);
}

/** Prepara la búsqueda y devuelve dónde está ahora cada comentario; `null` si ya no tiene sitio */
export function findSpot(doc: ProjectDocument): (c: CommentPlace) => Spot | null {
  const parts = partsOf(doc.content, doc.cards.placed);
  const cut = (raw: string, base: number) => {
    let at = base;
    return raw.split('\n').map((text) => {
      const line = { start: at, text };
      at += text.length + 1;
      return line;
    });
  };
  const spot = (l: { start: number; text: string }, exact: boolean): Spot => ({ start: l.start, end: l.start + l.text.length, exact });
  return (c) => {
    if (!c.quote) return null;
    const part = parts.find((p) => p.key === c.scene);
    if (part) {
      const lines = cut(part.raw, part.start);
      const target = part.start + (c.rel ?? 0);
      const near = (a: { start: number }, b: { start: number }) => Math.abs(a.start - target) - Math.abs(b.start - target);
      const same = lines.filter((l) => l.text.trim() === c.quote).sort(near)[0];
      if (same) return spot(same, true);
      const like = lines
        .map((l) => ({ ...l, score: likeness(l.text, c.quote!) }))
        .filter((l) => l.score >= 0.5)
        .sort((a, b) => b.score - a.score || near(a, b))[0];
      return spot(like ?? lines[0], false);
    }
    // Su escena no está con ese identificador: vale la línea si solo hay una igual en todo el guion
    const same = cut(doc.content, 0).filter((l) => l.text.trim() === c.quote);
    return same.length === 1 ? spot(same[0], true) : null;
  };
}

export function addComment(doc: ProjectDocument, place: CommentPlace, by: string, text: string): ProjectDocument {
  if (!text.trim()) return doc;
  return putComments(doc, { ...readComments(doc), [newId()]: { ...place, by, at: Date.now(), text: text.trim() } });
}
const change = (doc: ProjectDocument, id: string, patch: (c: ScriptComment) => ScriptComment): ProjectDocument => {
  const all = readComments(doc);
  return all[id] ? putComments(doc, { ...all, [id]: patch(all[id]) }) : doc;
};
export const answer = (doc: ProjectDocument, id: string, by: string, text: string): ProjectDocument =>
  text.trim() ? change(doc, id, (c) => ({ ...c, replies: { ...c.replies, [newId()]: { by, at: Date.now(), text: text.trim() } } })) : doc;
export const setDone = (doc: ProjectDocument, id: string, done: boolean): ProjectDocument =>
  change(doc, id, ({ done: _old, ...c }) => (done ? { ...c, done } : c));
export function removeComment(doc: ProjectDocument, id: string): ProjectDocument {
  const { [id]: gone, ...rest } = readComments(doc);
  return gone ? putComments(doc, rest) : doc;
}
