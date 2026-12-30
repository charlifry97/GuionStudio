// Colaboración fácil: dos botones, y al enviar un solo botón principal con lo demás plegado.
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement, type FunctionComponent } from 'react';
import { expect, it } from 'vitest';
import { ReviewActions } from '../src/components/ReviewActions';
import { PackDialog } from '../src/components/ReviewDialogs';
import { createDocFromProject } from '../src/lib/documents';

const show = <P extends object>(what: FunctionComponent<P>, props: P) => renderToStaticMarkup(createElement(what, props));
const labels = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/gs)].map((m) => m[1].replace(/<[^>]+>/g, '').trim()).filter(Boolean);

it('en Colaboración solo hay Enviar y Recibir; en Inicio, Recibir', () => {
  expect(labels(show(ReviewActions, { hasDoc: true, onAction: () => undefined }))).toEqual(['Enviar guion', 'Recibir']);
  expect(labels(show(ReviewActions, { hasDoc: false, onAction: () => undefined }))).toEqual(['Recibir']);
});

it('al enviar, lo opcional y las otras vías están plegados', () => {
  const doc = createDocFromProject({ version: 2, application: 'GuionStudio', title: 'La casa', metadata: {}, content: 'INT. BAR - DÍA', story_sections: {}, highlights: { categories: {}, ranges: [] } } as never);
  const html = show(PackDialog, { doc, onWifi: () => undefined, onClose: () => undefined });
  const shown = html.replace(/<details[\s\S]*?<\/details>/g, '');
  expect(labels(shown).slice(-2)).toEqual(['Cancelar', 'Crear enlace']);
  expect(shown).not.toMatch(/Contraseña|Mensaje|Guardar paquete/);
  expect(html).toMatch(/Contraseña/);
  // Intro en un campo pulsa el primer botón de enviar: tiene que ser el principal
  expect(html.match(/<button type="submit"[^>]*>/)![0]).toContain('value="link"');
});
