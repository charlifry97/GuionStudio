// Foto fija de lo que exporta la 3.3.19: la 4.0 tiene que exportar exactamente lo mismo.
import { readFileSync } from 'node:fs';
import JSZip from 'jszip';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { buildSectionBytes } from '../src/lib/exporters';
import { parseImportedFile } from '../src/lib/storage';
import type { ExportFormat } from '../src/types/guion';

const raw = readFileSync('tests/fixtures/proyecto-3.3.guion', 'utf8');
const FORMATS: ExportFormat[] = ['txt', 'fountain', 'fdx', 'html', 'rtf', 'docx', 'pdf'];

async function stable(fmt: ExportFormat, out: Uint8Array | string): Promise<string> {
  if (typeof out === 'string') return out;
  if (fmt !== 'docx') return Buffer.from(out).toString('base64');
  const zip = await JSZip.loadAsync(out);
  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir).sort();
  const parts = await Promise.all(names.map(async (n) => `== ${n}\n${await zip.files[n].async('string')}`));
  return parts.join('\n');
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-29T12:00:00Z');
});
afterEach(() => vi.useRealTimers());

for (const section of ['Guion', 'Sinopsis'] as const) {
  it.each(FORMATS)(`exporta ${section} en %s igual que la 3.3`, async (fmt) => {
    const { project, isProject } = parseImportedFile(raw, 'proyecto-3.3.guion');
    expect(isProject).toBe(true);
    const out = await stable(fmt, await buildSectionBytes(project, section, fmt));
    expect(out.length).toBeGreaterThan(30);
    await expect(out).toMatchFileSnapshot(`fixtures/salida-3.3/${section.toLowerCase()}.${fmt}.txt`);
  });
}
