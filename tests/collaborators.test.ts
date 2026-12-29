import { expect, it } from 'vitest';
import { contactLink, forgetCollaborator, loadCollaborators, rememberCollaborator } from '../src/lib/collaborators';

it('recuerda a cada persona una vez, la última primero, y se puede olvidar', () => {
  rememberCollaborator({ name: 'Marta', role: 'tutora' });
  rememberCollaborator({ name: 'Luis' });
  rememberCollaborator({ name: ' marta ', role: 'tutora', contact: 'm@x.es' });
  expect(loadCollaborators().map((p) => p.name)).toEqual(['marta', 'Luis']);
  expect(loadCollaborators()[0].contact).toBe('m@x.es');
  expect(forgetCollaborator('MARTA').map((p) => p.name)).toEqual(['Luis']);
  localStorage.setItem('guionstudio.people.v1', '{');
  expect(loadCollaborators()).toEqual([]);
});
it('correo o WhatsApp según el contacto', () => {
  expect(contactLink('m@x.es', 'a b', 'c&d')).toEqual({ kind: 'mail', url: 'mailto:m@x.es?subject=a%20b&body=c%26d' });
  expect(contactLink('+34 600 11 22 33', '', 'hola')?.url).toBe('https://wa.me/34600112233?text=hola');
  for (const c of ['', 'Marta', '600112233', 'm@x.es?bcc=y@z.es']) expect(contactLink(c, '', '')).toBeNull();
});
