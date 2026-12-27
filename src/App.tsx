import { folderRequest, fromBase64, toBase64 } from './lib/folderBridge';
import { MARKED_EXTS, marksToHighlights, readDocument } from './lib/importers';
import { buildWorkspaceFile, sectionForPath, type Workspace } from './lib/exporters';
import { isSmallChange } from './lib/similarity';
import type { ExportFormat } from './types/guion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar, type TopBarPopover } from './components/TopBar';
import { TabStrip } from './components/TabStrip';
import { HomeView } from './components/HomeView';
import { StructurePanel } from './components/StructurePanel';
import { ScriptEditor } from './components/ScriptEditor';
import { StoryWorkspace } from './components/StoryWorkspace';
import { ToastHost } from './components/ToastHost';
import {
  EnvelopeTransition,
  captureEnvelopeOrigin,
  type EnvelopeLaunch,
  type EnvelopeOrigin,
} from './components/EnvelopeTransition';
import { AppSplash, post as postToLauncher } from './components/AppSplash';
import {
  AboutModal,
  UpdateModal,
  QuitUnsavedModal,
  ExportCompleteModal,
  ExportPartialModal,
  ExportScriptModal,
  FindReplaceModal,
  HighlightCategoriesModal,
  MetadataModal,
  RecoveryModal,
  ShortcutsModal,
  SpellcheckModal,
  TemplatesModal,
  UnsavedChangesModal,
} from './components/Modals';
import { DEFAULT_HIGHLIGHT_CATEGORIES, PAPER_PRESETS } from './lib/constants';
import type { ScriptTemplate } from './lib/scriptTemplates';
import {
  adjustHighlightRangesForEdit,
  classify,
  extractCharacters,
  extractLocations,
  extractOutline,
  findOccurrence,
  mergeRanges,
  moveOutlineSpans,
  renumberEdits,
  remapRangesAfterSwap,
  safeFileStem,
} from './lib/parser';
import { exportStoryWord, triggerDownload } from './lib/exporters';
import { loadDictionaries, setActiveLanguages } from './lib/spellEngine';
import { I18nProvider } from './contexts/I18nContext';
import { UI_DICT, UI_LANGUAGES } from './lib/i18n';
import {
  createEmptyStoryHistory,
  createEmptyStorySections,
  loadCombinedPersonalWords,
  loadPaperPreset,
  loadPersonalDictionary,
  loadRecentProjects,
  takeRecoveryToOffer,
  loadShortcuts,
  loadSpellEnabled,
  loadSpellExtraLanguages,
  loadSpellIgnoreCharacters,
  loadSpellLanguage,
  loadThemePreference,
  loadUILanguage,
  loadZoom,
  parseImportedFile,
  removeRecentProject,
  removeRecoverySession,
  restoreRecentProject,
  savePaperPreset,
  savePersonalDictionary,
  saveRecoverySession,
  saveShortcuts,
  saveSpellEnabled,
  saveSpellExtraLanguages,
  saveSpellIgnoreCharacters,
  saveSpellLanguage,
  saveThemePreference,
  saveUILanguage,
  saveZoom,
  serializeProject,
  upsertRecentProject,
} from './lib/storage';
import { applyStructureWidth } from './components/PanelResizer';
import { ReferencesWorkspace } from './components/ReferencesWorkspace';
import { LanSyncDialog } from './components/LanSyncDialog';
import { MotherFolder } from './components/MotherFolder';

// Ancho guardado del panel de estructura, antes del primer dibujo
applyStructureWidth();
import type {
  GuionProjectFile,
  HighlightCategories,
  HighlightRange,
  LocalProjectSummary,
  PaperPresetName,
  ProjectDocument,
  ProjectMetadata,
  RecentProjectEntry,
  RecoveryEntry,
  SearchMatch,
  SpellLanguage,
  StorySectionKey,
  ThemePreference,
  ToastMessage,
  UILanguage,
  ViewMode,
} from './types/guion';

const MAX_UNDO = 80;

type ActiveModal =
  | { type: 'none' }
  | { type: 'metadata' }
  | { type: 'find-replace' }
  | { type: 'highlights' }
  | { type: 'export-script'; project: GuionProjectFile }
  | { type: 'export-partial'; project: GuionProjectFile }
  | { type: 'export-complete'; project: GuionProjectFile }
  | { type: 'spellcheck' }
  | { type: 'shortcuts' }
  | { type: 'recovery' }
  | { type: 'unsaved'; docId: string; title: string }
  | { type: 'about' }
  | { type: 'update' }
  | { type: 'quit-unsaved' }
  | { type: 'templates' };

