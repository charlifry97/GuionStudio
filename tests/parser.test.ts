import { expect, it } from 'vitest';
import { classify, extractOutline, renumberEdits } from '../src/lib/parser';

const type = (line: string) => classify(`Antes.\n\n${line}\n\nDespués.`)[2].cls;

it.each(['ACTO I', 'Acto 1: La carta', 'ACT TWO', 'ACTE I', 'ACTO1', '# ACTO II', 'ACTO'])('«%s» es un acto', (l) => expect(type(l)).toBe('ACT'));
it.each(['SECUENCIA 1', 'SEQ. 2', 'Sequence 3', 'SEQUÊNCIA 1', '## SEQ1'])('«%s» es una secuencia', (l) => expect(type(l)).toBe('SEQ'));
it.each(['Actúa como si nada.', 'Acto seguido, Ana se levanta.', 'Actores al fondo.', 'La sequía.', 'Sequía en el campo.', 'Secuencias de imágenes.'])(
  '«%s» no es un encabezado',
  (l) => expect(['ACT', 'SEQ']).not.toContain(type(l))
);
it('un personaje llamado ACTOR habla', () => {
  expect(classify('INT. SET - DÍA\n\nACTOR\nHola.').map((r) => r.cls)).toContain('CHARACTER');
  expect(extractOutline('ACTRIZ\nHola.\n', classify('ACTRIZ\nHola.\n'))).toEqual([]);
});
it('numerar no estropea los encabezados en otros idiomas ni los números romanos', () => {
  const text = 'ACTE I\n\nSEQUÊNCIA 4\n\nACTO 5: Fin\n\nACTO: Otro';
  expect(renumberEdits(text, extractOutline(text, classify(text))).map((e) => e.text)).toEqual(['SEQUÊNCIA 1', 'ACTO 2: Fin', 'ACTO 3: Otro']);
});
