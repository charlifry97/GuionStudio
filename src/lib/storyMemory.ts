import type { MemorySuggestion } from '../types/guion';

export function getMemorySuggestions(
  characters: string[],
  locations: string[],
  prefix: string,
  kindFilter?: 'character' | 'location' | null,
  limit = 10
): MemorySuggestion[] {
  const clean = prefix.trim();
  if (!clean) return [];
  const pl = clean.toLowerCase();
  const results: MemorySuggestion[] = [];

  if (!kindFilter || kindFilter === 'character') {
    for (const name of characters) {
      if (name.toLowerCase() === pl) continue;
      if (name.toLowerCase().startsWith(pl)) {
        results.push({ kind: 'character', name });
      }
    }
  }

  if (!kindFilter || kindFilter === 'location') {
    for (const name of locations) {
      if (name.toLowerCase() === pl) continue;
      if (name.toLowerCase().startsWith(pl)) {
        results.push({ kind: 'location', name });
      }
    }
  }

  results.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'character' ? -1 : 1;
    return a.name.localeCompare(b.name, 'es');
  });

  return results.slice(0, limit);
}
