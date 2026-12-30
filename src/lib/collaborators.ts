// Personas a las que se ha enviado algo. Solo se guardan en este equipo.
import { loadIdentity } from './lanBase';

export interface Collaborator {
  name: string;
  role?: string;
  contact?: string;
  /** Su número de escritor */
  number?: string;
}
const KEY = 'guionstudio.people.v1';
const same = (a: string, b: string) => a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase();

export function loadCollaborators(): Collaborator[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((p): p is Collaborator => typeof p?.name === 'string' && p.name.trim() !== '') : [];
  } catch {
    return [];
  }
}
const save = (list: Collaborator[]): Collaborator[] => {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Sin sitio: el envío sigue igual
  }
  return list;
};
/** La última persona a la que se envía queda la primera */
export const rememberCollaborator = (p: Collaborator): Collaborator[] =>
  p.name.trim()
    ? save([{ name: p.name.trim(), role: p.role?.trim() ?? '', contact: p.contact?.trim() ?? '', ...(p.number ? { number: p.number } : {}) }, ...loadCollaborators().filter((x) => !same(x.name, p.name))].slice(0, 50))
    : loadCollaborators();
export const forgetCollaborator = (name: string): Collaborator[] => save(loadCollaborators().filter((x) => !same(x.name, name)));

/** Dirección para escribirle: correo o WhatsApp; `null` si el contacto no es ni lo uno ni lo otro */
export function contactLink(contact: string, subject: string, body: string): { kind: 'mail' | 'whatsapp'; url: string } | null {
  const c = contact.trim();
  if (/^[^\s@?&]+@[^\s@?&]+\.[^\s@?&]+$/.test(c)) return { kind: 'mail', url: `mailto:${c}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` };
  const digits = c.replace(/[\s().-]/g, '');
  // Sin prefijo de país WhatsApp no sabe a quién llamar
  return /^\+\d{8,15}$/.test(digits) ? { kind: 'whatsapp', url: `https://wa.me/${digits.slice(1)}?text=${encodeURIComponent(body)}` } : null;
}

/** Lo mismo sin saber a quién: se elige en el correo o en WhatsApp */
export const anyoneLinks = (subject: string, body: string): { kind: 'mail' | 'whatsapp'; url: string }[] => [
  { kind: 'whatsapp', url: `https://wa.me/?text=${encodeURIComponent(body)}` },
  { kind: 'mail', url: `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}` },
];

const ME = 'guionstudio.me.v1';
/** Con qué nombre se firman los comentarios. No es el autor de la sincronización: cambiarlo no la afecta */
/** `guess`: cómo le llama quien le ha escrito, si aún no ha dicho su nombre */
export function loadMyName(guess = ''): string {
  try {
    return localStorage.getItem(ME)?.trim() || guess || loadIdentity().author;
  } catch {
    return '';
  }
}
export function saveMyName(name: string): void {
  try {
    if (name.trim()) localStorage.setItem(ME, name.trim().slice(0, 80));
  } catch {
    // Sin sitio: se vuelve a preguntar
  }
}
