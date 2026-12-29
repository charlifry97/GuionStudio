// Agenda de números de escritor: con quién se ha tratado, cuáles se han comprobado y a quién no se quiere recibir.
export interface Writer {
  number: string;
  name: string;
  /** Se ha comparado el número con esa persona, o se conectó por wifi con su código */
  confirmed: boolean;
  blocked: boolean;
  at: number;
}
type Who = { number: string; name: string };
const KEY = 'guionstudio.writers.v1';

export function loadWriters(): Writer[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw)
      ? raw.filter((w) => /^\d{20}$/.test(w?.number)).map((w) => ({ number: w.number, name: String(w.name ?? ''), confirmed: w.confirmed === true, blocked: w.blocked === true, at: Number(w.at) || 0 }))
      : [];
  } catch {
    return [];
  }
}
function put(w: Writer): Writer[] {
  const rest = loadWriters().filter((x) => x.number !== w.number);
  const list = [w, ...rest];
  // A quien se bloqueó no se le olvida por falta de sitio
  const kept = list.filter((x, i) => i < 200 || x.blocked);
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Sin sitio: se volverá a preguntar
  }
  return kept;
}
export const knownWriter = (number: string): Writer | null => loadWriters().find((w) => w.number === number) ?? null;
export function rememberWriter(who: Who & { confirmed?: boolean }): Writer[] {
  const old = knownWriter(who.number);
  return put({ number: who.number, name: who.name || old?.name || '', confirmed: who.confirmed ?? old?.confirmed ?? false, blocked: old?.blocked ?? false, at: Date.now() });
}
export const blockWriter = (who: Who, blocked = true): Writer[] => put({ number: who.number, name: who.name, confirmed: false, blocked, at: Date.now() });
export function forgetWriter(number: string): Writer[] {
  const list = loadWriters().filter((w) => w.number !== number);
  localStorage.setItem(KEY, JSON.stringify(list));
  return list;
}
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
/** Alguien ya conocido se llama igual, pero su número es otro */
export const impostor = (who: Who): Writer | null =>
  loadWriters().find((w) => !w.blocked && w.number !== who.number && norm(w.name) !== '' && norm(w.name) === norm(who.name)) ?? null;
