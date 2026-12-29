import { describe, expect, it } from 'vitest';
import { journeyPdf, modelPdf } from '../src/lib/writers';

const raw = (b: Uint8Array) => Buffer.from(b).toString('latin1');
const pages = (b: Uint8Array) => raw(b).match(/\/Type \/Page /g)!.length;
const AXES: [string, string, string] = ['Eje del saber', 'Eje del deseo', 'Eje del poder'];
const box = (label: string, names: string[]) => ({ label, names });

describe('PDF de personajes', () => {
  it('el modelo: título, papeles y todos sus nombres', () => {
    const pdf = modelPdf('La casa', 'Ana', 'En la película', [
      box('Destinador', ['la herencia']), box('Objeto', ['la casa']), box('Destinatario', ['su hija']),
      box('Ayudante', ['LUIS']), box('Sujeto', ['ANA']), box('Oponente', ['el banco', 'su miedo']),
    ], AXES);
    for (const s of ['Ana', 'DESTINADOR', 'su miedo', 'la herencia', 'OPONENTE', ...AXES]) expect(raw(pdf)).toContain(`(${s})`);
    expect(pages(pdf)).toBe(1);
  });
  it('el modelo explica debajo de cada papel qué es', () => {
    const boxes = ['a', 'b', 'c', 'd', 'e', 'f'].map((l) => ({ ...box(l, ['ANA']), help: `Papel ${l}` }));
    const pdf = modelPdf('La casa', 'Ana', '', boxes, AXES);
    for (const l of ['a', 'f']) expect(raw(pdf)).toContain(`(Papel ${l})`);
    expect(pages(pdf)).toBe(1);
  });
  it('un papel con muchísimos nombres pasa de página sin perder ninguno', () => {
    const names = Array.from({ length: 120 }, (_, i) => `Persona ${i}`);
    const pdf = modelPdf('La casa', 'Ana', '', ['a', 'b', 'c', 'd', 'e'].map((l) => box(l, [])).concat(box('f', names)), AXES);
    for (const n of names) expect(raw(pdf)).toContain(`(${n})`);
    expect(pages(pdf)).toBeGreaterThan(1);
  });
  it('el recorrido parte las escenas en tramos y repite los nombres', () => {
    const cells = Array.from({ length: 40 }, (_, i) => ({ number: i + 1, text: i === 30 ? 'Op' : 'Ay', turn: i === 30 }));
    const pdf = journeyPdf('La casa', 'Ana', 'Escena', [{ name: 'LUIS', cells }], [['Ay', 'Ayudante'], ['Op', 'Oponente']]);
    expect(raw(pdf).match(/\(LUIS\)/g)!.length).toBeGreaterThan(1);
    expect(raw(pdf)).toContain('(40)');
    expect(raw(pdf)).toContain('(Op)');
  });
});
