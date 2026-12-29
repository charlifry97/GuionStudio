// Lee las decisiones pendientes de un archivo; las dañadas se descartan.
import type { Decision } from '../types/guion';

const isRecord = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v);
const ranges = (v: unknown, size: number) =>
  v === undefined ||
  (Array.isArray(v) &&
    v.every((r) => isRecord(r) && typeof r.category === 'string' && Number(r.start) >= 0 && Number(r.end) <= size));
const order = (v: unknown) =>
  Array.isArray(v) && v.every((k) => isRecord(k) && typeof k.key === 'string' && typeof k.label === 'string');
const version = (v: unknown) =>
  isRecord(v) && typeof v.text === 'string' && typeof v.from === 'string' && typeof v.at === 'number' && ranges(v.ranges, v.text.length);

function fits(d: Record<string, unknown>): boolean {
  if (typeof d.id !== 'string' || typeof d.key !== 'string' || typeof d.label !== 'string' || !version(d.a) || !version(d.b)) return false;
  if (d.kind === 'scene' || d.kind === 'story') return true;
  if (d.kind === 'order') return [d.a, d.b].every((v) => order((v as Record<string, unknown>).order));
  if (d.kind !== 'field') return false;
  try {
    const path: unknown = JSON.parse(d.key);
    return Array.isArray(path) && path.length > 0 && path.every((p) => typeof p === 'string');
  } catch {
    return false;
  }
}

export const readPending = (raw: unknown): Decision[] =>
  Array.isArray(raw) ? (raw.filter((d) => isRecord(d) && fits(d)) as unknown as Decision[]) : [];
