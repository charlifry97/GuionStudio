import type {
  EditableElementType,
  ExportFormat,
  HighlightCategories,
  PaperPreset,
  PaperPresetName,
  PartialSectionName,
  ShortcutDefinition,
  StorySectionKey,
} from '../types/guion';

export const STORY_KEYS: readonly StorySectionKey[] = [
  'Argumento',
  'Sinopsis',
  'Storyline',
  'Logline',
] as const;

export const STORY_SECTION_META: ReadonlyArray<{
  key: StorySectionKey;
  hint: string;
}> = [
  {
    key: 'Argumento',
    hint: 'Desarrollo narrativo completo: acontecimientos, causalidad y evolución.',
  },
  {
    key: 'Sinopsis',
    hint: 'Resumen de la historia, sus personajes y su conflicto principal.',
  },
  {
    key: 'Storyline',
    hint: 'La historia condensada en una línea narrativa.',
  },
  {
    key: 'Logline',
    hint: 'Protagonista + objetivo + conflicto + elemento diferencial.',
  },
];

export const ELEMENT_CYCLE: readonly EditableElementType[] = [
  'ACT',
  'SEQ',
  'SCENE',
  'ACTION',
  'CHARACTER',
  'PARENTHETICAL',
  'DIALOGUE',
  'TRANSITION',
] as const;

export const ELEMENT_PREFIXES: Partial<Record<EditableElementType, string>> = {
  SCENE: 'INT. ',
};

export const FORMAT_BUTTONS: ReadonlyArray<{
  label: string;
  element: EditableElementType;
  shortcut: string;
}> = [
  { label: 'Acción', element: 'ACTION', shortcut: 'Ctrl+1' },
  { label: 'Escena', element: 'SCENE', shortcut: 'Ctrl+2' },
  { label: 'Personaje', element: 'CHARACTER', shortcut: 'Ctrl+3' },
  { label: 'Diálogo', element: 'DIALOGUE', shortcut: 'Ctrl+4' },
  { label: 'Acotación', element: 'PARENTHETICAL', shortcut: 'Ctrl+5' },
  { label: 'Transición', element: 'TRANSITION', shortcut: 'Ctrl+6' },
  { label: 'Acto', element: 'ACT', shortcut: 'Ctrl+7' },
  { label: 'Secuencia', element: 'SEQ', shortcut: 'Ctrl+8' },
];

export const SCRIPT_COLORS: Record<EditableElementType, string | null> = {
  ACT: '#1c5fb8',
  SEQ: '#6a3fa0',
  SCENE: '#0b7a75',
  ACTION: null,
  CHARACTER: '#b3541e',
  PARENTHETICAL: '#6b7d2a',
  DIALOGUE: '#33426b',
  TRANSITION: '#b0263f',
};

export const SCRIPT_COLORS_DARK_PAPER: Record<EditableElementType, string | null> = {
  ACT: '#7cb1ff',
  SEQ: '#c09bff',
  SCENE: '#5cd1ca',
  ACTION: null,
  CHARACTER: '#f2a16d',
  PARENTHETICAL: '#b9cc73',
  DIALOGUE: '#a8b9e6',
  TRANSITION: '#f07c8f',
};

export const DEFAULT_HIGHLIGHT_CATEGORIES: HighlightCategories = {
  Investigación: '#FFF1A8',
  Revisar: '#FFC9C9',
  Personaje: '#C9E7FF',
  Tema: '#D9F5D0',
};

export const HIGHLIGHT_PALETTE: ReadonlyArray<{
  name: string;
  shades: readonly [string, string, string];
}> = [
  { name: 'Rojo', shades: ['#FFE0E0', '#FF8080', '#C62828'] },
  { name: 'Naranja', shades: ['#FFE9CC', '#FFA94D', '#D84315'] },
  { name: 'Amarillo', shades: ['#FFF9C4', '#FFEB3B', '#F57F17'] },
  { name: 'Verde', shades: ['#E0F5E0', '#7CB342', '#2E7D32'] },
  { name: 'Cian', shades: ['#E0F7FA', '#4DD0E1', '#00796B'] },
  { name: 'Azul', shades: ['#E3F2FD', '#64B5F6', '#1565C0'] },
  { name: 'Morado', shades: ['#F3E5F5', '#BA68C8', '#6A1B9A'] },
];

export const SHADE_LABELS = ['Claro', 'Medio', 'Oscuro'] as const;

export const PAPER_PRESETS: Record<PaperPresetName, PaperPreset> = {
  Marfil: { bg: '#f1eee5', text: '#24221e', border: '#d8d1c3', swatch: '#f1eee5' },
  Blanco: { bg: '#ffffff', text: '#1f1f1f', border: '#d9d9d9', swatch: '#ffffff' },
  Sepia: { bg: '#eadbc0', text: '#3b2f20', border: '#cdb995', swatch: '#eadbc0' },
  'Verde suave': { bg: '#dfe9dc', text: '#1f2b20', border: '#bccdb8', swatch: '#dfe9dc' },
  Gris: { bg: '#d9d9d6', text: '#202020', border: '#bcbcb8', swatch: '#d9d9d6' },
  Noche: { bg: '#25262a', text: '#e6e3da', border: '#404147', swatch: '#25262a' },
};

