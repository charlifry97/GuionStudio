// Detector de archivos duplicados de la Carpeta madre.
//
// Lee el contenido de cada archivo y compara:
//  - documentos (guion, sinopsis, Word, PDF, texto…): por su texto. Son duplicados si
//    coinciden en un 99 % o más, palabra a palabra y en orden: reordenar escenas no es
//    un duplicado;
//  - el resto (fotos, vídeos, proyectos .guion…): solo si son idénticos byte a byte.
// De cada grupo de duplicados se queda el más antiguo (fecha de modificación; si no la
// hay, el número de versión más bajo) y se proponen los demás para eliminar.
// Usa las acciones «read» de la Carpeta madre, así que funciona igual en Linux, Mac,
// Android e iOS.
import { folderRequest, fromBase64, type FolderEntry } from './folderBridge';
import { READABLE_EXTS, readDocument } from './importers';
import { sectionForPath } from './exporters';

/** Coincidencia mínima para considerar dos documentos duplicados */
export const DUPLICATE_SIMILARITY = 0.99;
/** Documentos con menos palabras no se comparan (plantillas vacías, notas de una línea) */
const MIN_WORDS = 5;

export type Duplicate = { keep: string; remove: string; similarity: number };

export type Scanned = { path: string; mtime: number; version: number; words?: string[]; hash?: string; size: number };

const words = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFC')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/**
 * Palabras que habría que quitar o añadir para pasar de un texto al otro, respetando el
 * orden (diff de Myers). Para en cuanto pasa de «max» y devuelve null: así, comparar dos
 * textos distintos es rápido aunque sean largos.
 */
function editDistance(a: string[], b: string[], max: number): number | null {
  const n = a.length;
  const m = b.length;
  const off = max + 1;
  const v = new Int32Array(2 * max + 3);
  for (let d = 0; d <= max; d++) {
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[off + k] = x;
      if (x >= n && y >= m) return d;
    }
  }
  return null;
}

/**
 * Parecido de dos textos (0–1) por sus palabras, en orden. Devuelve 0 si no llegan a
 * «min» (por defecto, el 99 % de los duplicados).
 */
export function contentSimilarity(a: string[], b: string[], min = DUPLICATE_SIMILARITY): number {
  const total = a.length + b.length;
  if (!total) return 1;
  const d = editDistance(a, b, Math.floor(total * (1 - min)));
  return d === null ? 0 : 1 - d / total;
}

/** Huella de los bytes (dos FNV-1a de 32 bits): basta para ver si dos archivos son iguales */
function fingerprint(bytes: Uint8Array): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193 ^ bytes.length;
  for (let i = 0; i < bytes.length; i++) {
    h1 = Math.imul(h1 ^ bytes[i], 0x01000193);
    h2 = Math.imul(h2 ^ bytes[i], 0x5bd1e995);
  }
  return `${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`;
}

const versionOf = (path: string) => Number(/[ _-]v(\d+)(?:\.[^.]+)?$|\(v(\d+)\)/i.exec(path)?.slice(1).find(Boolean) ?? 0);

/** Lee un archivo para compararlo: por sus palabras o, si no es un documento, por sus bytes */
export async function scan(project: string, path: string): Promise<Scanned | null> {
  const name = path.split('/').pop() ?? '';
  const ext = name.split('.').pop()?.toLowerCase() ?? '';
  let reply;
  try {
    reply = await folderRequest(project, 'read', { path });
  } catch {
    return null; // demasiado grande, PDF sin texto, sin permiso…: no se compara
  }
  const bytes = fromBase64(reply.data ?? '');
  if (!bytes.length) return null;
  const base = { path, mtime: Number(reply.mtime) || 0, version: versionOf(path), size: bytes.length };
  if (READABLE_EXTS.includes(ext) && ext !== 'guion') {
    try {
      const section = sectionForPath(path);
      const { text } = await readDocument(bytes, name, section === 'Guion' ? 'script' : 'story', reply.text);
      const w = words(text);
      return w.length >= MIN_WORDS ? { ...base, words: w } : null;
    } catch {
      // Si no se puede leer como documento, se compara byte a byte
    }
  }
  return { ...base, hash: fingerprint(bytes) };
}

/**
 * Busca duplicados entre los archivos de la Carpeta madre.
 * onProgress recibe cuántos archivos se han leído y cuántos hay.
 */
export async function findDuplicates(
  project: string,
  entries: FolderEntry[],
  onProgress?: (done: number, total: number) => void
): Promise<Duplicate[]> {
  const files = entries.filter((e) => !e.dir && !e.path.split('/').some((part) => part.startsWith('.')));
  const scanned: Scanned[] = [];
  for (const [i, { path }] of files.entries()) {
    onProgress?.(i, files.length);
    const s = await scan(project, path);
    if (s) scanned.push(s);
  }
  onProgress?.(files.length, files.length);

  // El más antiguo primero: es el que se queda
  scanned.sort(
    (a, b) =>
      (a.mtime || Infinity) - (b.mtime || Infinity) || a.version - b.version || a.path.localeCompare(b.path)
  );
  const kept: Scanned[] = [];
  const found: Duplicate[] = [];
  for (const file of scanned) {
    let match: Duplicate | null = null;
    for (const k of kept) {
      if (file.hash && k.hash) {
        if (file.hash === k.hash && file.size === k.size) match = { keep: k.path, remove: file.path, similarity: 1 };
      } else if (file.words && k.words) {
        const [short, long] = [file.words.length, k.words.length].sort((x, y) => x - y);
        // Con tanta diferencia de longitud no pueden coincidir en un 99 %
        if (short / long < 0.98) continue;
        const sim = contentSimilarity(k.words, file.words);
        if (sim >= DUPLICATE_SIMILARITY) match = { keep: k.path, remove: file.path, similarity: sim };
      }
      if (match) break;
    }
    if (match) found.push(match);
    else kept.push(file);
  }
  return found;
}
