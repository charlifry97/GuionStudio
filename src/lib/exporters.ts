import { signOwn } from './profile';
import JSZip from 'jszip';
import { foldersBridge, toBase64 } from './folderBridge';
export { foldersBridge };
import { extractOutline, safeFileStem } from './parser';
import { metadataRows, scriptDocx, scriptFdx, scriptHtml, scriptPdf, scriptRtf, storyDocx, storyHtml, storyPdf, storyRtf } from './writers';
import { STORY_KEYS } from './constants';
import type {
  ExportFormat,
  HighlightsPayload,
  GuionProjectFile,
  PartialSectionName,
  ProjectMetadata,
} from '../types/guion';

const metadataHeader = (title: string, metadata?: Partial<ProjectMetadata>) =>
  metadataRows(title, metadata).join('\n');

export function exportTxt(
  text: string,
  title = '',
  metadata?: Partial<ProjectMetadata>
): string {
  const header = metadataHeader(title, metadata);
  return `${header ? `${header}\n\n` : ''}${text}`;
}

export function exportFountain(
  text: string,
  title = '',
  metadata?: Partial<ProjectMetadata>
): string {
  const header = metadataHeader(title, metadata);
  return `${header ? `${header}\n\n` : ''}${text}`;
}

export function triggerDownload(data: Blob | string | Uint8Array, fileName: string, mime?: string) {
  let blob: Blob;
  if (data instanceof Blob) {
    blob = data;
  } else if (data instanceof Uint8Array) {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    blob = new Blob([copy.buffer as ArrayBuffer], { type: mime ?? 'application/octet-stream' });
  } else {
    blob = new Blob([data], { type: mime ?? 'text/plain;charset=utf-8' });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getExportMime(fmt: ExportFormat): string {
  switch (fmt) {
    case 'docx':
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    case 'pdf':
      return 'application/pdf';
    case 'html':
      return 'text/html;charset=utf-8';
    case 'fdx':
      return 'application/xml';
    case 'rtf':
      return 'application/rtf';
    default:
      return 'text/plain;charset=utf-8';
  }
}

export type Workspace = PartialSectionName;

/** Espacio de trabajo al que pertenece un archivo según su carpeta. */
export function sectionForPath(path: string): Workspace | null {
  const parts = path.split('/');
  const found = (['Guion', 'Logline', 'Storyline', 'Sinopsis', 'Argumento'] as const).find(
    (name) => name === parts[0]
  );
  return parts.length > 1 && found ? found : null;
}

export async function buildWorkspaceFile(
  section: Workspace,
  text: string,
  title: string,
  metadata: ProjectMetadata,
  fmt: ExportFormat,
  highlights?: HighlightsPayload,
  /** Papel nuevo: se permite crear el archivo en blanco */
  allowEmpty = false
): Promise<Uint8Array | string> {
  const project: GuionProjectFile = {
    version: 2,
    application: 'GuionStudio',
    title,
    metadata,
    content: section === 'Guion' ? text : '',
    story_sections: { Argumento: '', Sinopsis: '', Storyline: '', Logline: '', ...(section === 'Guion' ? {} : { [section]: text }) },
    highlights: highlights ?? { categories: {}, ranges: [] },
  };
  return buildSectionBytes(project, section, fmt, allowEmpty);
}

export function getProjectSectionsMap(
  project: GuionProjectFile
): Record<PartialSectionName | 'Escaleta', string> {
  const outline = extractOutline(project.content);
  return {
    Sinopsis: project.story_sections.Sinopsis ?? '',
    Argumento: project.story_sections.Argumento ?? '',
    Guion: project.content ?? '',
    Logline: project.story_sections.Logline ?? '',
    Storyline: project.story_sections.Storyline ?? '',
    Escaleta: outline.map((item) => item.text).join('\n'),
  };
}

export async function buildSectionBytes(
  project: GuionProjectFile,
  section: PartialSectionName | 'Escaleta',
  fmt: ExportFormat,
  allowEmpty = false
): Promise<Uint8Array | string> {
  const sections = getProjectSectionsMap(project);
  const content = sections[section];
  if (!allowEmpty && (!content || !content.trim())) {
    throw new Error(`La sección «${section}» está vacía.`);
  }

  const title = project.title || 'Proyecto';
  const docTitle = `${section} — ${title}`;
  const metadata: ProjectMetadata = { ...project.metadata, titulo: title };
  const { titulo: _omit, ...details } = metadata;
  void _omit;
  const isScript = section === 'Guion' || section === 'Escaleta';
  // Los resaltados se guardan como se ven: solo existen en el guion
  const highlights: HighlightsPayload | undefined = section === 'Guion' ? project.highlights : undefined;
  const heading = section === 'Guion' ? title : docTitle;

  if (fmt === 'fountain') return exportFountain(content, docTitle, metadata);
  if (fmt === 'txt') return exportTxt(content, docTitle, metadata);
  if (fmt === 'fdx') return scriptFdx(content, heading, details, highlights, isScript);
  if (isScript) {
    if (fmt === 'docx') return scriptDocx(content, heading, details, highlights);
    if (fmt === 'pdf') return scriptPdf(content, heading, details, highlights);
    if (fmt === 'html') return scriptHtml(content, heading, details, highlights);
    return scriptRtf(content, heading, details, highlights);
  }
  const subtitle = metadataRows(title, details).join(' · ');
  if (fmt === 'docx') return storyDocx(title, [[section, content]], subtitle, details.guionista);
  if (fmt === 'pdf') return storyPdf(section, content, details, title);
  if (fmt === 'html') return storyHtml(section, content, details, title);
  return storyRtf(section, content, details, title);
}

export async function exportStoryWord(project: GuionProjectFile): Promise<string> {
  const sections: Array<[string, string]> = [];
  for (const key of STORY_KEYS) {
    const val = project.story_sections[key];
    if (val && val.trim()) sections.push([key, val]);
  }
  if (sections.length === 0) {
    throw new Error('La historia está vacía: escribe en alguna ficha antes de exportar.');
  }
  const title = project.title || 'Historia';
  const bytes = await storyDocx(
    title,
    sections,
    'Desarrollo de la historia',
    project.metadata.guionista || 'GuionStudio'
  );
  const stem = safeFileStem(title) || 'Historia';
  const fileName = `${stem} - Historia.docx`;
  triggerDownload(bytes, fileName, getExportMime('docx'));
  return fileName;
}

export async function exportSingleSection(
  project: GuionProjectFile,
  section: PartialSectionName | 'Escaleta',
  fmt: ExportFormat
): Promise<string> {
  const payload = await buildSectionBytes(project, section, fmt);
  const stem = safeFileStem(project.title || 'Proyecto') || 'Proyecto';
  const fileName = `${stem} - ${section}.${fmt}`;
  triggerDownload(payload, fileName, getExportMime(fmt));
  return fileName;
}

export async function exportCompletePackageZip(
  project: GuionProjectFile,
  fmt: ExportFormat,
  /** App instalada: guarda el .guion en la Carpeta madre, sin meterlo en el paquete */
  saveProject?: () => Promise<void>
): Promise<string> {
  const titleStem = safeFileStem(project.title || 'Proyecto') || 'Proyecto';
  const sections = getProjectSectionsMap(project);
  const zip = new JSZip();
  const root = zip.folder(titleStem);
  if (!root) throw new Error('No se pudo crear el paquete ZIP.');

  const exported: Array<{ seccion: string; archivo: string }> = [];
  for (const [section, content] of Object.entries(sections) as Array<
    [PartialSectionName | 'Escaleta', string]
  >) {
    if (!content || !content.trim()) continue;
    const sectionStem = safeFileStem(section) || 'Seccion';
    const fileName = `${sectionStem}_${titleStem}.${fmt}`;
    const payload = await buildSectionBytes(project, section, fmt);
    root.folder(sectionStem)?.file(fileName, payload);
    exported.push({ seccion: section, archivo: `${sectionStem}/${fileName}` });
  }

  const folders = foldersBridge();
  // El paquete que se descarga lleva el .guion; en la app instalada se guarda aparte, sin versiones
  // Sin autor (sin `project_id`) tampoco se firma
  if (!folders || !saveProject) root.file(`${titleStem}.guion`, JSON.stringify(project.project_id ? await signOwn(project) : project, null, 2));

  // Consistent metadata.json matching fixed project_exports.py
  const metadataJson = {
    aplicacion: 'GuionStudio',
    titulo: project.title || titleStem,
    metadatos: { ...project.metadata },
    fecha_exportacion: new Date().toISOString().slice(0, 10),
    formato_exportacion: fmt,
    archivos_exportados: exported,
  };
  root.file('metadata.json', JSON.stringify(metadataJson, null, 2));

  const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  if (folders) {
    // En la aplicación instalada, las carpetas se guardan dentro de la Carpeta madre
    await folders.postMessage(
      JSON.stringify({ action: 'export', project: project.title || '', zip: toBase64(zipBytes) })
    );
    await saveProject?.();
    return 'Carpeta madre';
  }
  const zipName = `${titleStem}_completo.zip`;
  triggerDownload(zipBytes, zipName, 'application/zip');
  return zipName;
}
