// La hoja crece con el texto que se ve, sin medirla: si se mide a destiempo, el texto se sale del papel.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe.each(['ScriptEditor', 'StoryWorkspace'])('hoja de %s', (name) => {
  const code = readFileSync(`src/components/${name}.tsx`, 'utf8');
  it('no se le pone una altura medida', () => expect(code).not.toMatch(/style\.height\s*=/));
  it('el texto visible la estira y el campo solo la cubre', () => {
    const backdrop = code.match(/ref=\{backdropRef\}[\s\S]*?className="([^"]+)"/)![1];
    const field = code.slice(code.indexOf('<textarea')).match(/className="([^"]+)"/)![1];
    expect(backdrop).toMatch(/\brelative\b/);
    expect(backdrop).not.toMatch(/\babsolute\b/);
    expect(field).toMatch(/\babsolute inset-0\b.*\bh-full\b/);
  });
});