function makeId(prefix = 'doc'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function createDocFromProject(
  project: GuionProjectFile,
  opts: {
    fileName?: string | null;
    filePath?: string | null;
    importedFrom?: string | null;
    modified?: boolean;
    autosaveId?: string;
  } = {}
): ProjectDocument {
  const categories =
    Object.keys(project.highlights.categories).length > 0
      ? { ...project.highlights.categories }
      : { ...DEFAULT_HIGHLIGHT_CATEGORIES };
  const activeHighlight = Object.keys(categories)[0];
  return {
    id: makeId('doc'),
    fileName: opts.fileName ?? null,
    filePath: opts.filePath ?? null,
    importedFrom: opts.importedFrom ?? null,
    projectTitle: project.title ?? '',
    metadata: { ...project.metadata },
    content: project.content ?? '',
    storySections: { ...createEmptyStorySections(), ...project.story_sections },
    highlights: {
      categories,
      ranges: project.highlights.ranges.map((r) => ({ ...r })),
    },
    activeHighlight,
    highlightFilter: null,
    viewMode: 'script',
    modified: opts.modified ?? false,
    autosaveId: opts.autosaveId ?? makeId('rec'),
    undoStack: [],
    redoStack: [],
    storyUndo: createEmptyStoryHistory(),
    storyRedo: createEmptyStoryHistory(),
    activeStorySection: 'Argumento',
  };
}

function createDocFromTemplate(template: ScriptTemplate): ProjectDocument {
  return createDocFromProject(
    {
      version: 2,
      application: 'GuionStudio',
      title: template.defaultTitle,
      metadata: {
        guionista: '',
        version: '1.0',
        fecha: new Date().toISOString().slice(0, 10),
        productora: '',
        'tipo de metraje': 'Largometraje',
      },
      content: template.content,
      story_sections: { ...createEmptyStorySections(), ...template.storySections },
      highlights: {
        categories: { ...DEFAULT_HIGHLIGHT_CATEGORIES },
        ranges: [],
      },
    },
    { modified: false }
  );
}

function eventMatchesAccel(e: KeyboardEvent, accel: string): boolean {
  const trimmed = accel.trim();
  if (!trimmed) return false;
  const parts = trimmed.split('+').map((p) => p.trim().toLowerCase());
  const keyToken = parts[parts.length - 1];
  const needCtrl = parts.includes('ctrl') || parts.includes('control');
  const needShift = parts.includes('shift');
  const needAlt = parts.includes('alt');

  const hasCtrl = e.ctrlKey || e.metaKey;
  if (needCtrl !== hasCtrl || needShift !== e.shiftKey || needAlt !== e.altKey) {
    return false;
  }

  const pressed = e.key.toLowerCase();
  if (keyToken === 'inicio') return pressed === 'home';
  return pressed === keyToken;
}

export default function App() {
  const [docs, setDocs] = useState<ProjectDocument[]>([]);
  const [activeTabId, setActiveTabId] = useState<'home' | string>('home');
  const [recents, setRecents] = useState<RecentProjectEntry[]>(() => loadRecentProjects());
  const [selectedRecentId, setSelectedRecentId] = useState<string | null>(null);
  // Solo las sesiones que quedaron sin guardar al cerrar el programa (se ofrecen una vez)
  const [recoveryEntries, setRecoveryEntries] = useState<RecoveryEntry[]>(() =>
    takeRecoveryToOffer()
  );

  const [paperName, setPaperName] = useState<PaperPresetName>(() => loadPaperPreset());
  const [zoom, setZoom] = useState<number>(() => loadZoom());
  // Menú «Sincronización LAN» abierto desde el menú principal
  const [lanSyncOpen, setLanSyncOpen] = useState(false);
  const [themePref, setThemePref] = useState<ThemePreference>(() => loadThemePreference());
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );
  const [uiLang, setUiLang] = useState<UILanguage>(() => loadUILanguage());
  const t = UI_DICT[uiLang];
  const [shortcuts, setShortcuts] = useState<Record<string, string>>(() => loadShortcuts());
  const [spellEnabled, setSpellEnabled] = useState<boolean>(() => loadSpellEnabled());
  const [spellLang, setSpellLang] = useState<SpellLanguage>(() => loadSpellLanguage());
  const [spellExtraLangs, setSpellExtraLangs] = useState<SpellLanguage[]>(() =>
    loadSpellExtraLanguages()
  );
  const [spellIgnoreCharacters, setSpellIgnoreCharacters] = useState<boolean>(() =>
    loadSpellIgnoreCharacters()
  );
  const [spellLoading, setSpellLoading] = useState(false);
  const [spellReady, setSpellReady] = useState(false);
  const [spellVersion, setSpellVersion] = useState(0);
  const [ignoredWords, setIgnoredWords] = useState<Set<string>>(() => new Set());

  const personalWords = useMemo(() => {
    void spellVersion;
    return loadCombinedPersonalWords([spellLang, ...spellExtraLangs]);
  }, [spellLang, spellExtraLangs, spellVersion]);

  useEffect(() => {
    if (!spellEnabled) {
      setActiveLanguages([]); // corrector apagado: se sueltan todos los diccionarios
      setSpellLoading(false);
      return;
    }
    let cancelled = false;
    setSpellLoading(true);
    const targets = [spellLang, ...spellExtraLangs.filter((l) => l !== spellLang)];
    setActiveLanguages(targets); // los idiomas que ya no se usan dejan de ocupar memoria
    void loadDictionaries(targets).then((loaded) => {
      if (cancelled) return;
      setSpellReady(loaded.includes(spellLang) || loaded.length > 0);
      setSpellLoading(false);
      setSpellVersion((v) => v + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [spellEnabled, spellLang, spellExtraLangs]);

  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [openPopover, setOpenPopover] = useState<TopBarPopover>(null);
  const [modal, setModal] = useState<ActiveModal>({ type: 'none' });
  const [savedCheck, setSavedCheck] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [envelopeLaunch, setEnvelopeLaunch] = useState<EnvelopeLaunch | null>(null);
  const [workspaceVeiled, setWorkspaceVeiled] = useState(false);
  const openSourceRef = useRef<EnvelopeOrigin | null>(null);
  const [localNative, setLocalNative] = useState(false);
  const [localDocsRoots, setLocalDocsRoots] = useState<string[]>([]);
  const [localProjects, setLocalProjects] = useState<LocalProjectSummary[]>([]);

  const [scriptJump, setScriptJump] = useState<{
    start: number;
    end: number;
    line?: number;
    token: number;
  } | null>(null);
  const [storyJump, setStoryJump] = useState<{
    start: number;
    end: number;
    token: number;
  } | null>(null);
  const jumpCursorRef = useRef<Record<string, number>>({});

  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const savedTimerRef = useRef<number | null>(null);

  const activeDoc = useMemo(
    () => (activeTabId === 'home' ? null : docs.find((d) => d.id === activeTabId) ?? null),
    [activeTabId, docs]
  );

  const isDark = themePref === 'dark' || (themePref === 'system' && systemDark);
  const paper = PAPER_PRESETS[paperName];
  const isDarkPaper = paperName === 'Noche';

  // Parsed screenplay structure for the active doc
  const parsed = useMemo(() => {
    if (!activeDoc) return { outline: [], characters: [], locations: [] };
    const classified = classify(activeDoc.content);
    return {
      outline: extractOutline(activeDoc.content, classified),
      characters: extractCharacters(activeDoc.content, classified),
      locations: extractLocations(activeDoc.content, classified),
    };
  }, [activeDoc]);

  // Listen to OS dark mode changes
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Apply dark mode class + dynamic translucency variables
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', isDark);

    root.style.setProperty('--gs-paper-bg', paper.bg);
    root.style.setProperty('--gs-paper-text', paper.text);
    root.style.setProperty('--gs-paper-border', paper.border);
  }, [isDark, paper]);

  const scanLocalFiles = useCallback(async () => {
    try {
      const statusRes = await fetch('/api/local/status', { cache: 'no-store' });
      const statusCt = statusRes.headers.get('content-type') ?? '';
      if (!statusRes.ok || !statusCt.includes('application/json')) return;
      const status = (await statusRes.json()) as {
        native?: boolean;
        docsRoots?: string[];
      };
      if (!status.native) return;
      setLocalNative(true);
      setLocalDocsRoots(status.docsRoots ?? []);

      const scanRes = await fetch('/api/local/scan', { cache: 'no-store' });
      const scanCt = scanRes.headers.get('content-type') ?? '';
      if (!scanRes.ok || !scanCt.includes('application/json')) return;
      const data = (await scanRes.json()) as {
        docsRoots?: string[];
        projects?: LocalProjectSummary[];
      };
      if (data.docsRoots) setLocalDocsRoots(data.docsRoots);
      setLocalProjects(Array.isArray(data.projects) ? data.projects : []);

      // Los borradores antiguos que encuentra el lanzador (instalaciones viejas) ya no abren
      // la recuperación: solo se ofrece lo que quedó sin guardar al cerrar este programa.
    } catch {
      // Running in pure web/browser mode; silently ignore.
    }
  }, []);

  // Offer recovery modal on startup if drafts exist + discover native GNOME disk projects
  useEffect(() => {
    if (recoveryEntries.length > 0) {
      setModal({ type: 'recovery' });
    }
    void scanLocalFiles();
    // Only check on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Warn before closing browser window with unsaved changes
  useEffect(() => {
    const hasUnsaved = docs.some((d) => d.modified);
    if (!hasUnsaved) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [docs]);

  // Autosave modified documents for crash recovery (2s debounce)
  useEffect(() => {
    const modifiedDocs = docs.filter((d) => d.modified);
    if (modifiedDocs.length === 0) return;
    const timer = window.setTimeout(() => {
      for (const doc of modifiedDocs) {
        if (
          !doc.content.trim() &&
          !Object.values(doc.storySections).some((v) => v.trim().length > 0)
        ) {
          continue;
        }
        saveRecoverySession({
          id: doc.autosaveId,
          title: doc.projectTitle || doc.fileName || t.common.untitled,
          savedAt: Date.now(),
          baseFile: doc.fileName ?? '',
          project: serializeProject(doc),
        });
      }
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [docs, t.common.untitled]);

  const notify = useCallback(
    (
      message: string,
      opts?: {
        actionLabel?: string;
        onAction?: () => void;
        secondaryLabel?: string;
        onSecondary?: () => void;
        duration?: number;
      }
    ) => {
      const id = makeId('toast');
      const duration = opts?.duration ?? 3800;
      setToasts((prev) => [
        ...prev.slice(-2),
        {
          id,
          message,
          actionLabel: opts?.actionLabel,
          onAction: opts?.onAction,
          secondaryLabel: opts?.secondaryLabel,
          onSecondary: opts?.onSecondary,
          duration,
        },
      ]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleChangeUILang = useCallback(
    (next: UILanguage) => {
      setUiLang(next);
      saveUILanguage(next);
      const meta = UI_LANGUAGES.find((l) => l.code === next);
      notify(UI_DICT[next].toasts.uiLangChanged(meta?.nativeLabel ?? next));
    },
    [notify]
  );

  const flashSavedCheck = useCallback(() => {
    setSavedCheck(true);
    if (savedTimerRef.current) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setSavedCheck(false), 1800);
  }, []);

  const updateDoc = useCallback((id: string, updater: (doc: ProjectDocument) => ProjectDocument) => {
    setDocs((prev) => prev.map((d) => (d.id === id ? updater(d) : d)));
  }, []);

  const launchEnvelope = useCallback(
    (opts: {
      origin: EnvelopeOrigin;
      title: string;
      content: string;
      ready: boolean;
    }) => {
      const id = makeId('env');
      const previewLines = opts.content
        .split('\n')
        .map((l) => l.trimEnd())
        .filter((l) => l.trim().length > 0)
        .slice(0, 10);
      setWorkspaceVeiled(true);
      setEnvelopeLaunch({
        id,
        origin: opts.origin,
        title: opts.title,
        previewLines,
        paperBg: paper.bg,
        paperText: paper.text,
        paperBorder: paper.border,
        ready: opts.ready,
      });
      return id;
    },
    [paper.bg, paper.text, paper.border]
  );

  const handleNewProject = useCallback(() => {
    setModal({ type: 'templates' });
  }, []);

  const handleCreateFromTemplate = useCallback(
    (template: ScriptTemplate, sourceEl?: HTMLElement | null) => {
      const copy = t.modals.templates.items[template.id];
      const origin = captureEnvelopeOrigin(
        sourceEl,
        template.storyExample || copy.name
      );
      const doc = createDocFromTemplate(template);
      launchEnvelope({
        origin,
        title: doc.projectTitle || copy.name,
        content: doc.content,
        ready: true,
      });
      setDocs((prev) => [...prev, doc]);
      setActiveTabId(doc.id);
      notify(t.toasts.templateOpened(copy.name, template.storyExample || undefined));
    },
    [launchEnvelope, notify, t.modals.templates.items, t.toasts.templateOpened]
  );

  const handleOpenFileTrigger = useCallback(
    (sourceEl?: HTMLElement | null) => {
      openSourceRef.current = sourceEl
        ? captureEnvelopeOrigin(sourceEl, t.home.openProject)
        : null;
      fileInputRef.current?.click();
    },
    [t.home.openProject]
  );

  const handleFileChosen = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) {
        openSourceRef.current = null;
        return;
      }

      const origin =
        openSourceRef.current ?? captureEnvelopeOrigin(null, file.name.replace(/\.[^.]+$/, ''));
      openSourceRef.current = null;

      const existing = docs.find((d) => d.fileName === file.name);
      if (existing) {
        launchEnvelope({
          origin: { ...origin, label: existing.projectTitle || file.name },
          title: existing.projectTitle || file.name,
          content: existing.content,
          ready: true,
        });
        setActiveTabId(existing.id);
        notify(t.toasts.alreadyOpen(file.name));
        return;
      }

      const fallbackTitle = file.name.replace(/\.[^.]+$/, '');
      const envId = launchEnvelope({
        origin: { ...origin, label: fallbackTitle },
        title: fallbackTitle,
        content: '',
        ready: false,
      });

      try {
        const raw = await file.text();
        const { project, isProject, notice } = parseImportedFile(raw, file.name);
        if (!project.title) {
          project.title = fallbackTitle;
        }
        const doc = createDocFromProject(project, {
          fileName: isProject ? file.name : null,
          importedFrom: isProject ? null : file.name,
          modified: false,
        });
        setDocs((prev) => [...prev, doc]);
        setActiveTabId(doc.id);

        const previewLines = doc.content
          .split('\n')
          .map((l) => l.trimEnd())
          .filter((l) => l.trim().length > 0)
          .slice(0, 10);

        setEnvelopeLaunch((prev) =>
          prev && prev.id === envId
            ? {
                ...prev,
                title: doc.projectTitle || fallbackTitle,
                previewLines,
                ready: true,
              }
            : prev
        );

        if (isProject) {
          const nextRecents = upsertRecentProject({
            id: `recent-${file.name}`,
            name: file.name,
            title: project.title || file.name,
            updatedAt: Date.now(),
            project,
          });
          setRecents(nextRecents);
        }
        if (notice) notify(notice, { duration: 5200 });
      } catch {
        setEnvelopeLaunch(null);
        setWorkspaceVeiled(false);
        notify(t.toasts.readFileFailed);
      }
    },
    [docs, launchEnvelope, notify, t.toasts.alreadyOpen, t.toasts.readFileFailed]
  );

  const handleOpenLocalProject = useCallback(
    async (item: LocalProjectSummary, sourceEl?: HTMLElement | null) => {
      const origin = captureEnvelopeOrigin(sourceEl, item.title || item.name);
      const existing = docs.find((d) => d.filePath && d.filePath === item.path);
      if (existing) {
        launchEnvelope({
          origin,
          title: existing.projectTitle || item.title || item.name,
          content: existing.content,
          ready: true,
        });
        setActiveTabId(existing.id);
        notify(t.toasts.alreadyOpen(item.name));
        return;
      }

      const envId = launchEnvelope({
        origin,
        title: item.title || item.name,
        content: '',
        ready: false,
      });

      try {
        const res = await fetch(`/api/local/file?path=${encodeURIComponent(item.path)}`, {
          cache: 'no-store',
        });
        if (!res.ok) throw new Error('read-failed');
        const payload = (await res.json()) as {
          path: string;
          name: string;
          updatedAt: number;
          raw: string;
        };
        const { project, isProject, notice } = parseImportedFile(payload.raw, payload.name);
        if (!project.title) {
          project.title = payload.name.replace(/\.[^.]+$/, '');
        }
        const doc = createDocFromProject(project, {
          fileName: payload.name,
          filePath: isProject || payload.name.toLowerCase().endsWith('.fountain') ? payload.path : null,
          importedFrom: isProject ? null : payload.name,
          modified: false,
        });
        setDocs((prev) => [...prev, doc]);
        setActiveTabId(doc.id);

        const previewLines = doc.content
          .split('\n')
          .map((l) => l.trimEnd())
          .filter((l) => l.trim().length > 0)
          .slice(0, 10);

        setEnvelopeLaunch((prev) =>
          prev && prev.id === envId
            ? {
                ...prev,
                title: doc.projectTitle || item.title || payload.name,
                previewLines,
                ready: true,
              }
            : prev
        );

        if (isProject) {
          const nextRecents = upsertRecentProject({
            id: `recent-path-${payload.path}`,
            name: payload.name,
            filePath: payload.path,
            title: project.title || payload.name,
            updatedAt: payload.updatedAt || Date.now(),
            project,
          });
          setRecents(nextRecents);
        }
        if (notice) notify(notice, { duration: 5200 });
      } catch {
        setEnvelopeLaunch(null);
        setWorkspaceVeiled(false);
        notify(t.toasts.readFileFailed);
      }
    },
    [docs, launchEnvelope, notify, t.toasts.alreadyOpen, t.toasts.readFileFailed]
  );

  const handleOpenRecent = useCallback(
    (entry: RecentProjectEntry, sourceEl?: HTMLElement | null) => {
      const origin = captureEnvelopeOrigin(sourceEl, entry.title || entry.name);
      const existing = docs.find(
        (d) =>
          (entry.filePath && d.filePath === entry.filePath) ||
          (entry.name && d.fileName === entry.name) ||
          (entry.title && d.projectTitle === entry.title && !d.modified)
      );
      if (existing) {
        launchEnvelope({
          origin,
          title: existing.projectTitle || entry.title || entry.name,
          content: existing.content,
          ready: true,
        });
        setActiveTabId(existing.id);
        return;
      }
      const doc = createDocFromProject(entry.project, {
        fileName: entry.name || null,
        filePath: entry.filePath ?? null,
        modified: false,
      });
      launchEnvelope({
        origin,
        title: doc.projectTitle || entry.title || entry.name,
        content: doc.content,
        ready: true,
      });
      setDocs((prev) => [...prev, doc]);
      setActiveTabId(doc.id);
    },
    [docs, launchEnvelope]
  );

  const handleRemoveRecent = useCallback(
    (id: string) => {
      const { next, removed, index } = removeRecentProject(id);
      setRecents(next);
      if (selectedRecentId === id) setSelectedRecentId(null);
      if (removed) {
        notify(t.toasts.removedRecent(removed.title || removed.name), {
          duration: 15000,
          actionLabel: t.common.undo,
          onAction: () => {
            const restored = restoreRecentProject(removed, index);
            setRecents(restored);
          },
        });
      }
    },
    [selectedRecentId, notify, t.toasts.removedRecent, t.common.undo]
  );

  const handleSaveDoc = useCallback(
    async (doc: ProjectDocument, forceRename = false) => {
      const stem =
        safeFileStem(doc.projectTitle) ||
        safeFileStem((doc.fileName ?? '').replace(/\.[^.]+$/, '')) ||
        'proyecto';
      const targetName =
        forceRename || !doc.fileName ? `${stem}.guion` : doc.fileName;
      const project = serializeProject(doc);
      const jsonContent = JSON.stringify(project, null, 2);

      let savedDirectly = false;
      if (localNative && doc.filePath && !forceRename) {
        try {
          const res = await fetch('/api/local/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: doc.filePath, content: jsonContent }),
          });
          if (res.ok) {
            savedDirectly = true;
            void scanLocalFiles();
          }
        } catch {
          savedDirectly = false;
        }
      }

      if (!savedDirectly) {
        triggerDownload(jsonContent, targetName, 'application/json');
      }

      const nextRecents = upsertRecentProject({
        id: doc.filePath && !forceRename ? `recent-path-${doc.filePath}` : `recent-${targetName}`,
        name: targetName,
        filePath: doc.filePath && !forceRename ? doc.filePath : null,
        title: project.title || stem,
        updatedAt: Date.now(),
        project,
      });
      setRecents(nextRecents);
      removeRecoverySession(doc.autosaveId);
      setRecoveryEntries((prev) => prev.filter((e) => e.id !== doc.autosaveId));

      updateDoc(doc.id, (prev) => ({
        ...prev,
        fileName: targetName,
        modified: false,
      }));
      flashSavedCheck();
      notify(t.toasts.savedAs(targetName));
      // false: hizo falta el diálogo de guardar (no se debe cerrar el programa a mitad)
      return savedDirectly;
    },
    [localNative, scanLocalFiles, updateDoc, flashSavedCheck, notify, t.toasts.savedAs]
  );

  // Revisión de la Carpeta madre (definida más abajo): se hace al momento antes de cerrar
  const checkFolderFilesRef = useRef<(only?: ProjectDocument) => void>(() => {});
  const actuallyCloseDoc = useCallback(
    (id: string) => {
      const target = docs.find((d) => d.id === id);
      if (target) {
        checkFolderFilesRef.current(target);
        removeRecoverySession(target.autosaveId);
        setRecoveryEntries((prev) => prev.filter((e) => e.id !== target.autosaveId));
      }
      setDocs((prev) => {
        const idx = prev.findIndex((d) => d.id === id);
        const next = prev.filter((d) => d.id !== id);
        if (activeTabId === id) {
          if (next.length === 0) setActiveTabId('home');
          else setActiveTabId(next[Math.max(0, idx - 1)].id);
        }
        return next;
      });
    },
    [docs, activeTabId]
  );

  const handleCloseDoc = useCallback(
    (id: string) => {
      const doc = docs.find((d) => d.id === id);
      if (!doc) return;
      if (doc.modified) {
        setModal({
          type: 'unsaved',
          docId: id,
          title: doc.projectTitle || doc.fileName || t.common.untitled,
        });
        return;
      }
      actuallyCloseDoc(id);
    },
    [docs, actuallyCloseDoc, t.common.untitled]
  );

  const handleChangeScriptText = useCallback(
    (nextText: string, pushUndo = true) => {
      if (!activeDoc) return;
      updateDoc(activeDoc.id, (doc) => {
        if (nextText === doc.content) return doc;
        const adjustedRanges = adjustHighlightRangesForEdit(
          doc.highlights.ranges,
          doc.content,
          nextText
        );
        return {
          ...doc,
          content: nextText,
          highlights: { ...doc.highlights, ranges: adjustedRanges },
          modified: true,
          undoStack: pushUndo ? [...doc.undoStack.slice(-(MAX_UNDO - 1)), doc.content] : doc.undoStack,
          redoStack: pushUndo ? [] : doc.redoStack,
        };
      });
    },
    [activeDoc, updateDoc]
  );

  const handleUndoScript = useCallback(() => {
    if (!activeDoc || activeDoc.undoStack.length === 0) return;
    updateDoc(activeDoc.id, (doc) => {
      if (doc.undoStack.length === 0) return doc;
      const previous = doc.undoStack[doc.undoStack.length - 1];
      return {
        ...doc,
        content: previous,
        highlights: {
          ...doc.highlights,
          ranges: adjustHighlightRangesForEdit(doc.highlights.ranges, doc.content, previous),
        },
        undoStack: doc.undoStack.slice(0, -1),
        redoStack: [...doc.redoStack.slice(-(MAX_UNDO - 1)), doc.content],
        modified: true,
      };
    });
  }, [activeDoc, updateDoc]);

  const handleRedoScript = useCallback(() => {
    if (!activeDoc || activeDoc.redoStack.length === 0) return;
    updateDoc(activeDoc.id, (doc) => {
      if (doc.redoStack.length === 0) return doc;
      const nextText = doc.redoStack[doc.redoStack.length - 1];
      return {
        ...doc,
        content: nextText,
        highlights: {
          ...doc.highlights,
          ranges: adjustHighlightRangesForEdit(doc.highlights.ranges, doc.content, nextText),
        },
        redoStack: doc.redoStack.slice(0, -1),
        undoStack: [...doc.undoStack.slice(-(MAX_UNDO - 1)), doc.content],
        modified: true,
      };
    });
  }, [activeDoc, updateDoc]);

  const handleChangeStoryText = useCallback(
    (section: StorySectionKey, nextText: string, pushUndo = true) => {
      if (!activeDoc) return;
      updateDoc(activeDoc.id, (doc) => {
        const current = doc.storySections[section];
        if (nextText === current) return doc;
        return {
          ...doc,
          storySections: { ...doc.storySections, [section]: nextText },
          storyUndo: pushUndo
            ? {
                ...doc.storyUndo,
                [section]: [...doc.storyUndo[section].slice(-(MAX_UNDO - 1)), current],
              }
            : doc.storyUndo,
          storyRedo: pushUndo ? { ...doc.storyRedo, [section]: [] } : doc.storyRedo,
          modified: true,
        };
      });
    },
    [activeDoc, updateDoc]
  );

  // Qué archivo de la Carpeta madre está cargado en cada espacio, con qué texto y con
  // qué fecha de modificación (para no pisarlo si otro lo ha cambiado)
  const [synced, setSynced] = useState<
    Record<string, Partial<Record<Workspace, { text: string; path: string; mtime?: number }>>>
  >({});
  const syncedRef = useRef(synced);
  syncedRef.current = synced;
  // Archivo de partida de cada elemento (proyecto + espacio): el texto con el que se abrió
  // o se guardó como versión nueva, y cuándo se preguntó por última vez «¿versión nueva?».
  // Actualizar el archivo no cambia el punto de partida: la diferencia se acumula.
  const versionSessions = useRef<Record<string, { base: string; askedAt?: number }>>({});

  const workspaceText = (doc: ProjectDocument, section: Workspace) =>
    section === 'Guion' ? doc.content : doc.storySections[section];

  /**
   * Guarda lo escrito en la Carpeta madre. Con «update» reescribe el archivo abierto
   * (si se puede: no es un PDF y nadie lo ha cambiado desde que se abrió); si no, lo
   * guarda como una versión nueva junto a él.
   */
  const writeWorkspace = useCallback(
    async (
      doc: ProjectDocument,
      section: Workspace,
      opts: { update: boolean; quiet?: boolean; text?: string; rebase?: boolean }
    ) => {
      const current = syncedRef.current[doc.id]?.[section];
      const file = current?.path.split('/').pop() ?? '';
      const oldExt = file.split('.').pop()?.toLowerCase() ?? '';
      // Se mantiene el formato abierto; un PDF no puede reescribirse sin perder formato
      const ext = (
        file && oldExt !== 'pdf' ? oldExt : section === 'Guion' ? 'fdx' : 'docx'
      ) as ExportFormat;
      const base = file
        ? file.replace(/\.[^.]+$/, '').replace(/(?:[ _-]+v\d+| \(v\d+\))$/i, '')
        : `${section}_${safeFileStem(doc.projectTitle) || 'Proyecto'}`;
      const folder = current?.path.split('/').slice(0, -1).join('/') || section;
      const text = opts.text ?? workspaceText(doc, section);
      try {
        const bytes = await buildWorkspaceFile(
          section,
          text,
          doc.projectTitle,
          doc.metadata,
          ext,
          section === 'Guion' ? doc.highlights : undefined
        );
        const data = toBase64(bytes);
        let reply: Awaited<ReturnType<typeof folderRequest>> | null = null;
        let changedOutside = false;
        if (opts.update && current && oldExt !== 'pdf') {
          try {
            reply = await folderRequest(doc.projectTitle, 'overwrite', {
              path: current.path,
              data,
              mtime: String(current.mtime ?? 0),
            });
          } catch (e) {
            // Cambió fuera (otra app, la sincronización) o ya no existe: versión nueva
            changedOutside = true;
            console.info('No se actualiza el archivo:', e);
          }
        }
        const updated = Boolean(reply);
        if (!reply) reply = await folderRequest(doc.projectTitle, 'save', { folder, name: `${base}.${ext}`, data });
        const path = reply.saved!;
        if (opts.text === undefined) {
          setSynced((prev) => ({
            ...prev,
            [doc.id]: { ...prev[doc.id], [section]: { text, path, mtime: reply.mtime } },
          }));
          const id = `${doc.id}:${section}`;
          if (!updated || opts.rebase || !versionSessions.current[id]) versionSessions.current[id] = { base: text };
        }
        window.dispatchEvent(new Event('gs-refresh'));
        if (!opts.quiet || !updated) {
          notify(
            updated
              ? `Actualizado: ${path}`
              : changedOutside
                ? `El archivo había cambiado fuera; guardado aparte como ${path}`
                : `Versión guardada: ${path}`
          );
        }
        return true;
      } catch (e) {
        notify(String(e instanceof Error ? e.message : e), { duration: 6000 });
        return false;
      }
    },
    [notify]
  );

  /** Texto del archivo de partida de un elemento */
  const baseText = (doc: ProjectDocument, section: Workspace) =>
    versionSessions.current[`${doc.id}:${section}`]?.base ?? syncedRef.current[doc.id]?.[section]?.text ?? '';

  /**
   * Pregunta, con un aviso discreto, si se sigue en el mismo documento (se actualiza y
   * ese texto pasa a ser el nuevo punto de partida) o se guarda como versión nueva.
   */
  const askVersion = useCallback(
    (doc: ProjectDocument, section: Workspace) => {
      const id = `${doc.id}:${section}`;
      const session = (versionSessions.current[id] ??= { base: baseText(doc, section) });
      session.askedAt = Date.now();
      const name = syncedRef.current[doc.id]?.[section]?.path.split('/').pop() ?? section;
      notify(`Has cambiado bastante «${name}». ¿Sigues en este documento o lo guardas como versión nueva?`, {
        actionLabel: 'Versión nueva',
        onAction: () => void writeWorkspace(doc, section, { update: false }),
        secondaryLabel: 'Seguir en este',
        onSecondary: () => void writeWorkspace(doc, section, { update: true, quiet: true, rebase: true }),
        duration: 30000,
      });
    },
    [writeWorkspace, notify]
  );

  /** «Guardar cambios»: si el cambio es pequeño actualiza el archivo; si es grande, pregunta */
  const saveVersion = useCallback(
    (doc: ProjectDocument, section: Workspace) => {
      const current = syncedRef.current[doc.id]?.[section];
      if (!current) return writeWorkspace(doc, section, { update: false });
      if (isSmallChange(baseText(doc, section), workspaceText(doc, section)))
        return writeWorkspace(doc, section, { update: true });
      askVersion(doc, section);
      return Promise.resolve(true);
    },
    [writeWorkspace, askVersion]
  );

  // Guardado automático en la Carpeta madre: una sola revisión cada minuto (nada mientras
  // se escribe). En cada revisión, para cada elemento con su archivo abierto, en todos los
  // proyectos abiertos y solo si ha cambiado: si lo cambiado respecto al archivo de partida
  // no pasa de un 30 % ni de 300 caracteres, se actualiza y se guarda ese archivo; si pasa,
  // pregunta si se sigue en el mismo documento o se guarda como versión nueva (y no toca el
  // archivo hasta la respuesta; si no se contesta, vuelve a preguntar a los 10 minutos).
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const checkFolderFiles = useCallback(
    (only?: ProjectDocument) => {
      const now = Date.now();
      for (const doc of only ? [only] : docsRef.current) {
        for (const [key, current] of Object.entries(syncedRef.current[doc.id] ?? {})) {
          const section = key as Workspace;
          if (!current) continue;
          const text = workspaceText(doc, section);
          if (text === current.text) continue;
          const id = `${doc.id}:${section}`;
          const session = (versionSessions.current[id] ??= { base: current.text });
          if (isSmallChange(session.base, text)) {
            void writeWorkspace(doc, section, { update: true, quiet: true });
            continue;
          }
          if (session.askedAt && now - session.askedAt < 10 * 60 * 1000) continue;
          askVersion(doc, section);
        }
      }
    },
    [writeWorkspace, askVersion]
  );
  checkFolderFilesRef.current = checkFolderFiles;

  // Cerrar el programa: si hay cambios sin guardar, se pregunta antes (el lanzador espera)
  const goodbye = () => {
    const w = window as unknown as { gsGoodbye?: () => void };
    if (w.gsGoodbye) w.gsGoodbye();
    else postToLauncher('quit');
  };
  useEffect(() => {
    const w = window as unknown as { gsRequestClose?: () => void };
    w.gsRequestClose = () => {
      checkFolderFilesRef.current();
      if (!docsRef.current.some((d) => d.modified)) {
        goodbye();
        return;
      }
      postToLauncher('close-hold');
      setModal({ type: 'quit-unsaved' });
    };
    return () => {
      delete w.gsRequestClose;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => checkFolderFiles(), 60 * 1000);
    // Al pasar la app a segundo plano (móvil) o esconder la ventana, se revisa al momento
    const onHide = () => {
      if (document.visibilityState === 'hidden') checkFolderFiles();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [checkFolderFiles]);

  // Un doble clic no abre el mismo archivo dos veces a la vez
  const openingFile = useRef<string | null>(null);
  const openFolderFile = useCallback(
    async (path: string) => {
      if (!activeDoc || openingFile.current === path) return;
      openingFile.current = path;
      const doc = activeDoc;
      const name = path.split('/').pop() ?? '';
      try {
        const reply = await folderRequest(doc.projectTitle, 'read', { path });
        const bytes = fromBase64(reply.data ?? '');
        if (name.toLowerCase().endsWith('.guion')) {
          const { project } = parseImportedFile(new TextDecoder().decode(bytes), name);
          const opened = createDocFromProject(project, { importedFrom: name });
          setDocs((prev) => [...prev, opened]);
          setActiveTabId(opened.id);
          return;
        }
        const section = sectionForPath(path);
        if (!section) return;
        const { text, marks } = await readDocument(bytes, name, section === 'Guion' ? 'script' : 'story', reply.text);
        // Los formatos que guardan resaltados traen los suyos; en los demás se conservan los actuales
        const carriesMarks = MARKED_EXTS.includes(name.split('.').pop()?.toLowerCase() ?? '');
        const before = workspaceText(doc, section);
        const previous = syncedRef.current[doc.id]?.[section];
        // Ya no se guarda nada solo al abrir otro archivo. Si lo anterior era un retoque
        // del archivo abierto, se actualiza ese archivo; si no, queda en Deshacer y se
        // ofrece guardarlo, sin crear archivos que no se han pedido.
        let offerKeep = false;
        if (before.trim() && before !== text && before !== previous?.text) {
          if (previous && isSmallChange(baseText(doc, section), before)) {
            await writeWorkspace(doc, section, { update: true, quiet: true });
          } else {
            offerKeep = true;
          }
        }
        updateDoc(doc.id, (d) => {
          if (section === 'Guion') {
            const changed = text !== d.content || carriesMarks;
            return {
              ...d,
              viewMode: 'script',
              content: text,
              highlights: carriesMarks
                ? marksToHighlights(marks, d.highlights.categories)
                : changed
                  ? { ...d.highlights, ranges: adjustHighlightRangesForEdit(d.highlights.ranges, d.content, text) }
                  : d.highlights,
              undoStack: changed ? [...d.undoStack.slice(-(MAX_UNDO - 1)), d.content] : d.undoStack,
              redoStack: changed ? [] : d.redoStack,
              modified: d.modified || changed,
            };
          }
          const changed = text !== d.storySections[section];
          return {
            ...d,
            viewMode: 'story',
            activeStorySection: section,
            storySections: { ...d.storySections, [section]: text },
            storyUndo: changed
              ? { ...d.storyUndo, [section]: [...d.storyUndo[section].slice(-(MAX_UNDO - 1)), d.storySections[section]] }
              : d.storyUndo,
            storyRedo: changed ? { ...d.storyRedo, [section]: [] } : d.storyRedo,
            modified: d.modified || changed,
          };
        });
        setSynced((prev) => ({ ...prev, [doc.id]: { ...prev[doc.id], [section]: { text, path, mtime: reply.mtime } } }));
        versionSessions.current[`${doc.id}:${section}`] = { base: text };
        if (offerKeep) {
          notify(`Abierto: ${name}. Lo que tenías antes no estaba guardado.`, {
            actionLabel: 'Guardarlo aparte',
            onAction: () =>
              void writeWorkspace(doc, section, { update: false, text: before }),
            duration: 12000,
          });
        } else {
          notify(`Abierto: ${name}`);
        }
      } catch (e) {
        notify(String(e instanceof Error ? e.message : e), { duration: 6000 });
      } finally {
        openingFile.current = null;
      }
    },
    [activeDoc, writeWorkspace, updateDoc, notify]
  );

  const handleRenamedFile = useCallback((oldPath: string, newPath: string) => {
    setSynced((prev) =>
      Object.fromEntries(
        Object.entries(prev).map(([id, sections]) => [
          id,
          Object.fromEntries(
            Object.entries(sections).map(([key, v]) => [key, v!.path === oldPath ? { ...v!, path: newPath } : v])
          ),
        ])
      )
    );
  }, []);

  // Versiones renumeradas por posición: todas las rutas cambian a la vez
  const handleReorderedFiles = useCallback((renamed: Record<string, string>) => {
    setSynced((prev) =>
      Object.fromEntries(
        Object.entries(prev).map(([id, sections]) => [
          id,
          Object.fromEntries(
            Object.entries(sections).map(([key, v]) => [key, v && renamed[v.path] ? { ...v, path: renamed[v.path] } : v])
          ),
        ])
      )
    );
  }, []);

  // Un archivo borrado deja de estar ligado a su espacio: el próximo guardado crea uno nuevo
  const handleDeletedFile = useCallback((deleted: string) => {
    setSynced((prev) =>
      Object.fromEntries(
        Object.entries(prev).map(([id, sections]) => [
          id,
          Object.fromEntries(
            Object.entries(sections).filter(([, v]) => v!.path !== deleted && !v!.path.startsWith(`${deleted}/`))
          ),
        ])
      )
    );
  }, []);

  const openName = (section: Workspace) =>
    (activeDoc && synced[activeDoc.id]?.[section]?.path.split('/').pop()) || '';

  const handleUndoStory = useCallback(() => {
    if (!activeDoc) return;
    const sec = activeDoc.activeStorySection;
    updateDoc(activeDoc.id, (doc) => {
      const stack = doc.storyUndo[sec];
      if (!stack.length) return doc;
      const prev = stack[stack.length - 1];
      return {
        ...doc,
        storySections: { ...doc.storySections, [sec]: prev },
        storyUndo: { ...doc.storyUndo, [sec]: stack.slice(0, -1) },
        storyRedo: {
          ...doc.storyRedo,
          [sec]: [...doc.storyRedo[sec].slice(-(MAX_UNDO - 1)), doc.storySections[sec]],
        },
        modified: true,
      };
    });
  }, [activeDoc, updateDoc]);

  const handleRedoStory = useCallback(() => {
    if (!activeDoc) return;
    const sec = activeDoc.activeStorySection;
    updateDoc(activeDoc.id, (doc) => {
      const stack = doc.storyRedo[sec];
      if (!stack.length) return doc;
      const next = stack[stack.length - 1];
      return {
        ...doc,
        storySections: { ...doc.storySections, [sec]: next },
        storyRedo: { ...doc.storyRedo, [sec]: stack.slice(0, -1) },
        storyUndo: {
          ...doc.storyUndo,
          [sec]: [...doc.storyUndo[sec].slice(-(MAX_UNDO - 1)), doc.storySections[sec]],
        },
        modified: true,
      };
    });
  }, [activeDoc, updateDoc]);

  const handleApplyHighlight = useCallback(
    (start: number, end: number) => {
      if (!activeDoc || end <= start) return;
      updateDoc(activeDoc.id, (doc) => {
        const nextRanges = mergeRanges([
          ...doc.highlights.ranges,
          { category: doc.activeHighlight, start, end },
        ]);
        return {
          ...doc,
          highlights: { ...doc.highlights, ranges: nextRanges },
          modified: true,
        };
      });
    },
    [activeDoc, updateDoc]
  );

  const handleClearHighlight = useCallback(
    (start: number, end: number) => {
      if (!activeDoc || end <= start) return;
      updateDoc(activeDoc.id, (doc) => {
        const trimmed: HighlightRange[] = [];
        for (const r of doc.highlights.ranges) {
          if (r.end <= start || r.start >= end) {
            trimmed.push(r);
          } else {
            if (r.start < start) trimmed.push({ ...r, end: start });
            if (r.end > end) trimmed.push({ ...r, start: end });
          }
        }
        return {
          ...doc,
          highlights: { ...doc.highlights, ranges: trimmed },
          modified: true,
        };
      });
    },
    [activeDoc, updateDoc]
  );

  // Arrastrar una tarjeta varias posiciones: una sola edición (un solo «Deshacer»)
  // «Numerar»: actos y secuencias según su orden actual (un solo «Deshacer»)
  const handleRenumberOutline = useCallback(() => {
    if (!activeDoc) return;
    const edits = renumberEdits(activeDoc.content, parsed.outline);
    if (!edits.length) {
      notify('La numeración ya está al día');
      return;
    }
    let content = activeDoc.content;
    let ranges = activeDoc.highlights.ranges;
    // De atrás hacia delante, para que las posiciones anteriores no cambien
    for (const e of [...edits].sort((a, b) => b.start - a.start)) {
      content = content.slice(0, e.start) + e.text + content.slice(e.end);
      const delta = e.text.length - (e.end - e.start);
      ranges = ranges.map((r) => ({
        ...r,
        start: r.start >= e.end ? r.start + delta : r.start,
        end: r.end >= e.end ? r.end + delta : r.end > e.start ? Math.min(r.end, e.start + e.text.length) : r.end,
      }));
    }
    updateDoc(activeDoc.id, (doc) => ({
      ...doc,
      content,
      highlights: { ...doc.highlights, ranges },
      undoStack: [...doc.undoStack.slice(-(MAX_UNDO - 1)), doc.content],
      redoStack: [],
      modified: true,
    }));
    notify(edits.length === 1 ? 'Se ha renumerado 1 encabezado' : `Se han renumerado ${edits.length} encabezados`);
  }, [activeDoc, parsed.outline, updateDoc, notify]);

  const handleReorderOutlineItem = useCallback(
    (index: number, steps: number) => {
      if (!activeDoc || steps === 0) return;
      const outlineOf = (text: string) => extractOutline(text, classify(text));
      const dir = steps < 0 ? -1 : 1;
      let content = activeDoc.content;
      let ranges = activeDoc.highlights.ranges;
      let idx = index;
      for (let k = 0; k < Math.abs(steps); k++) {
        const spans = moveOutlineSpans(content, outlineOf(content), idx, dir);
        if (!spans) break;
        const [a0, a1, b0, b1] = spans;
        content = content.slice(0, a0) + content.slice(b0, b1) + content.slice(a0, a1) + content.slice(b1);
        ranges = remapRangesAfterSwap(ranges, spans);
        const start = dir < 0 ? a0 : a0 + (b1 - b0);
        idx = outlineOf(content).findIndex((o) => o.offset === start);
        if (idx < 0) break;
      }
      if (content === activeDoc.content) return;
      updateDoc(activeDoc.id, (doc) => ({
        ...doc,
        content,
        highlights: { ...doc.highlights, ranges },
        undoStack: [...doc.undoStack.slice(-(MAX_UNDO - 1)), doc.content],
        redoStack: [],
        modified: true,
      }));
    },
    [activeDoc, updateDoc]
  );

  const handleJumpToTerm = useCallback(
    (term: string) => {
      if (!activeDoc) return;
      const key = `${activeDoc.id}:${term}`;
      const from = jumpCursorRef.current[key] ?? 0;
      const found = findOccurrence(activeDoc.content, term, from);
      if (!found) return;
      const [start, length] = found;
      jumpCursorRef.current[key] = start + length;
      updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: 'script', highlightFilter: null }));
      setScriptJump({ start, end: start + length, token: Date.now() });
    },
    [activeDoc, updateDoc]
  );

  const handleSearchJump = useCallback(
    (match: SearchMatch) => {
      if (!activeDoc) return;
      if (match.source === 'Guion') {
        updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: 'script', highlightFilter: null }));
        setScriptJump({ start: match.start, end: match.end, token: Date.now() });
      } else {
        updateDoc(activeDoc.id, (d) => ({
          ...d,
          viewMode: 'story',
          activeStorySection: match.source as StorySectionKey,
        }));
        setStoryJump({ start: match.start, end: match.end, token: Date.now() });
      }
    },
    [activeDoc, updateDoc]
  );

  const handleExportStory = useCallback(async () => {
    if (!activeDoc) return;
    try {
      const fileName = await exportStoryWord(serializeProject(activeDoc));
      flashSavedCheck();
      notify(t.toasts.storyExported(fileName));
    } catch (err) {
      notify(err instanceof Error ? err.message : t.toasts.storyExportFailed);
    }
  }, [activeDoc, flashSavedCheck, notify, t.toasts.storyExported, t.toasts.storyExportFailed]);

  const handleMenuAction = useCallback(
    (actionId: string) => {
      switch (actionId) {
        case 'home':
          setActiveTabId('home');
          break;
        case 'new':
          handleNewProject();
          break;
        case 'open':
          handleOpenFileTrigger();
          break;
        case 'edit-title':
          if (activeDoc) {
            requestAnimationFrame(() => titleInputRef.current?.focus());
          }
          break;
        case 'metadata':
          if (activeDoc) setModal({ type: 'metadata' });
          break;
        case 'close-tab':
          if (activeDoc) handleCloseDoc(activeDoc.id);
          break;
        case 'save':
          if (activeDoc) handleSaveDoc(activeDoc, false);
          break;
        case 'save-as':
          if (activeDoc) handleSaveDoc(activeDoc, true);
          break;
        case 'export-project':
          if (activeDoc) setModal({ type: 'export-complete', project: serializeProject(activeDoc) });
          break;
        case 'export-script':
          if (activeDoc) setModal({ type: 'export-script', project: serializeProject(activeDoc) });
          break;
        case 'export-story':
          if (activeDoc) void handleExportStory();
          break;
        case 'view-script':
          if (activeDoc) updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: 'script' }));
          break;
        case 'view-story':
          if (activeDoc) updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: 'story' }));
          break;
        case 'find-replace':
          if (activeDoc && activeDoc.viewMode === 'script') setModal({ type: 'find-replace' });
          break;
        case 'spellcheck':
          setModal({ type: 'spellcheck' });
          break;
        case 'shortcuts':
          setModal({ type: 'shortcuts' });
          break;
        case 'update':
          setModal({ type: 'update' });
          break;
        case 'about':
          setModal({ type: 'about' });
          break;
        case 'lan-sync':
          setLanSyncOpen(true);
          break;
        default:
          break;
      }
    },
    [
      activeDoc,
      handleNewProject,
      handleOpenFileTrigger,
      handleCloseDoc,
      handleSaveDoc,
      handleExportStory,
      updateDoc,
    ]
  );

  // Global keyboard shortcuts respecting custom bindings
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (modal.type !== 'none') return;

      const check = (id: string) => eventMatchesAccel(e, shortcuts[id] ?? '');

      if (check('new')) {
        e.preventDefault();
        handleNewProject();
      } else if (check('open')) {
        e.preventDefault();
        handleOpenFileTrigger();
      } else if (check('home')) {
        e.preventDefault();
        setActiveTabId('home');
      } else if (check('save') && activeDoc) {
        e.preventDefault();
        handleSaveDoc(activeDoc, false);
      } else if (check('save-as') && activeDoc) {
        e.preventDefault();
        handleSaveDoc(activeDoc, true);
      } else if (check('export') && activeDoc) {
        e.preventDefault();
        setModal({ type: 'export-script', project: serializeProject(activeDoc) });
      } else if (check('export-story') && activeDoc) {
        e.preventDefault();
        void handleExportStory();
      } else if (check('close-tab') && activeDoc) {
        e.preventDefault();
        handleCloseDoc(activeDoc.id);
      } else if (check('edit-title') && activeDoc) {
        e.preventDefault();
        titleInputRef.current?.focus();
      } else if (check('view-script') && activeDoc) {
        e.preventDefault();
        updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: 'script' }));
      } else if (check('view-story') && activeDoc) {
        e.preventDefault();
        updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: 'story' }));
      } else if (check('find-replace') && activeDoc && activeDoc.viewMode === 'script') {
        e.preventDefault();
        setModal({ type: 'find-replace' });
      } else if (check('highlight-apply') && activeDoc && activeDoc.viewMode === 'script') {
        const sel = window.getSelection()?.toString();
        const ta = document.activeElement as HTMLTextAreaElement | null;
        if (ta && ta.tagName === 'TEXTAREA' && ta.selectionEnd > ta.selectionStart) {
          e.preventDefault();
          handleApplyHighlight(ta.selectionStart, ta.selectionEnd);
        } else if (!sel) {
          notify(t.editor.selectTextToHighlight);
        }
      } else if (check('highlight-clear') && activeDoc && activeDoc.viewMode === 'script') {
        const ta = document.activeElement as HTMLTextAreaElement | null;
        if (ta && ta.tagName === 'TEXTAREA' && ta.selectionEnd > ta.selectionStart) {
          e.preventDefault();
          handleClearHighlight(ta.selectionStart, ta.selectionEnd);
        }
      } else if (check('highlight-show-all') && activeDoc) {
        e.preventDefault();
        updateDoc(activeDoc.id, (d) => ({ ...d, highlightFilter: null }));
      } else if (activeDoc) {
        const catNames = Object.keys(activeDoc.highlights.categories);
        for (let i = 1; i <= 4; i++) {
          if (check(`highlight-filter-${i}`) && catNames[i - 1]) {
            e.preventDefault();
            updateDoc(activeDoc.id, (d) => ({
              ...d,
              highlightFilter: catNames[i - 1],
              viewMode: 'script',
            }));
            break;
          }
        }
      }
    };

    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [
    modal.type,
    shortcuts,
    activeDoc,
    handleNewProject,
    handleOpenFileTrigger,
    handleSaveDoc,
    handleExportStory,
    handleCloseDoc,
    handleApplyHighlight,
    handleClearHighlight,
    updateDoc,
    notify,
    t.editor.selectTextToHighlight,
  ]);

  const unsavedDoc =
    modal.type === 'unsaved' ? docs.find((d) => d.id === modal.docId) ?? null : null;

  return (
    <I18nProvider lang={uiLang} setLang={handleChangeUILang}>
    <div
      className={`${activeDoc ? '' : 'gs-ambient-bg '}h-screen w-screen flex flex-col overflow-hidden text-[var(--gs-text)]`}
      style={{ backgroundColor: isDark ? '#151619' : '#ebe9e4' }}
    >
      {/* Hidden local file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".guion,.json,.fountain,.txt,.fdx"
        onChange={handleFileChosen}
        className="hidden"
      />

      <TopBar
        activeDoc={activeDoc}
        sidebarVisible={sidebarVisible}
        onToggleSidebar={() => setSidebarVisible((v) => !v)}
        onChangeViewMode={(mode: ViewMode) => {
          if (activeDoc) updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: mode }));
        }}
        onChangeTitle={(next) => {
          if (activeDoc) {
            updateDoc(activeDoc.id, (d) => ({ ...d, projectTitle: next, modified: true }));
          }
        }}
        titleInputRef={titleInputRef}
        openPopover={openPopover}
        onSetPopover={setOpenPopover}
        paperName={paperName}
        onSelectPaper={(name) => {
          setPaperName(name);
          savePaperPreset(name);
        }}
        zoom={zoom}
        onChangeZoom={(next) => {
          setZoom(next);
          saveZoom(next);
        }}

        themePref={themePref}
        onChangeTheme={(pref) => {
          setThemePref(pref);
          saveThemePreference(pref);
        }}
        onNewProject={handleNewProject}
        onSave={() => {
          if (activeDoc) handleSaveDoc(activeDoc, false);
        }}
        savedCheck={savedCheck}
        onMenuAction={handleMenuAction}
        onSearchJump={handleSearchJump}
      />

      <TabStrip
        docs={docs}
        activeTabId={activeTabId}
        onSelectHome={() => setActiveTabId('home')}
        onSelectDoc={setActiveTabId}
        onCloseDoc={handleCloseDoc}
      />

      <main
        className="flex-1 min-h-0 flex overflow-hidden transition-opacity duration-150"
        data-veiled={workspaceVeiled || undefined}
      >
        {!activeDoc ? (
          <div key="view-home" className="gs-view-swap flex-1 min-w-0 flex overflow-hidden">
            <HomeView
              recents={recents}
              selectedRecentId={selectedRecentId}
              onSelectRecent={setSelectedRecentId}
              onNewProject={handleNewProject}
              onOpenFile={handleOpenFileTrigger}
              onOpenRecent={handleOpenRecent}
              onRemoveRecent={handleRemoveRecent}
              onExportRecentComplete={(entry) =>
                setModal({ type: 'export-complete', project: entry.project })
              }
              onExportRecentPartial={(entry) =>
                setModal({ type: 'export-partial', project: entry.project })
              }
              localNative={localNative}
              localDocsRoots={localDocsRoots}
              localProjects={localProjects}
              onOpenLocalProject={(item, sourceEl) => void handleOpenLocalProject(item, sourceEl)}
              onRefreshLocal={() => void scanLocalFiles()}
            />
          </div>
        ) : activeDoc.viewMode === 'script' ? (
          <div
            key={`view-script-${activeDoc.id}`}
            className="gs-view-swap flex-1 min-w-0 flex overflow-hidden"
          >
            <div
              className="gs-sidebar-shell h-full min-h-0"
              data-open={sidebarVisible ? 'true' : 'false'}
            >
              <StructurePanel
                text={activeDoc.content}
                outline={parsed.outline}
                characters={parsed.characters}
                locations={parsed.locations}
                onSceneActivate={(line) =>
                  setScriptJump({ start: 0, end: 0, line, token: Date.now() })
                }
                onReorderOutlineItem={handleReorderOutlineItem}
                onRenumber={handleRenumberOutline}
                onJumpToTerm={handleJumpToTerm}
              />
            </div>
            <ScriptEditor
              text={activeDoc.content}
              highlights={activeDoc.highlights}
              activeHighlight={activeDoc.activeHighlight}
              highlightFilter={activeDoc.highlightFilter}
              characters={parsed.characters}
              locations={parsed.locations}
              canUndo={activeDoc.undoStack.length > 0}
              canRedo={activeDoc.redoStack.length > 0}
              zoom={zoom}
              paper={paper}
              isDarkPaper={isDarkPaper}
              spellEnabled={spellEnabled}
              spellLang={spellLang}
              spellExtraLangs={spellExtraLangs}
              spellIgnoreCharacters={spellIgnoreCharacters}
              spellReady={spellReady}
              spellLoading={spellLoading}
              spellVersion={spellVersion}
              personalWords={personalWords}
              ignoredWords={ignoredWords}
              onIgnoreWord={(word) => {
                setIgnoredWords((prev) => {
                  const next = new Set(prev);
                  next.add(word.toLowerCase());
                  return next;
                });
                notify(t.toasts.wordIgnored(word));
              }}
              onAddPersonalWord={(word) => {
                const current = loadPersonalDictionary(spellLang);
                savePersonalDictionary(spellLang, [...current, word]);
                setSpellVersion((v) => v + 1);
                notify(t.toasts.wordAdded(word));
              }}
              onOpenSpellcheck={() => setModal({ type: 'spellcheck' })}
              pendingJump={scriptJump}
              onJumpConsumed={() => setScriptJump(null)}
              onChangeText={handleChangeScriptText}
              openFileName={openName('Guion')}
              onSaveVersion={() => void saveVersion(activeDoc, 'Guion')}
              onUndo={handleUndoScript}
              onRedo={handleRedoScript}
              onChangeActiveHighlight={(cat) =>
                updateDoc(activeDoc.id, (d) => ({ ...d, activeHighlight: cat }))
              }
              onApplyHighlight={handleApplyHighlight}
              onClearHighlight={handleClearHighlight}
              onSetHighlightFilter={(cat) =>
                updateDoc(activeDoc.id, (d) => ({ ...d, highlightFilter: cat }))
              }
              onOpenManageHighlights={() => setModal({ type: 'highlights' })}
              onNotify={notify}
            />
            {/* La Carpeta madre también desde Guion (recogida al principio) */}
            <MotherFolder
              key={`guion-${activeDoc.projectTitle}`}
              project={activeDoc.projectTitle}
              initiallyOpen={false}
              metadata={activeDoc.metadata}
              onOpenFile={(path) => void openFolderFile(path)}
              onRenamed={handleRenamedFile}
              onReordered={handleReorderedFiles}
              onDeleted={handleDeletedFile}
              onApplyMetadata={(metadata) => updateDoc(activeDoc.id, (d) => ({ ...d, metadata, modified: true }))}
            />
          </div>
        ) : activeDoc.viewMode === 'refs' ? (
          <div
            key={`view-refs-${activeDoc.id}`}
            className="gs-view-swap flex-1 min-w-0 flex overflow-hidden"
          >
            <ReferencesWorkspace
              projectTitle={activeDoc.projectTitle}
              sidebarVisible={sidebarVisible}
              folder={{
                metadata: activeDoc.metadata,
                onOpenFile: (path) => void openFolderFile(path),
                onRenamed: handleRenamedFile,
                onReordered: handleReorderedFiles,
                onDeleted: handleDeletedFile,
                onApplyMetadata: (metadata) =>
                  updateDoc(activeDoc.id, (d) => ({ ...d, metadata, modified: true })),
              }}
            />
          </div>
        ) : (
          <div
            key={`view-story-${activeDoc.id}`}
            className="gs-view-swap flex-1 min-w-0 flex overflow-hidden"
          >
            <StoryWorkspace
              projectTitle={activeDoc.projectTitle}
              openFileName={openName(activeDoc.activeStorySection)}
              onSaveVersion={() => void saveVersion(activeDoc, activeDoc.activeStorySection)}
              folder={{
                metadata: activeDoc.metadata,
                onOpenFile: (path) => void openFolderFile(path),
                onRenamed: handleRenamedFile,
                onReordered: handleReorderedFiles,
                onDeleted: handleDeletedFile,
                onApplyMetadata: (metadata) =>
                  updateDoc(activeDoc.id, (d) => ({ ...d, metadata, modified: true })),
              }}
              sections={activeDoc.storySections}
              activeSection={activeDoc.activeStorySection}
              sidebarVisible={sidebarVisible}
              canUndo={activeDoc.storyUndo[activeDoc.activeStorySection].length > 0}
              canRedo={activeDoc.storyRedo[activeDoc.activeStorySection].length > 0}
              zoom={zoom}
              paper={paper}
              characters={parsed.characters}
              spellEnabled={spellEnabled}
              spellLang={spellLang}
              spellExtraLangs={spellExtraLangs}
              spellIgnoreCharacters={spellIgnoreCharacters}
              spellReady={spellReady}
              spellLoading={spellLoading}
              spellVersion={spellVersion}
              personalWords={personalWords}
              ignoredWords={ignoredWords}
              onIgnoreWord={(word) => {
                setIgnoredWords((prev) => {
                  const next = new Set(prev);
                  next.add(word.toLowerCase());
                  return next;
                });
                notify(t.toasts.wordIgnored(word));
              }}
              onAddPersonalWord={(word) => {
                const current = loadPersonalDictionary(spellLang);
                savePersonalDictionary(spellLang, [...current, word]);
                setSpellVersion((v) => v + 1);
                notify(t.toasts.wordAdded(word));
              }}
              onOpenSpellcheck={() => setModal({ type: 'spellcheck' })}
              pendingJump={storyJump}
              onJumpConsumed={() => setStoryJump(null)}
              onSelectSection={(sec) =>
                updateDoc(activeDoc.id, (d) => ({ ...d, activeStorySection: sec }))
              }
              onChangeSectionText={handleChangeStoryText}
              onUndo={handleUndoStory}
              onRedo={handleRedoStory}
              onExportWord={() => void handleExportStory()}
            />
          </div>
        )}
      </main>

      {/* Modals */}
      {modal.type === 'metadata' && activeDoc && (
        <MetadataModal
          metadata={activeDoc.metadata}
          onSave={(next: ProjectMetadata) =>
            updateDoc(activeDoc.id, (d) => ({ ...d, metadata: next, modified: true }))
          }
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'find-replace' && activeDoc && (
        <FindReplaceModal
          text={activeDoc.content}
          ranges={activeDoc.highlights.ranges}
          onSelectMatch={(start, end) =>
            setScriptJump({ start, end, token: Date.now() })
          }
          onReplace={(nextText, nextRanges) =>
            updateDoc(activeDoc.id, (d) => ({
              ...d,
              content: nextText,
              highlights: { ...d.highlights, ranges: nextRanges },
              undoStack: [...d.undoStack.slice(-(MAX_UNDO - 1)), d.content],
              redoStack: [],
              modified: true,
            }))
          }
          onNotify={notify}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'highlights' && activeDoc && (
        <HighlightCategoriesModal
          categories={activeDoc.highlights.categories}
          ranges={activeDoc.highlights.ranges}
          onSave={(nextCats: HighlightCategories, nextRanges: HighlightRange[]) =>
            updateDoc(activeDoc.id, (d) => {
              const keys = Object.keys(nextCats);
              return {
                ...d,
                highlights: { categories: nextCats, ranges: nextRanges },
                activeHighlight: d.activeHighlight in nextCats ? d.activeHighlight : keys[0],
                highlightFilter:
                  d.highlightFilter && d.highlightFilter in nextCats ? d.highlightFilter : null,
                modified: true,
              };
            })
          }
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'export-script' && (
        <ExportScriptModal
          project={modal.project}
          onDone={(fileName) => {
            flashSavedCheck();
            notify(t.toasts.scriptExported(fileName));
          }}
          onError={(msg) => notify(msg)}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'export-partial' && (
        <ExportPartialModal
          project={modal.project}
          onDone={(fileName) => {
            flashSavedCheck();
            notify(t.toasts.sectionExported(fileName));
          }}
          onError={(msg) => notify(msg)}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'export-complete' && (
        <ExportCompleteModal
          project={modal.project}
          onDone={(fileName) => {
            flashSavedCheck();
            notify(t.toasts.zipExported(fileName));
          }}
          onError={(msg) => notify(msg)}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'spellcheck' && (
        <SpellcheckModal
          enabled={spellEnabled}
          lang={spellLang}
          extraLangs={spellExtraLangs}
          ignoreCharacters={spellIgnoreCharacters}
          onToggleEnabled={(next) => {
            setSpellEnabled(next);
            saveSpellEnabled(next);
          }}
          onChangeLang={(next) => {
            setSpellLang(next);
            saveSpellLanguage(next);
          }}
          onChangeExtraLangs={(next) => {
            setSpellExtraLangs(next);
            saveSpellExtraLanguages(next);
          }}
          onToggleIgnoreCharacters={(next) => {
            setSpellIgnoreCharacters(next);
            saveSpellIgnoreCharacters(next);
          }}
          onDictionaryChanged={() => setSpellVersion((v) => v + 1)}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'shortcuts' && (
        <ShortcutsModal
          shortcuts={shortcuts}
          onSave={(next) => {
            setShortcuts(next);
            saveShortcuts(next);
            notify(t.toasts.shortcutsUpdated);
          }}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'recovery' && recoveryEntries.length > 0 && (
        <RecoveryModal
          entries={recoveryEntries}
          onRecover={(entry, sourceEl) => {
            const origin = captureEnvelopeOrigin(sourceEl, entry.title || t.common.untitled);
            const doc = createDocFromProject(entry.project, {
              fileName: entry.baseFile || null,
              modified: true,
              autosaveId: entry.id,
            });
            launchEnvelope({
              origin,
              title: doc.projectTitle || entry.title,
              content: doc.content,
              ready: true,
            });
            setDocs((prev) => [...prev, doc]);
            setActiveTabId(doc.id);
            setModal({ type: 'none' });
            notify(t.toasts.recovered(entry.title));
          }}
          onDiscard={(id) => {
            removeRecoverySession(id);
            const next = recoveryEntries.filter((e) => e.id !== id);
            setRecoveryEntries(next);
            if (next.length === 0) setModal({ type: 'none' });
          }}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'unsaved' && unsavedDoc && (
        <UnsavedChangesModal
          title={modal.title}
          onSave={() => {
            handleSaveDoc(unsavedDoc, false);
            actuallyCloseDoc(unsavedDoc.id);
            setModal({ type: 'none' });
          }}
          onDiscard={() => {
            actuallyCloseDoc(unsavedDoc.id);
            setModal({ type: 'none' });
          }}
          onCancel={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'about' && <AboutModal onClose={() => setModal({ type: 'none' })} />}
      {modal.type === 'update' && <UpdateModal onClose={() => setModal({ type: 'none' })} />}
      {modal.type === 'quit-unsaved' && (
        <QuitUnsavedModal
          titles={docs.filter((d) => d.modified).map((d) => d.projectTitle || d.fileName || t.common.untitled)}
          onSaveAll={async () => {
            let allDirect = true;
            for (const d of docsRef.current.filter((x) => x.modified)) {
              if (!(await handleSaveDoc(d))) allDirect = false;
            }
            setModal({ type: 'none' });
            if (allDirect) goodbye();
            else {
              postToLauncher('close-cancel');
              notify(t.quit.finishSaving, { duration: 7000 });
            }
          }}
          onDiscard={() => {
            for (const d of docsRef.current) if (d.modified) removeRecoverySession(d.autosaveId);
            setModal({ type: 'none' });
            goodbye();
          }}
          onCancel={() => {
            setModal({ type: 'none' });
            postToLauncher('close-cancel');
          }}
        />
      )}
      {lanSyncOpen && (
        <LanSyncDialog
          project={activeDoc?.projectTitle ?? ''}
          anchor={document.querySelector<HTMLElement>('button[aria-label="' + t.topBar.menuTooltip + '"]')}
          onClose={() => setLanSyncOpen(false)}
        />
      )}

      {modal.type === 'templates' && (
        <TemplatesModal
          onSelect={handleCreateFromTemplate}
          onClose={() => setModal({ type: 'none' })}
        />
      )}

      {envelopeLaunch && (
        <EnvelopeTransition
          key={envelopeLaunch.id}
          launch={envelopeLaunch}
          onRevealWorkspace={() => setWorkspaceVeiled(false)}
          onComplete={() => setEnvelopeLaunch(null)}
        />
      )}

      <AppSplash />

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
    </I18nProvider>
  );
}