export const PARTIAL_SECTION_ORDER: readonly PartialSectionName[] = [
  'Sinopsis',
  'Argumento',
  'Guion',
  'Logline',
  'Storyline',
] as const;

export const FORMAT_EXTENSIONS: Record<ExportFormat, string> = {
  docx: 'Documento Word (.docx)',
  pdf: 'Documento PDF (.pdf)',
  txt: 'Texto plano (.txt)',
  html: 'Página HTML (.html)',
  rtf: 'Texto enriquecido (.rtf)',
  fountain: 'Fountain (.fountain)',
  fdx: 'Final Draft (.fdx)',
};

/** Formato elegido la última vez al exportar el proyecto completo (y por defecto del papel nuevo) */
const COMPLETE_FORMAT_KEY = 'guionstudio.completeFormat.v1';
export function loadCompleteFormat(): ExportFormat {
  try {
    const v = localStorage.getItem(COMPLETE_FORMAT_KEY) as ExportFormat | null;
    return v && v in FORMAT_EXTENSIONS ? v : 'docx';
  } catch {
    return 'docx';
  }
}
export function saveCompleteFormat(fmt: ExportFormat) {
  try {
    localStorage.setItem(COMPLETE_FORMAT_KEY, fmt);
  } catch {
    /* sin almacenamiento: no se recuerda */
  }
}

export const SPANISH_COMPOSE_MAP: Record<string, string> = {
  a: 'á',
  e: 'é',
  i: 'í',
  o: 'ó',
  u: 'ú',
  A: 'Á',
  E: 'É',
  I: 'Í',
  O: 'Ó',
  U: 'Ú',
  n: 'ñ',
  N: 'Ñ',
};

export const SHORTCUT_ACTIONS: readonly ShortcutDefinition[] = [
  { id: 'new', label: 'Nueva pestaña', defaultAccel: 'Ctrl+N' },
  { id: 'open', label: 'Abrir proyecto', defaultAccel: 'Ctrl+O' },
  { id: 'save', label: 'Guardar', defaultAccel: 'Ctrl+S' },
  { id: 'save-as', label: 'Guardar como', defaultAccel: 'Ctrl+Shift+S' },
  { id: 'export', label: 'Exportar guion', defaultAccel: 'Ctrl+E' },
  { id: 'export-story', label: 'Exportar historia a Word', defaultAccel: 'Ctrl+Shift+E' },
  { id: 'edit-title', label: 'Editar título del proyecto', defaultAccel: 'F2' },
  { id: 'close-tab', label: 'Cerrar pestaña', defaultAccel: 'Ctrl+W' },
  { id: 'home', label: 'Ir al inicio', defaultAccel: 'Alt+Home' },
  { id: 'view-script', label: 'Ir al guion', defaultAccel: 'Ctrl+Shift+G' },
  { id: 'view-story', label: 'Ir a la historia', defaultAccel: 'Ctrl+Shift+H' },
  { id: 'find-replace', label: 'Buscar y reemplazar', defaultAccel: 'Ctrl+F' },
  { id: 'format-action', label: 'Acción', defaultAccel: 'Ctrl+1' },
  { id: 'format-scene', label: 'Escena', defaultAccel: 'Ctrl+2' },
  { id: 'format-character', label: 'Personaje', defaultAccel: 'Ctrl+3' },
  { id: 'format-dialogue', label: 'Diálogo', defaultAccel: 'Ctrl+4' },
  { id: 'format-parenthetical', label: 'Acotación', defaultAccel: 'Ctrl+5' },
  { id: 'format-transition', label: 'Transición', defaultAccel: 'Ctrl+6' },
  { id: 'format-act', label: 'Acto', defaultAccel: 'Ctrl+7' },
  { id: 'format-seq', label: 'Secuencia', defaultAccel: 'Ctrl+8' },
  { id: 'highlight-apply', label: 'Resaltar selección', defaultAccel: 'Ctrl+Alt+H' },
  { id: 'highlight-clear', label: 'Borrar resaltado', defaultAccel: 'Ctrl+Alt+B' },
  { id: 'highlight-filter-1', label: 'Mostrar categoría 1', defaultAccel: 'Ctrl+Alt+1' },
  { id: 'highlight-filter-2', label: 'Mostrar categoría 2', defaultAccel: 'Ctrl+Alt+2' },
  { id: 'highlight-filter-3', label: 'Mostrar categoría 3', defaultAccel: 'Ctrl+Alt+3' },
  { id: 'highlight-filter-4', label: 'Mostrar categoría 4', defaultAccel: 'Ctrl+Alt+4' },
  { id: 'highlight-show-all', label: 'Mostrar todo', defaultAccel: 'Ctrl+Alt+0' },
];

export const MAX_RECENT_PROJECTS = 8;
export const DEFAULT_ZOOM = 100;
export const MIN_ZOOM = 70;
export const MAX_ZOOM = 200;
