export type ScriptElementType =
  | 'ACT'
  | 'SEQ'
  | 'SCENE'
  | 'ACTION'
  | 'CHARACTER'
  | 'PARENTHETICAL'
  | 'DIALOGUE'
  | 'TRANSITION'
  | 'BLANK';

export type EditableElementType = Exclude<ScriptElementType, 'BLANK'>;

export interface ClassifiedLine {
  start: number;
  end: number;
  cls: ScriptElementType;
}

export interface OutlineItem {
  type: 'ACT' | 'SEQ' | 'SCENE';
  offset: number;
  line: number;
  text: string;
}

export type HighlightCategories = Record<string, string>;

export interface HighlightRange {
  category: string;
  start: number;
  end: number;
}

export interface HighlightsPayload {
  categories: HighlightCategories;
  ranges: HighlightRange[];
}

export type StorySectionKey = 'Argumento' | 'Sinopsis' | 'Storyline' | 'Logline';

export type StorySections = Record<StorySectionKey, string>;

export interface ProjectMetadata {
  guionista: string;
  version: string;
  fecha: string;
  productora: string;
  'tipo de metraje': string;
  titulo?: string;
  /** Solo al exportar: número del escritor y su contacto */
  numero?: string;
  contacto?: string;
}

// ── Fichas de escena ──
// El guion sigue siendo un solo texto; cada ficha apunta al inicio del encabezado de su escena.
export type SceneStatus = 'idea' | 'draft' | 'done';

/** Lo que escribe la persona en la ficha. Nunca lo toca «Deshacer» del guion. */
export interface SceneData {
  summary?: string;
  notes?: string;
  color?: string;
  status?: SceneStatus;
  /** Personajes que están sin hablar */
  cast?: string[];
  /** Lo que cambia aquí de cada modelo actancial */
  roles?: Record<string, SceneRoles>;
  [other: string]: unknown;
}

export type Role = 'sender' | 'object' | 'receiver' | 'helper' | 'subject' | 'opponent';
/** `blank`: esta escena no sigue a la película */
export type SceneRoles = { blank?: boolean } & Partial<Record<Role, string[]>>;

export interface PlacedCard {
  id: string;
  offset: number;
}

/** Escena retirada del guion o idea sin colocar; `ranges` se cuentan desde el inicio de `text` */
export interface UnplacedCard {
  id: string;
  heading: string;
  text: string;
  ranges: HighlightRange[];
  origin: 'idea' | 'removed';
  /** De qué equipo o persona viene, si llegó al juntar dos versiones */
  from?: string;
}

export interface SceneCards {
  placed: PlacedCard[];
  unplaced: UnplacedCard[];
  data: Record<string, SceneData>;
  [other: string]: unknown;
}

/** Trozo de un texto. Una lista de ellos, en su orden nuevo, describe un movimiento de escenas */
export interface Piece {
  start: number;
  end: number;
}

/** Un paso de deshacer o rehacer del guion; los datos de las fichas no se deshacen */
export interface UndoEntry {
  content: string;
  placed: PlacedCard[];
  unplaced: UnplacedCard[];
  /** Resaltados que tenía ese texto */
  ranges: HighlightRange[];
  /** Resaltados que dejó el cambio: si siguen igual, al deshacer vuelven exactamente los de antes */
  leaves: HighlightRange[];
  /** Si fue un movimiento: cómo se llega a `content` desde el texto que hay al deshacer */
  pieces?: Piece[];
  /** Tras juntar versiones o decidir: las decisiones que había */
  pending?: Decision[];
  /** Tras cambiar el nombre de un personaje: cómo se llamaba su ficha */
  names?: Record<string, string>;
  /** Tras aceptar una propuesta de una revisión: cómo estaba marcada */
  /** Fue juntar dos versiones */
  joined?: boolean;
  marks?: { review: string; change: string; state?: 'yes' | 'no' | 'aside' }[];
}

// ── Decisiones pendientes al juntar dos versiones ──
export interface DecisionVersion {
  /** Equipo o persona de la que viene, y de cuándo es */
  from: string;
  at: number;
  text: string;
  /** La borró */
  gone?: boolean;
  ranges?: HighlightRange[];
  order?: { key: string; label: string }[];
  value?: unknown;
}

/**
 * Algo que ha cambiado en los dos lados. En el proyecto está puesta la versión `a`
 * hasta que se elige. scene: una escena, acto o secuencia · order: el orden ·
 * story: un texto de la historia · field: un dato suelto · file: un archivo de la
 * Carpeta madre que ha cambiado otro programa (no se guarda en el proyecto)
 */
export interface Decision {
  id: string;
  kind: 'scene' | 'order' | 'story' | 'field' | 'file';
  key: string;
  label: string;
  a: DecisionVersion;
  b: DecisionVersion;
}

