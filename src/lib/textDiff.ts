// Diferencias entre dos textos, por líneas o por palabras.

/** Parejas de elementos iguales, en orden (posición en `a` → posición en `b`) */
export function matches(a: string[], b: string[]): Map<number, number> {
  const out = new Map<number, number>();
  let from = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) out.set(from, from++);
  let tail = 0;
  while (tail < Math.min(a.length, b.length) - from && a[a.length - 1 - tail] === b[b.length - 1 - tail]) {
    tail++;
    out.set(a.length - tail, b.length - tail);
  }
  const n = a.length - tail - from;
  const m = b.length - tail - from;
  if (n * m > 4_000_000) return out;
  const w = m + 1;
  const best = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      best[i * w + j] = a[from + i] === b[from + j] ? best[(i + 1) * w + j + 1] + 1 : Math.max(best[(i + 1) * w + j], best[i * w + j + 1]);
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (a[from + i] === b[from + j]) out.set(from + i++, from + j++);
    else if (best[(i + 1) * w + j] >= best[i * w + j + 1]) i++;
    else j++;
  }
  return out;
}

export interface Segment {
  text: string;
  changed: boolean;
}

/** Los dos textos, con lo que cambia marcado palabra a palabra */
export function diffWords(a: string, b: string): [Segment[], Segment[]] {
  const [x, y] = [a, b].map((s) => s.match(/\s+|[^\s]+/g) ?? []);
  const pairs = matches(x, y);
  const keptB = new Set(pairs.values());
  const join = (words: string[], kept: (i: number) => boolean) => {
    const out: Segment[] = [];
    words.forEach((text, i) => {
      // Los espacios no se marcan por sí solos
      const changed = text.trim() === '' ? Boolean(out[out.length - 1]?.changed && i + 1 < words.length && !kept(i + 1)) : !kept(i);
      const last = out[out.length - 1];
      if (last && last.changed === changed) last.text += text;
      else out.push({ text, changed });
    });
    return out;
  };
  return [join(x, (i) => pairs.has(i)), join(y, (i) => keptB.has(i))];
}
