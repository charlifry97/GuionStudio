// Qué se dice de quien escribe en lo que se exporta: su número y, si quiere, su contacto; o nada, para concursos.
import type { GuionProjectFile } from '../types/guion';
import { contactLine, myself, penName } from './profile';
import { showNumber } from './writerId';

export interface Credit {
  anonymous?: boolean;
  contact?: boolean;
}
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

export function credited(project: GuionProjectFile, { anonymous, contact }: Credit): GuionProjectFile {
  // Solo la obra: ni nombres, ni comentarios, ni identificadores, ni de qué equipos viene
  if (anonymous)
    return {
      version: 2,
      application: 'GuionStudio',
      title: project.title,
      metadata: { ...project.metadata, guionista: '', productora: '' },
      content: project.content,
      story_sections: project.story_sections,
      highlights: project.highlights,
    };
  const mine = myself();
  if (!mine || project.reviewing || !norm(project.metadata.guionista).includes(norm(penName(mine.data)))) return project;
  const line = contactLine(mine.data);
  return { ...project, metadata: { ...project.metadata, numero: showNumber(mine.me.number), ...(contact && line ? { contacto: line } : {}) } };
}
/** Nombres propios que siguen escritos en el texto al exportar sin autor */
export function namesLeft(project: GuionProjectFile): string[] {
  const mine = myself();
  const text = norm([project.title, project.content, ...Object.values(project.story_sections)].join('\n'));
  const names = [project.metadata.guionista, mine?.data.name, mine?.data.artistic].map((n) => n?.trim() ?? '').filter((n) => n.length > 2);
  return [...new Set(names)].filter((n) => text.includes(norm(n)));
}