export interface LastMerge {
  at: number;
  a: { from: string; count: number };
  b: { from: string; count: number };
}

export interface RecoveryMeta {
  session_id: string;
  base_file: string;
  saved_at: number;
  reason: string;
}

export interface GuionProjectFile {
  version: 2;
  application: 'GuionStudio';
  title: string;
  metadata: ProjectMetadata;
  content: string;
  story_sections: StorySections;
  highlights: HighlightsPayload;
  recovery?: RecoveryMeta;
  /** Desde la 4.0. La 3.3 los ignora, y los pierde si guarda el proyecto */
  project_id?: string;
  /** Otros identificadores que tuvo este mismo proyecto, antes de unir dos copias */
  same_as?: string[];
  cards?: SceneCards;
  pending?: Decision[];
  last_merge?: LastMerge;
  /** Cuándo se deshizo aquí una mezcla: en la siguiente se pregunta lo que falte, no se borra */
  undone_merge?: number;
  /** Campos de versiones futuras: se conservan al guardar */
  [other: string]: unknown;
}

export type ViewMode = 'script' | 'board' | 'story' | 'refs';

export type SidebarTab = 'outline' | 'escaleta' | 'characters' | 'locations';

export interface ProjectDocument {
  id: string;
  fileName: string | null;
  filePath?: string | null;
  importedFrom: string | null;
  projectTitle: string;
  metadata: ProjectMetadata;
  content: string;
  storySections: StorySections;
  highlights: HighlightsPayload;
  activeHighlight: string;
  highlightFilter: string | null;
  viewMode: ViewMode;
  modified: boolean;
  autosaveId: string;
  undoStack: UndoEntry[];
  redoStack: UndoEntry[];
  storyUndo: Record<StorySectionKey, string[]>;
  storyRedo: Record<StorySectionKey, string[]>;
  activeStorySection: StorySectionKey;
  projectId: string;
  /** Hasta qué mezcla con el archivo de su Carpeta madre tiene incorporada */
  mergeTurn?: number;
  /** Los textos de Historia tal como los dejó la última mezcla */
  joinedStory?: Partial<Record<StorySectionKey, string>>;
  /** Llegó sin identificador (lo guardó una versión anterior): pudo perder sus fichas */
  unidentified: boolean;
  cards: SceneCards;
  /** Lo que falta por decidir tras juntar dos versiones */
  pending: Decision[];
  /** Campos del archivo que este programa no conoce */
  extra: Record<string, unknown>;
  /** Archivo tal cual, si es anterior a la 4.0 y aún no se ha guardado una copia */
  original: string | null;
}

export interface RecentProjectEntry {
  id: string;
  name: string;
  filePath?: string | null;
  title: string;
  updatedAt: number;
  project: GuionProjectFile;
}

export interface LocalProjectSummary {
  path: string;
  name: string;
  folder: string;
  title: string;
  updatedAt: number;
  size: number;
  source: 'docs' | 'legacy-recent';
  /** Si es el guion de otra persona: de quién y para qué */
  reviewing?: unknown;
}

export interface RecoveryEntry {
  id: string;
  title: string;
  savedAt: number;
  baseFile: string;
  project: GuionProjectFile;
  /** Ya se ofreció al arrancar: no vuelve a salir sola (se borra a los 7 días) */
  offered?: boolean;
}

export type PaperPresetName =
  | 'Marfil'
  | 'Blanco'
  | 'Sepia'
  | 'Verde suave'
  | 'Gris'
  | 'Noche';

export interface PaperPreset {
  bg: string;
  text: string;
  border: string;
  swatch: string;
}

export type ExportFormat = 'docx' | 'pdf' | 'txt' | 'html' | 'rtf' | 'fountain' | 'fdx';

export type PartialSectionName =
  | 'Sinopsis'
  | 'Argumento'
  | 'Guion'
  | 'Logline'
  | 'Storyline';

export type SpellLanguage =
  | 'es_ES'
  | 'es_MX'
  | 'es_AR'
  | 'en_US'
  | 'en_GB'
  | 'fr_FR'
  | 'pt_BR'
  | 'it_IT';

export interface SpellingError {
  word: string;
  start: number;
  end: number;
}

export interface MemorySuggestion {
  kind: 'character' | 'location';
  name: string;
}

export interface SearchMatch {
  source: 'Guion' | StorySectionKey;
  start: number;
  end: number;
  context: string;
  sentence: string;
  location: string;
}

export interface ToastMessage {
  id: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Segundo botón, más discreto (p. ej. «No») */
  secondaryLabel?: string;
  onSecondary?: () => void;
  duration?: number;
}

export interface ShortcutDefinition {
  id: string;
  label: string;
  defaultAccel: string;
}

export type ThemePreference = 'system' | 'light' | 'dark';

export type UILanguage = 'es' | 'en' | 'fr' | 'pt';
