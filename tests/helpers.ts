import { classify, extractOutline } from '../src/lib/parser';

/** Generador con semilla (mulberry32): las pruebas al azar se pueden repetir */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Une bloques con una línea en blanco entre ellos */
export const script = (scenes: string[]): string => scenes.join('\n\n');

export const sceneHeadings = (text: string): string[] =>
  extractOutline(text, classify(text))
    .filter((o) => o.type === 'SCENE')
    .map((o) => o.text);

/** Posición de cada escena en el guion */
export const sceneOffsets = (text: string): number[] =>
  extractOutline(text, classify(text))
    .filter((o) => o.type === 'SCENE')
    .map((o) => o.offset);
