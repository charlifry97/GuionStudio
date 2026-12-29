// «Limpiar versiones»: agrupa las versiones muy parecidas de un mismo documento para que
// la persona marque cuáles conserva. Aquí no se borra ni se propone borrar nada.
import type { FolderEntry } from './folderBridge';
import { contentSimilarity, scan } from './duplicates';

/** Parecido mínimo con la versión más nueva para enseñarlas juntas */
export const VERSION_SIMILARITY = 0.9;

export interface VersionGroup {
  folder: string;
  /** Nombre del documento, sin el número de versión */
  name: string;
  /** La más nueva primero; `similarity` es el parecido con ella (0–1) */
  files: { path: string; mtime: number; similarity: number }[];
}

/** «Guion_v2.fdx», «Guion (v2).fdx» y «Guion (Móvil de Ana).fdx» son el mismo documento */
function documentOf(path: string): { folder: string; name: string } {
  const slash = path.lastIndexOf('/');
  const file = path.slice(slash + 1);
  const dot = file.lastIndexOf('.');
  const [stem, ext] = dot > 0 ? [file.slice(0, dot), file.slice(dot)] : [file, ''];
  const name = stem.replace(/(?:[ _-]+v\d+| \([^()]+\))+$/i, '') || stem;
  return { folder: slash < 0 ? '' : path.slice(0, slash), name: `${name}${ext}` };
}

export async function findVersionGroups(
  project: string,
  entries: FolderEntry[],
  onProgress?: (done: number, total: number) => void
): Promise<VersionGroup[]> {
  const byDocument = new Map<string, { folder: string; name: string; paths: string[] }>();
  for (const { path, dir } of entries) {
    if (dir || path.toLowerCase().endsWith('.guion') || path.split('/').some((part) => part.startsWith('.'))) continue;
    const doc = documentOf(path);
    const key = `${doc.folder}/${doc.name}`.toLowerCase();
    if (!byDocument.has(key)) byDocument.set(key, { ...doc, paths: [] });
    byDocument.get(key)!.paths.push(path);
  }
  // Solo se leen los documentos que tienen más de una versión
  const several = [...byDocument.values()].filter((d) => d.paths.length > 1);
  const total = several.reduce((n, d) => n + d.paths.length, 0);
  let done = 0;
  const groups: VersionGroup[] = [];
  for (const { folder, name, paths } of several) {
    const read = [];
    for (const path of paths) {
      onProgress?.(done++, total);
      const file = await scan(project, path);
      if (file?.words) read.push({ ...file, words: file.words });
    }
    read.sort((a, b) => b.mtime - a.mtime || b.version - a.version || b.path.localeCompare(a.path));
    const found: { words: string[]; group: VersionGroup }[] = [];
    for (const { path, mtime, words } of read) {
      let placed = false;
      for (const { words: newest, group } of found) {
        const similarity = contentSimilarity(newest, words, VERSION_SIMILARITY);
        if (similarity < VERSION_SIMILARITY) continue;
        group.files.push({ path, mtime, similarity });
        placed = true;
        break;
      }
      if (!placed) found.push({ words, group: { folder, name, files: [{ path, mtime, similarity: 1 }] } });
    }
    groups.push(...found.map((f) => f.group).filter((g) => g.files.length > 1));
  }
  onProgress?.(total, total);
  return groups;
}
