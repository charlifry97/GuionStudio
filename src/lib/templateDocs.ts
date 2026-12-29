// Documentos de trabajo que una plantilla deja en la Carpeta madre: escaleta, personajes,
// locaciones, desglose y los modelos actanciales. Todo sale del propio proyecto.
import { modelList, ROLES } from './actants';
import { charactersOf } from './characters';
import { UI_DICT } from './i18n';
import { safeFileStem } from './parser';
import { scenesOf } from './sceneCards';
import { modelPdf, storyDocx } from './writers';
import type { ProjectDocument } from '../types/guion';

export interface WorkDocument {
  folder: string;
  title: string;
  sections: [heading: string, text: string][];
}

const HEADING_RE = /^\s*(INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|INT|EXT)[.\s]+(.*?)(?:\s+-\s+([^-]+))?\s*$/i;

export function workDocuments(doc: ProjectDocument): WorkDocument[] {
  const people = charactersOf(doc);
  const scenes = scenesOf(doc.content).map((s, i) => {
    const id = doc.cards.placed.find((c) => c.offset === s.offset)?.id ?? '';
    const [, where = '', place = s.text, time = ''] = HEADING_RE.exec(s.text) ?? [];
    return {
      number: i + 1, heading: s.text, where, place: place.trim(), time: time.trim(),
      card: doc.cards.data[id] ?? {},
      who: people.filter((p) => p.speaks.includes(id) || p.present.includes(id)).map((p) => p.name),
    };
  });
  const lines = (...rows: (string | false | undefined)[]) => rows.filter(Boolean).join('\n');
  const places = [...new Set(scenes.map((s) => s.place))];
  return [
    { folder: 'Escaleta', title: 'Escaleta', sections: scenes.map((s) => [`${s.number}. ${s.heading}`, lines(s.card.summary, s.card.notes)]) },
    {
      folder: 'Personajes',
      title: 'Personajes',
      sections: people.map((p) => [
        p.name,
        lines(p.data.wants && `Quiere: ${p.data.wants}`, p.data.needs && `Necesita: ${p.data.needs}`, p.data.notes, `Escenas: ${scenes.filter((s) => s.who.includes(p.name)).map((s) => s.number).join(', ')}`),
      ]),
    },
    {
      folder: 'Locaciones',
      title: 'Locaciones',
      sections: places.map((place) => {
        const here = scenes.filter((s) => s.place === place);
        const all = (key: 'where' | 'time') => [...new Set(here.map((s) => s[key]).filter(Boolean))].join(', ');
        return [place, lines(`Escenas: ${here.map((s) => s.number).join(', ')}`, `Interior o exterior: ${all('where')}`, `Momento: ${all('time')}`, `Personajes: ${[...new Set(here.flatMap((s) => s.who))].join(', ')}`)];
      }),
    },
    {
      folder: 'Producción/Desglose',
      title: 'Desglose',
      sections: scenes.map((s) => [
        `${s.number}. ${s.heading}`,
        lines(`Lugar: ${s.place}`, `Interior o exterior: ${s.where}`, `Momento: ${s.time}`, s.who.length > 0 && `Personajes: ${s.who.join(', ')}`, s.card.summary && `Acción: ${s.card.summary}`),
      ]),
    },
  ];
}

export async function workFiles(doc: ProjectDocument): Promise<{ folder: string; name: string; bytes: Uint8Array }[]> {
  const stem = safeFileStem(doc.projectTitle) || 'Proyecto';
  const p = UI_DICT.es.people;
  const names = new Map(charactersOf(doc).map((c) => [c.id, c.name]));
  const docs = await Promise.all(
    workDocuments(doc).map(async (d) => ({
      folder: d.folder,
      name: `${d.title}_${stem}.docx`,
      bytes: await storyDocx(d.title, d.sections, doc.projectTitle, doc.metadata.guionista),
    }))
  );
  const models = modelList(doc).map((m) => ({
    folder: 'Personajes',
    name: `Modelo actancial_${safeFileStem(m.name)}.pdf`,
    bytes: modelPdf(
      doc.projectTitle,
      `${p.model}: ${m.name}`,
      p.film,
      ROLES.map((r) => ({ label: p.roles[r], help: p.help[r], names: m.roles[r].map((ref) => (ref.startsWith('c:') ? names.get(ref.slice(2)) ?? ref.slice(2) : ref.slice(2))) })),
      p.axes
    ),
  }));
  return [...docs, ...models];
}
