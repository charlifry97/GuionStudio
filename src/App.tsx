import { folderRequest, fromBase64, toBase64 } from './lib/folderBridge';
import { MARKED_EXTS, marksToHighlights, readDocument } from './lib/importers';
import { buildWorkspaceFile, sectionForPath, type Workspace } from './lib/exporters';
import { isSmallChange } from './lib/similarity';
import { createDocFromProject, createDocFromTemplate, makeId } from './lib/documents';
import { rememberTitle, saveBackup, titlesOf } from './lib/backups';
import { current, adopt, decide, decideAll, redoStory, undoMerge, undoStory, type Choice } from './lib/decisions';
import { hashOf } from './lib/hash';
import { loadIdentity } from './lib/lanBase';
import { mergeProjects, sameProject, sameText, type MergeResult } from './lib/merge';
import {
  backupOriginal,
  findLostCards,
  currentTurn,
  isLinked,
  linkExisting,
  isProjectPath,
  joinOpened,
  readProject,
  knownRaw,
  openProjects,
  projectFileName,
  recoverCards,
  rememberProjectFile,
  writeProjectFile,
} from './lib/projectFile';
import { hasUserWork } from './lib/sceneCards';
// Aparte de la primera línea: es el punto de apoyo de los parches de Android y Apple
import { foldersBridge } from './lib/folderBridge';
import { MAX_UNDO, applyScriptEdit, redoScript, reorderScene, replaceMany, undoScript } from './lib/scriptEdits';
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
import { PAPER_PRESETS } from './lib/constants';
import type { ScriptTemplate } from './lib/scriptTemplates';
import { workFiles } from './lib/templateDocs';
import {
  classify,
  extractCharacters,
  extractLocations,
  extractOutline,
  findOccurrence,
  mergeRanges,
  renumberEdits,
  staleNumbers,
  safeFileStem,
} from './lib/parser';
import { exportStoryWord, triggerDownload } from './lib/exporters';
import { modelList, rolesOf } from './lib/actants';
import { charactersOf, cleanName, personAt, readCharacters, sceneAt } from './lib/characters';
import { CharacterBox, type Anchor } from './components/CharacterBox';
import { CharactersWorkspace, type PeopleView } from './components/CharactersWorkspace';
import { loadDictionaries, setActiveLanguages } from './lib/spellEngine';
import { I18nProvider } from './contexts/I18nContext';
import { UI_DICT, UI_LANGUAGES } from './lib/i18n';
import {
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
  plainProject,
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
  hasWork,
} from './lib/storage';
import { applyStructureWidth } from './components/PanelResizer';
import { BoardWorkspace } from './components/BoardWorkspace';
import { ReferencesWorkspace } from './components/ReferencesWorkspace';
import { BackupsDialog } from './components/BackupsDialog';
import { MergeDialog, PendingBanner } from './components/MergeDialog';
import { LanSyncDialog } from './components/LanSyncDialog';
import { MotherFolder } from './components/MotherFolder';
import { COPY, PackDialog, canChoosePlace, ReturnDialog, UnpackDialog } from './components/ReviewDialogs';
import { ReviewActions } from './components/ReviewActions';
import { WifiDialog, type ToSend } from './components/WifiDialog';
import { dropReceived } from './lib/wifi';
import { LinksDialog } from './components/LinkDialogs';
import { CollaboratorDialog } from './components/CollaboratorDialog';
import { collectReturns, loadLinks, markTaken, openedLink, rememberOpened, type OpenLink, type Returned } from './lib/mailbox';
import { ReviewView } from './components/ReviewView';
import { btnPrimary, btnSecondary } from './components/Modals';
import { loadMyName } from './lib/collaborators';
import { DEVICE_SIGN, DeviceSignDialog } from './components/DeviceSignDialog';
import { InboxDialog } from './components/InboxDialog';
import { ProfileDialog } from './components/ProfileDialog';
import { PROFILE_DICT } from './lib/i18nProfile';
import { checkInbox, finishLetter } from './lib/inbox';
import type { Letter } from './lib/post';
import { askLater, askedLater, fileVerdict, loadProfile, myself, penName, publishIfNeeded, signOwn, useMyself, useProfileState } from './lib/profile';
import { showNumber, type Verdict } from './lib/writerId';
import { rememberWriter } from './lib/writersBook';
import { findSpot, readComments } from './lib/comments';
import { REVIEW_DICT } from './lib/i18nReview';
import { PACK_EXT, adoptReturn, importReturn, openPack, placesFor, readPack, reviewingOf, signReview, waitingOf, type ReturnPack, type SendPack } from './lib/review';

// Ancho guardado del panel de estructura, antes del primer dibujo
applyStructureWidth();
import type {
  GuionProjectFile,
  Decision,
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
  | { type: 'backups'; titles: string[] }
  | { type: 'merge'; docId: string }
  | { type: 'quit-unsaved' }
  | { type: 'pack'; docId: string }
  | { type: 'give-back'; docId: string }
  | { type: 'unpack'; raw: string; link?: OpenLink; returned?: Returned; /** De los guardados al llegar por wifi */ received?: string; /** Del buzón del número de escritor */ letter?: Letter }
  | { type: 'links' }
  | { type: 'inbox' }
  | { type: 'device-sign' }
  | { type: 'profile'; first?: boolean }
  | { type: 'collaborator' }
  | { type: 'wifi'; me: string; sending: ToSend | null; join?: boolean }
  | { type: 'templates' };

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
  const openMerge = useCallback((docId: string) => {
    setLanSyncOpen(false); // taparía la ventana de elegir
    setModal({ type: 'merge', docId });
  }, []);
  const [themePref, setThemePref] = useState<ThemePreference>(() => loadThemePreference());
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );
  const [uiLang, setUiLang] = useState<UILanguage>(() => loadUILanguage());
  const t = UI_DICT[uiLang];
  const rt = REVIEW_DICT[uiLang];
  const pt = PROFILE_DICT[uiLang];
  const own = useMyself();
  const profileState = useProfileState();
  /** La firma de cada archivo abierto, tal como estaba en disco */
  const signatures = useRef(new Map<string, Verdict>());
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
  const modalRef = useRef(modal);
  modalRef.current = modal;
  const [savedCheck, setSavedCheck] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [envelopeLaunch, setEnvelopeLaunch] = useState<EnvelopeLaunch | null>(null);
  const [workspaceVeiled, setWorkspaceVeiled] = useState(false);
  const openSourceRef = useRef<EnvelopeOrigin | null>(null);
  const [localNative, setLocalNative] = useState(false);
  const [localDocsRoots, setLocalDocsRoots] = useState<string[]>([]);
  /** Lo último leído o escrito en cada archivo abierto por su sitio */
  const onDisk = useRef(new Map<string, string>());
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
  /** Título que tenía el documento cuyo título se está escribiendo: las carpetas esperan a que termine */
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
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
  // Al escribir se ofrecen también los personajes creados que aún no hablan
  const names = useMemo(() => {
    const stored = activeDoc ? Object.values(readCharacters(activeDoc)).map((c) => cleanName(c.name)) : [];
    return stored.length ? [...new Set([...parsed.characters, ...stored])] : parsed.characters;
  }, [activeDoc, parsed.characters]);
  const peopleCount = useMemo(() => (activeDoc?.viewMode === 'story' ? charactersOf(activeDoc).length : 0), [activeDoc]);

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
        const project = serializeProject(doc);
        if (!hasWork(project)) continue;
        saveRecoverySession({
          id: doc.autosaveId,
          title: doc.projectTitle || doc.fileName || t.common.untitled,
          savedAt: Date.now(),
          baseFile: doc.fileName ?? '',
          project,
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

  // ── Personajes ──
  /** El cuadro de un personaje, junto a donde se abrió */
  const [person, setPerson] = useState<{ docId: string; id: string; anchor: Anchor | null; scene?: string } | null>(null);
  /** El apartado «Personajes» de Historia, si está abierto */
  const [people, setPeople] = useState<(PeopleView & { docId: string }) | null>(null);
  /** De quién se miran las escenas en el Tablero */
  const [boardFocus, setBoardFocus] = useState<{ docId: string; id: string } | null>(null);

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

  // ── Revisión con otras personas ──
  /** Proyecto propio que se está mirando con sus comentarios y propuestas */
  const [reviewDoc, setReviewDoc] = useState<string | null>(null);
  const [reviewJump, setReviewJump] = useState<{ start: number; token: number } | null>(null);
  const [hiddenReview, setHiddenReview] = useState<Record<string, string>>({});
  const openReview = useCallback((docId: string) => setReviewDoc(docId), []);
  const others = useMemo(() => (activeDoc ? reviewingOf(activeDoc) : null), [activeDoc?.extra]); // eslint-disable-line react-hooks/exhaustive-deps
  const inReview = Boolean(activeDoc && (others || reviewDoc === activeDoc.id));
  const inReviewRef = useRef(false);
  inReviewRef.current = inReview;
  const waiting = useMemo(() => (activeDoc && !others ? waitingOf(activeDoc, loadMyName() || activeDoc.metadata.guionista) : null), [activeDoc?.extra, others]); // eslint-disable-line react-hooks/exhaustive-deps

  const noted = useMemo(() => {
    if (!activeDoc?.extra.comments || inReview) return undefined;
    const spot = findSpot(activeDoc);
    return new Set(Object.values(readComments(activeDoc)).flatMap((c) => (c.done ? [] : (spot(c)?.start ?? []))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDoc?.content, activeDoc?.cards, activeDoc?.extra, inReview]);

  /** Lo recibido queda guardado en la carpeta elegida; después, Guardar escribe en ese mismo archivo */
  const keepReceived = async (doc: ProjectDocument) => {
    const project = serializeProject(doc);
    const text = JSON.stringify(project, null, 2);
    try {
      const { saved } = await folderRequest('', 'received-save', { name: doc.projectTitle, text });
      if (!saved) return;
      const name = saved.split(/[\\/]/).pop()!;
      onDisk.current.set(saved, text);
      setRecents(upsertRecentProject({ id: `recent-path-${saved}`, name, filePath: saved, title: doc.projectTitle, updatedAt: Date.now(), project }));
      updateDoc(doc.id, (d) => ({ ...d, fileName: name, filePath: saved, modified: !sameProject(serializeProject(d), project) }));
      notify(rt.place.saved(saved), { duration: 7000 });
    } catch (e) {
      notify(rt.place.failed(e instanceof Error ? e.message : String(e)), { duration: 12000 });
    }
  };
  const startReview = (pack: SendPack, me: string) => {
    setModal({ type: 'none' });
    // El mismo paquete otra vez: se sigue donde se dejó
    const open = docsRef.current.find((d) => reviewingOf(d)?.id === pack.id);
    if (open) return setActiveTabId(open.id);
    const saved = recents.find((e) => (e.project.reviewing as { id?: string } | undefined)?.id === pack.id);
    if (saved) return handleOpenRecent(saved);
    const doc = openPack(pack, me);
    if (pack.tampered) notify(pt.tampered, { duration: 12000 });
    if (pack.by) rememberWriter(pack.by);
    // Título aparte: ni su carpeta ni sus copias se confunden con las de un proyecto propio
    const title = `${doc.projectTitle || t.common.untitled} (${pack.from || rt.someone})`;
    const mine = { ...doc, projectTitle: title };
    setDocs((prev) => [...prev, mine]);
    setActiveTabId(doc.id);
    if (canChoosePlace()) void keepReceived(mine);
  };
  /** El proyecto ya abierto que corresponde a uno de Recientes, como lo decide handleOpenRecent */
  const openOf = (e: RecentProjectEntry) =>
    [...docsRef.current].reverse().find((d) => !reviewingOf(d) && ((e.filePath && d.filePath === e.filePath) || (e.name && d.fileName === e.name) || (e.title && d.projectTitle === e.title)));
  /** Los proyectos de este equipo a los que puede pertenecer una devolución: abiertos y en Recientes */
  const findReturned = (pack: ReturnPack) =>
    placesFor(
      [
        ...docsRef.current.map((doc) => ({ key: doc.id, detail: [doc.fileName, rt.back.opened].filter(Boolean).join(' · '), doc })),
        ...recents
          .filter((e) => !openOf(e))
          .map((e) => ({ key: `r:${e.id}:${e.name}`, detail: `${e.name} · ${new Date(e.updatedAt).toLocaleDateString(uiLang)}`, doc: { ...createDocFromProject(e.project), projectTitle: e.project.title || e.title } })),
      ],
      pack
    );
  const bringReturn = (pack: ReturnPack, key: string) => {
    setModal({ type: 'none' });
    const place = (id: string) => {
      updateDoc(id, (d) => importReturn(adoptReturn(d, pack), pack)?.doc ?? d);
      setActiveTabId(id);
      openReview(id);
      notify(rt.incorporated(pack.me || rt.someone));
    };
    if (key === COPY) {
      const doc = createDocFromProject(pack.base, { modified: true });
      setDocs((prev) => [...prev, doc]);
      window.setTimeout(() => place(doc.id), 0);
      return;
    }
    if (docsRef.current.some((d) => d.id === key)) return place(key);
    const entry = recents.find((e) => `r:${e.id}:${e.name}` === key);
    if (!entry) return;
    handleOpenRecent(entry);
    window.setTimeout(() => {
      const doc = openOf(entry);
      if (doc) place(doc.id);
    }, 0);
  };

  // Perfil: se lee al abrir y, si no hay, se ofrece una vez cuando no hay nada más en pantalla
  useEffect(() => {
    void loadProfile();
  }, []);
  // Desde Sincronización LAN, que se abre en dos sitios
  useEffect(() => {
    const open = () => setModal({ type: 'device-sign' });
    window.addEventListener(DEVICE_SIGN, open);
    return () => window.removeEventListener(DEVICE_SIGN, open);
  }, []);
  const offered = useRef(false);
  useEffect(() => {
    if (offered.current || profileState === 'loading' || modal.type !== 'none') return;
    if (profileState === 'ok' || activeTabId !== 'home' || (profileState === 'none' && askedLater())) return void (offered.current = true);
    const timer = window.setTimeout(() => {
      offered.current = true;
      setModal((m) => (m.type === 'none' ? { type: 'profile', first: true } : m));
    }, 900);
    return () => window.clearTimeout(timer);
  }, [profileState, modal.type, activeTabId]);
  useEffect(() => {
    if (profileState !== 'ok' || !myself()?.data.online) return;
    const timer = window.setTimeout(() => {
      void publishIfNeeded()
        .then(() => checkInbox())
        .then((list) => list.length && notify(pt.waiting(list.length), { actionLabel: pt.see, onAction: () => setModal({ type: 'inbox' }), duration: 20000 }))
        .catch((e) => console.info('No se ha podido mirar el buzón:', e));
    }, 3500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profileState]);

  /** Lo del buzón se borra de allí cuando ya está abierto aquí; quien lo manda queda en la agenda */
  const settle = (pack: SendPack | ReturnPack) => {
    if (modal.type !== 'unpack') return;
    if (modal.received) dropReceived(modal.received);
    // Por wifi se ha escrito el código de esa persona: su número queda comprobado
    if (pack.by) rememberWriter({ ...pack.by, ...(modal.received ? { confirmed: true } : {}) });
    if (modal.letter) void finishLetter(modal.letter.id).catch((e) => console.info('Sigue en el buzón:', e));
  };
  const readSignature = useCallback(
    async (docId: string, raw: string) => {
      const v = await fileVerdict(raw);
      signatures.current.set(docId, v);
      if (v.state === 'changed') notify(pt.changed, { duration: 10000 });
    },
    [notify, pt]
  );
  const signatureLine = (docId: string): string => {
    const v = signatures.current.get(docId);
    if (v?.state === 'changed') return pt.changed;
    if (v?.state !== 'ok') return own ? pt.unsigned : pt.unsignedNo;
    const day = new Date(v.by.at).toLocaleString(uiLang, { dateStyle: 'long', timeStyle: 'short' });
    return v.by.number === own?.me.number ? pt.mine(day) : pt.other(v.by.name, showNumber(v.by.number), day);
  };

  // Al abrir el programa se mira si ha vuelto alguna revisión; sin enlaces enviados no se usa internet
  useEffect(() => {
    if (!loadLinks().length) return;
    const timer = window.setTimeout(() => {
      void collectReturns().then(({ found: [first] }) => {
        if (!first) return;
        const link = loadLinks().find((l) => l.id === first.link);
        const pack = readPack(first.raw);
        notify(rt.link.found((pack && 'me' in pack && pack.me) || link?.to || rt.someone, link?.title ?? ''), {
          actionLabel: rt.see,
          onAction: () => setModal({ type: 'unpack', raw: first.raw, returned: first }),
          duration: 20000,
        });
      });
    }, 3000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fillFolderRef = useRef<(doc: ProjectDocument) => Promise<void>>(async () => {});
  const handleCreateFromTemplate = useCallback(
    (template: ScriptTemplate, sourceEl?: HTMLElement | null) => {
      const copy = t.modals.templates.items[template.id];
      const origin = captureEnvelopeOrigin(
        sourceEl,
        template.storyExample || copy.name
      );
      const blank = createDocFromTemplate(template);
      const mine = myself();
      const doc = mine && !blank.metadata.guionista ? { ...blank, metadata: { ...blank.metadata, guionista: penName(mine.data) } } : blank;
      launchEnvelope({
        origin,
        title: doc.projectTitle || copy.name,
        content: doc.content,
        ready: true,
      });
      setDocs((prev) => [...prev, doc]);
      setActiveTabId(doc.id);
      notify(t.toasts.templateOpened(copy.name, template.storyExample || undefined));
      if (doc.content) void fillFolderRef.current(doc);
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

  /** Abre una copia como proyecto aparte: sin archivo ni identificador, guardarla nunca pisa el otro */
  const openAsCopy = useCallback(
    (project: GuionProjectFile) => {
      const title = t.backups.copyTitle(project.title || t.common.untitled);
      const doc = createDocFromProject({ ...project, project_id: undefined, title });
      setDocs((prev) => [...prev, doc]);
      setActiveTabId(doc.id);
    },
    [t]
  );

  /** Si el proyecto ya está abierto va a su pestaña: dos pestañas del mismo se pisarían al guardar */
  const showIfOpen = useCallback(
    (project: GuionProjectFile, raw: string): boolean => {
      const open = docsRef.current.find((d) =>
        project.project_id ? d.projectId === project.project_id : d.original === raw
      );
      if (!open) return false;
      setActiveTabId(open.id);
      const name = open.projectTitle || t.common.untitled;
      const same =
        !project.project_id ||
        raw === knownRaw(open.projectId, open.projectTitle) ||
        plainProject(raw) === JSON.stringify(serializeProject(open), null, 2);
      if (same) notify(t.toasts.alreadyOpen(name));
      else
        notify(t.toasts.alreadyOpenOther(name), {
          actionLabel: t.toasts.openAsCopy,
          onAction: () => openAsCopy(project),
          duration: 12000,
        });
      return true;
    },
    [notify, openAsCopy, t]
  );

  const openFile = useCallback(
    async (file: File) => {
      // Un paquete para revisar se reconoce por lo que lleva dentro: el correo puede cambiarle el nombre
      const text = await file.text().catch(() => '');
      if (file.name.toLowerCase().endsWith(`.${PACK_EXT}`) || readPack(text)) {
        openSourceRef.current = null;
        setModal({ type: 'unpack', raw: text });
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
        if (isProject && showIfOpen(project, raw)) {
          setEnvelopeLaunch(null);
          setWorkspaceVeiled(false);
          return;
        }
        if (!project.title) {
          project.title = fallbackTitle;
        }
        const doc = createDocFromProject(project, {
          fileName: isProject ? file.name : null,
          importedFrom: isProject ? null : file.name,
          modified: false,
          raw: isProject ? raw : null,
        });
        if (isProject) void readSignature(doc.id, raw);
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
    [docs, launchEnvelope, notify, showIfOpen, t.toasts.alreadyOpen, t.toasts.readFileFailed]
  );
  const handleFileChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void openFile(file);
    else openSourceRef.current = null;
  };

  // Un paquete también se puede arrastrar hasta la ventana
  useEffect(() => {
    const isFile = (e: DragEvent) => Boolean(e.dataTransfer?.types.includes('Files'));
    const over = (e: DragEvent) => {
      if (isFile(e) && !(e.target as Element | null)?.closest?.('[data-drop]')) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      const file = [...(e.dataTransfer?.files ?? [])].find((f) => f.name.toLowerCase().endsWith(`.${PACK_EXT}`));
      if (e.defaultPrevented || !isFile(e)) return;
      // Sin esto, soltar cualquier archivo cambiaría la página del programa por ese archivo
      e.preventDefault();
      if (file) void openFile(file);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, [openFile]);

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
        if (isProject && showIfOpen(project, payload.raw)) {
          setEnvelopeLaunch(null);
          setWorkspaceVeiled(false);
          return;
        }
        if (!project.title) {
          project.title = payload.name.replace(/\.[^.]+$/, '');
        }
        const doc = createDocFromProject(project, {
          fileName: payload.name,
          filePath: isProject || payload.name.toLowerCase().endsWith('.fountain') ? payload.path : null,
          importedFrom: isProject ? null : payload.name,
          modified: false,
          raw: isProject ? payload.raw : null,
        });
        if (isProject) void readSignature(doc.id, payload.raw);
        if (isProject && isProjectPath(payload.path, doc.projectTitle))
          rememberProjectFile(doc.projectId, doc.projectTitle, payload.raw, true);
        onDisk.current.set(payload.path, payload.raw);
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
    [docs, launchEnvelope, notify, showIfOpen, t.toasts.alreadyOpen, t.toasts.readFileFailed]
  );

  /** Abiertos desde Recientes: su archivo de la Carpeta madre puede tener algo más nuevo */
  const fromRecents = useRef(new Set<string>());
  const recovered = useRef(new Set<string>());
  const joinFolderRef = useRef<() => Promise<void>>(async () => undefined);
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
      if (showIfOpen(entry.project, JSON.stringify(entry.project, null, 2))) return;
      const doc = createDocFromProject(entry.project, {
        fileName: entry.name || null,
        filePath: entry.filePath ?? null,
        modified: false,
        raw: JSON.stringify(entry.project, null, 2),
      });
      launchEnvelope({
        origin,
        title: doc.projectTitle || entry.title || entry.name,
        content: doc.content,
        ready: true,
      });
      if (entry.filePath) onDisk.current.set(entry.filePath, JSON.stringify(entry.project, null, 2));
      setDocs((prev) => [...prev, doc]);
      setActiveTabId(doc.id);
      fromRecents.current.add(doc.id);
      void joinFolderRef.current();
    },
    [docs, launchEnvelope, showIfOpen]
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

  // Avisos que podrían repetirse en cada revisión: el mismo, como mucho cada 10 minutos
  const warned = useRef<Record<string, number>>({});
  const mayWarn = (key: string, minutes = 10) => {
    if (Date.now() - (warned.current[key] ?? 0) < minutes * 60 * 1000) return false;
    warned.current[key] = Date.now();
    return true;
  };

  /** Copia del proyecto tal como estaba antes de la 4.0. Si no se puede hacer, se avisa y se sigue */
  const keepOriginal = useCallback(
    async (doc: ProjectDocument) => {
      if (doc.original === null) return;
      try {
        await backupOriginal(doc.projectTitle, doc.original);
        updateDoc(doc.id, (d) => ({ ...d, original: null }));
      } catch (e) {
        const reason = e instanceof Error ? e.message : String(e);
        if (mayWarn(`${doc.id}:original`)) notify(t.toasts.backupFailed(reason), { duration: 7000 });
      }
    },
    [updateDoc, notify, t.toasts]
  );

  // Proyectos en los que se ha elegido seguir sin las fichas que había
  const withoutCards = useRef(new Set<string>());
  const askLostCards = useCallback(
    (docId: string, previous: GuionProjectFile, message: string) => {
      const stillOpen = () => docsRef.current.some((d) => d.id === docId);
      notify(message, {
        actionLabel: t.toasts.cardsRecover,
        onAction: () => {
          if (!stillOpen()) return;
          updateDoc(docId, (d) => recoverCards(d, previous));
          notify(t.toasts.cardsRecovered);
        },
        secondaryLabel: t.toasts.cardsWithout,
        onSecondary: () => void withoutCards.current.add(docId),
        duration: 30000,
      });
    },
    [updateDoc, notify, t.toasts]
  );

  // Un proyecto sin identificador lo ha guardado una versión anterior: pudo perder sus fichas
  const cardsChecked = useRef(new Set<string>());
  useEffect(() => {
    for (const doc of docs) {
      if (doc.original === null || cardsChecked.current.has(doc.id)) continue;
      cardsChecked.current.add(doc.id);
      findLostCards(serializeProject(doc), doc.projectTitle)
        .then((previous) => previous && askLostCards(doc.id, previous, t.toasts.cardsLost))
        .catch((e) => console.info('No se pudieron mirar las copias:', e));
    }
  }, [docs, askLostCards, t.toasts]);

  const adoptMergeRef = useRef<(docId: string, sent: GuionProjectFile, result: MergeResult & { turn: number }) => Promise<void>>(async () => undefined);
  const saveProjectFileRef = useRef<(doc: ProjectDocument) => Promise<boolean>>(async () => false);
  const handleSaveDoc = useCallback(
    async (doc: ProjectDocument, forceRename = false) => {
      await keepOriginal(doc);
      const stem =
        safeFileStem(doc.projectTitle) ||
        safeFileStem((doc.fileName ?? '').replace(/\.[^.]+$/, '')) ||
        'proyecto';
      const targetName =
        forceRename || !doc.fileName ? `${stem}.guion` : doc.fileName;
      let project = serializeProject(doc);
      let jsonContent = JSON.stringify(await signOwn(project), null, 2);

      let savedDirectly = false;
      if (localNative && doc.filePath && !forceRename) {
        try {
          const { filePath } = doc;
          // El de la Carpeta madre lleva su propia cuenta de lo que ha llegado: que lo guarde él
          const handled = isProjectPath(filePath, doc.projectTitle) && (await saveProjectFileRef.current(doc));
          // Otro programa (Dropbox, otro equipo) ha podido cambiarlo desde que se abrió
          const reply = await fetch(`/api/local/file?path=${encodeURIComponent(filePath)}`, { cache: 'no-store' });
          const disk = reply.ok ? ((await reply.json()) as { raw: string }).raw : null;
          const written = disk !== null && handled && disk === knownRaw(doc.projectId, doc.projectTitle) ? readProject(disk, targetName) : null;
          if (written) project = written;
          const joined = disk === null || written ? null : joinOpened(onDisk.current.get(filePath), disk, project, targetName);
          // Ahora hay otra cosa en ese archivo: se pregunta dónde guardar, sin pisarla
          if (joined === 'other') throw new Error('other');
          if (joined && disk !== null) {
            await saveBackup(project.title, { kind: 'mezcla', from: loadIdentity().device || 'Este equipo', project }).catch((e) => console.info('Sin copia de la mezcla:', e));
            await adoptMergeRef.current(doc.id, project, { ...joined, turn: doc.mergeTurn ?? 0 });
            project = joined.project;
            jsonContent = JSON.stringify(await signOwn(project), null, 2);
          }
          const res = written ? { ok: true } : await fetch('/api/local/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: filePath, content: jsonContent }),
          });
          if (res.ok) {
            savedDirectly = true;
            onDisk.current.set(filePath, written ? disk! : jsonContent);
            if (!written && isProjectPath(filePath, doc.projectTitle))
              rememberProjectFile(doc.projectId, doc.projectTitle, jsonContent);
            void scanLocalFiles();
          }
        } catch (e) {
          savedDirectly = false;
          if (e instanceof Error && e.message === 'other') notify(t.toasts.fileChanged(targetName), { duration: 12000 });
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
      signatures.current.set(doc.id, await fileVerdict(jsonContent));
      removeRecoverySession(doc.autosaveId);
      setRecoveryEntries((prev) => prev.filter((e) => e.id !== doc.autosaveId));

      updateDoc(doc.id, (prev) => ({
        ...prev,
        fileName: targetName,
        // Se ha podido seguir escribiendo mientras se guardaba
        modified: !sameProject(serializeProject(prev), project),
      }));
      flashSavedCheck();
      notify(t.toasts.savedAs(targetName));
      // false: hizo falta el diálogo de guardar (no se debe cerrar el programa a mitad)
      return savedDirectly;
    },
    [localNative, scanLocalFiles, updateDoc, flashSavedCheck, notify, keepOriginal, t.toasts]
  );

  // Revisión de la Carpeta madre (definida más abajo): se hace al momento antes de cerrar
  const checkFolderFilesRef = useRef<(only?: ProjectDocument, opts?: { closing?: boolean; keepModified?: boolean }) => void>(
    () => {}
  );
  const actuallyCloseDoc = useCallback(
    (id: string, discard = false) => {
      const target = docs.find((d) => d.id === id);
      if (target) {
        checkFolderFilesRef.current(target, { closing: true, keepModified: !discard });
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
      updateDoc(activeDoc.id, (doc) => applyScriptEdit(doc, nextText, { pushUndo }));
    },
    [activeDoc, updateDoc]
  );

  const handleUndoScript = useCallback(() => {
    if (activeDoc) updateDoc(activeDoc.id, undoScript);
  }, [activeDoc, updateDoc]);

  const handleRedoScript = useCallback(() => {
    if (activeDoc) updateDoc(activeDoc.id, redoScript);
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
      opts: { update: boolean; quiet?: boolean; text?: string; rebase?: boolean; force?: boolean; silent?: boolean }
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
            const disk = await folderRequest(doc.projectTitle, 'read', { path: current.path }).catch(() => null);
            if (disk) {
              const { text: theirs } = await readDocument(fromBase64(disk.data ?? ''), file, section === 'Guion' ? 'script' : 'story', disk.text);
              if (opts.force || sameText(theirs, current.text) || sameText(theirs, text)) {
                // Solo ha cambiado la fecha, o ya se ha decidido: se escribe encima
                reply = await folderRequest(doc.projectTitle, 'overwrite', { path: current.path, data, mtime: String(disk.mtime ?? 0) });
              } else {
                const key = JSON.stringify([section, current.path]);
                const decision: Decision = {
                  id: hashOf(key + theirs),
                  kind: 'file',
                  key,
                  label: file,
                  a: { from: loadIdentity().device || 'Este equipo', at: Date.now(), text },
                  b: { from: 'Otro programa', at: disk.mtime ?? 0, text: theirs },
                };
                updateDoc(doc.id, (d) => ({ ...d, pending: [...d.pending.filter((p) => p.key !== key), decision] }));
                return true;
              }
            } else changedOutside = true;
            console.info('El archivo había cambiado:', e);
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
        if (!opts.silent && (!opts.quiet || !updated)) {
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
    [notify, updateDoc]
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

  // Mientras el teclado compone una letra (acentos, sugerencias) no se cambia el texto por debajo
  const composing = useRef(false);
  useEffect(() => {
    const set = (e: Event) => void (composing.current = e.type === 'compositionstart');
    window.addEventListener('compositionstart', set, true);
    window.addEventListener('compositionend', set, true);
    return () => {
      window.removeEventListener('compositionstart', set, true);
      window.removeEventListener('compositionend', set, true);
    };
  }, []);

  /** Ha llegado otra versión del proyecto: entra en el documento abierto, con lo escrito mientras tanto */
  const adoptMerge = useCallback(
    async (docId: string, sent: GuionProjectFile, result: MergeResult & { turn: number }) => {
      while (composing.current) await new Promise((resolve) => window.setTimeout(resolve, 200));
      const doc = docsRef.current.find((d) => d.id === docId);
      if (!doc) return;
      const join = (d: ProjectDocument): ProjectDocument => {
        const now = serializeProject(d);
        const project = sameProject(now, sent)
          ? result.project
          : mergeProjects(sent, now, result.project, {
              a: { from: loadIdentity().device || 'Este equipo', at: Date.now() },
              b: { from: 'Carpeta madre', at: Date.now() },
            }).project;
        // Si se abrió desde ese mismo archivo, ya está guardado
        const saved = !d.modified && Boolean(d.filePath && isProjectPath(d.filePath, d.projectTitle));
        return { ...adopt(d, project), modified: !saved, mergeTurn: Math.max(d.mergeTurn ?? 0, result.turn) };
      };
      updateDoc(docId, join);
      // Ya está en su archivo: que Recientes no se quede con lo de antes
      const joined = join(doc);
      if (!joined.modified)
        setRecents((prev) => {
          const entry = prev.find((r) => r.project.project_id === joined.projectId);
          return entry ? upsertRecentProject({ ...entry, updatedAt: Date.now(), project: serializeProject(joined) }) : prev;
        });
      // Lo que llega no cuenta como «has cambiado bastante»: los archivos abiertos se ponen al día
      for (const key of Object.keys(syncedRef.current[docId] ?? {}))
        versionSessions.current[`${docId}:${key}`] = { base: workspaceText(join(doc), key as Workspace) };
      const { last_merge: last } = result.project;
      const fresh = last && JSON.stringify(last) !== JSON.stringify(sent.last_merge);
      const me = loadIdentity().device || 'Este equipo';
      const who = (fresh ? [last.a.from, last.b.from] : ['Carpeta madre']).filter((x) => x !== me);
      const from = who.map((x) => (x === 'Carpeta madre' ? t.merge.folder : x)).join(', ');
      const left = result.project.pending?.length ?? 0;
      const after = result.project;
      const undo = () => {
        const now = docsRef.current.find((d) => d.id === docId);
        if (!now) return;
        if (sameProject(serializeProject(now), after)) {
          updateDoc(docId, (d) => undoMerge(d, sent));
          notify(t.merge.undone);
        } else {
          notify(t.merge.cannotUndo, {
            actionLabel: t.toasts.seeBackups,
            onAction: () => setModal({ type: 'backups', titles: titlesOf(now.projectId, now.projectTitle) }),
            duration: 9000,
          });
        }
      };
      notify([t.merge.joined(from || t.merge.folder), left ? t.merge.left(left) : ''].filter(Boolean).join(' '), {
        ...(left
          ? {
              actionLabel: t.merge.decide,
              onAction: () => openMerge(docId),
              secondaryLabel: t.common.undo,
              onSecondary: undo,
            }
          : { actionLabel: t.common.undo, onAction: undo }),
        duration: 15000,
      });
    },
    [updateDoc, notify, t]
  );

  // El proyecto completo, con sus fichas, en la raíz de la Carpeta madre. A diferencia de
  // los archivos de arriba es siempre el mismo: ni pregunta ni crea versiones.
  /** Mezcla del archivo que ya tiene este documento: al abrirlo, la que haya */
  const firstTurn = useRef(new Map<string, number>());
  const turnOf = (doc: ProjectDocument): number => {
    if (doc.mergeTurn !== undefined) return doc.mergeTurn;
    if (!firstTurn.current.has(doc.id)) firstTurn.current.set(doc.id, currentTurn(doc.projectId));
    return firstTurn.current.get(doc.id)!;
  };
  adoptMergeRef.current = adoptMerge;
  const saveProjectFile = useCallback(
    async (doc: ProjectDocument, closing = false): Promise<boolean> => {
      if (!foldersBridge()) return false;
      await keepOriginal(doc);
      try {
        const result = await writeProjectFile(serializeProject(doc), {
          unidentified: doc.unidentified,
          turn: turnOf(doc),
          // Al cerrar ya no se puede preguntar: se guarda, y las fichas de antes quedan en su copia
          withoutCards: closing || withoutCards.current.has(doc.id),
        });
        if (result.state === 'lost-cards') {
          if (mayWarn(`${doc.id}:cards`, 3)) askLostCards(doc.id, result.previous, t.toasts.cardsLostOnSave);
          return false;
        }
        if (result.state === 'merged') {
          await adoptMerge(doc.id, serializeProject(doc), result);
          return true;
        }
        if (result.created) window.dispatchEvent(new Event('gs-refresh'));
        if (result.replaced) {
          notify(t.toasts.projectReplaced, {
            actionLabel: t.toasts.seeBackups,
            onAction: () => setModal({ type: 'backups', titles: titlesOf(doc.projectId, doc.projectTitle) }),
            duration: 12000,
          });
        }
        return true;
      } catch (e) {
        const reason = e instanceof Error ? e.message : String(e);
        if (mayWarn(`${doc.id}:${reason}`)) notify(t.toasts.projectFileFailed(reason), { duration: 7000 });
        return false;
      }
    },
    [keepOriginal, askLostCards, adoptMerge, notify, t.toasts]
  );
  saveProjectFileRef.current = saveProjectFile;

  /** Una plantilla deja sus documentos en la Carpeta madre, solo si allí no hay todavía ninguno */
  fillFolderRef.current = async (doc) => {
    if (!foldersBridge()) return;
    try {
      const { entries } = await folderRequest(doc.projectTitle, 'list');
      if (entries.some((e) => !e.dir)) return;
      for (const { folder, name, bytes } of await workFiles(doc))
        await folderRequest(doc.projectTitle, 'save', { folder, name, data: toBase64(bytes) });
      for (const section of ['Guion', 'Argumento', 'Sinopsis', 'Storyline', 'Logline'] as const)
        await writeWorkspace(doc, section, { update: false, silent: true });
      await saveProjectFile(doc);
    } catch (e) {
      notify(t.toasts.projectFileFailed(e instanceof Error ? e.message : String(e)), { duration: 7000 });
    }
  };

  /** Se ha elegido cerrar el programa sin guardar */
  const leaving = useRef(false);
  /** Lo que se está escribiendo: al cerrar el programa se espera a que termine */
  const writing = useRef(new Set<Promise<unknown>>());
  const track = (job: Promise<unknown>) => {
    writing.current.add(job);
    void job.finally(() => writing.current.delete(job));
  };
  const checkFolderFiles = useCallback(
    (only?: ProjectDocument, { closing = false, keepModified = true } = {}) => {
      if (leaving.current) return;
      const now = Date.now();
      // Mientras se pregunta si guardar, o a medio escribir el título, el proyecto espera
      const waiting =
        !closing &&
        (modalRef.current.type === 'unsaved' ||
          modalRef.current.type === 'quit-unsaved' ||
          (titleInputRef.current !== null && document.activeElement === titleInputRef.current));
      for (const doc of only ? [only] : docsRef.current) {
        // Quien no usa la Carpeta madre no se encuentra carpetas nuevas
        const inFolder = Object.values(syncedRef.current[doc.id] ?? {}).some(Boolean);
        if (reviewingOf(doc)) continue;
        if (!waiting && (keepModified || !doc.modified) && (inFolder || isLinked(doc.projectId)))
          track(saveProjectFile(doc, closing));
        for (const [key, current] of Object.entries(syncedRef.current[doc.id] ?? {})) {
          const section = key as Workspace;
          if (!current) continue;
          const text = workspaceText(doc, section);
          if (text === current.text) continue;
          // Está por decidir con qué versión del archivo se queda
          if (doc.pending.some((p) => p.kind === 'file' && p.key === JSON.stringify([section, current.path]))) continue;
          const id = `${doc.id}:${section}`;
          const session = (versionSessions.current[id] ??= { base: current.text });
          if (isSmallChange(session.base, text)) {
            track(writeWorkspace(doc, section, { update: true, quiet: true }));
            continue;
          }
          if (session.askedAt && now - session.askedAt < 10 * 60 * 1000) continue;
          askVersion(doc, section);
        }
      }
    },
    [writeWorkspace, askVersion, saveProjectFile]
  );
  checkFolderFilesRef.current = checkFolderFiles;

  /** Espera a lo que se esté escribiendo, pero menos de lo que espera el lanzador (4 s) */
  const written = () =>
    Promise.race([
      Promise.allSettled([...writing.current]),
      new Promise((resolve) => window.setTimeout(resolve, 2500)),
    ]);

  // Cerrar el programa: si hay cambios sin guardar, se pregunta antes (el lanzador espera)
  const goodbye = () => {
    const w = window as unknown as { gsGoodbye?: () => void };
    if (w.gsGoodbye) w.gsGoodbye();
    else postToLauncher('quit');
  };
  useEffect(() => {
    const w = window as unknown as { gsRequestClose?: () => void };
    w.gsRequestClose = () => {
      // Lo que tiene cambios sin guardar espera a la respuesta
      checkFolderFilesRef.current(undefined, { closing: true, keepModified: false });
      if (!docsRef.current.some((d) => d.modified)) {
        void written().then(goodbye);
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

  useEffect(() => {
    // La sincronización ha escrito en la Carpeta madre: entra en lo que está abierto
    joinFolderRef.current = async () => {
      if (!foldersBridge()) return;
      // Espera a que el documento recién abierto esté en la lista
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      for (const id of fromRecents.current) {
        const doc = docsRef.current.find((d) => d.id === id);
        if (!doc || reviewingOf(doc) || doc.unidentified || isLinked(doc.projectId)) continue;
        if (await linkExisting(serializeProject(doc), { newer: recovered.current.has(id) })) checkFolderFilesRef.current(docsRef.current.find((d) => d.id === id));
      }
    };
    const arrived = () => {
      checkFolderFiles();
      void joinFolderRef.current();
    };
    window.addEventListener('gs-synced', arrived);
    openProjects.flush = async () => {
      checkFolderFilesRef.current();
      await Promise.allSettled([...writing.current]);
    };
    return () => window.removeEventListener('gs-synced', arrived);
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
          const raw = new TextDecoder().decode(bytes);
          const { project } = parseImportedFile(raw, name);
          if (showIfOpen(project, raw)) return;
          const opened = createDocFromProject(project, { importedFrom: name, raw });
          // Es el proyecto de esta Carpeta madre: se seguirá guardando en él
          if (opened.projectTitle === doc.projectTitle && path === projectFileName(doc.projectTitle))
            rememberProjectFile(opened.projectId, opened.projectTitle, raw, true);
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
        const current = docsRef.current.find((d) => d.id === doc.id) ?? doc;
        if (section === 'Guion' && text !== current.content && hasUserWork(current.cards)) {
          await saveBackup(current.projectTitle, { kind: 'version', from: '', project: serializeProject(current) }).catch(
            (e) => notify(t.toasts.backupFailed(e instanceof Error ? e.message : String(e)), { duration: 7000 })
          );
        }
        if (section !== 'Guion') setPeople(null);
        updateDoc(doc.id, (d) => {
          if (section === 'Guion') {
            const next = applyScriptEdit(d, text, { kind: 'replace' });
            return {
              ...next,
              viewMode: 'script',
              highlights: carriesMarks ? marksToHighlights(marks, d.highlights.categories) : next.highlights,
              modified: next.modified || carriesMarks,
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
    [activeDoc, writeWorkspace, updateDoc, notify, showIfOpen, t.toasts]
  );

  // Decisiones: cada una se puede deshacer mientras no se escriba otra cosa
  const [decided, setDecided] = useState<{ docId: string; before: ProjectDocument; after: ProjectDocument }[]>([]);
  const [hiddenPending, setHiddenPending] = useState<Record<string, number>>({});
  const applyDecision = (doc: ProjectDocument, after: ProjectDocument, solved: Decision[], choice: (d: Decision) => Choice) => {
    updateDoc(doc.id, () => after);
    setDecided((prev) => [...prev, { docId: doc.id, before: doc, after }]);
    // Archivos de la Carpeta madre que había cambiado otro programa
    for (const d of solved) {
      if (d.kind !== 'file') continue;
      const [section, path] = JSON.parse(d.key) as [Workspace, string];
      const pick = choice(d);
      if (pick === 'b') {
        setSynced((prev) => ({ ...prev, [doc.id]: { ...prev[doc.id], [section]: { text: d.b.text, path, mtime: d.b.at } } }));
        versionSessions.current[`${doc.id}:${section}`] = { base: d.b.text };
      } else void writeWorkspace(after, section, { update: pick === 'a', force: pick === 'a' });
    }
  };
  const lastDecision = (docId: string) => {
    const last = decided[decided.length - 1];
    return last?.docId === docId && docs.find((d) => d.id === docId) === last.after && !last.before.pending.some((p) => p.kind === 'file') ? last : null;
  };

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
    if (activeDoc) updateDoc(activeDoc.id, (doc) => undoStory(doc, doc.activeStorySection));
  }, [activeDoc, updateDoc]);

  const handleRedoStory = useCallback(() => {
    if (activeDoc) updateDoc(activeDoc.id, (doc) => redoStory(doc, doc.activeStorySection));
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
    // El de ahora mismo: el aviso del Tablero llama después de cambiar el guion
    const now = docsRef.current.find((d) => d.id === activeDoc?.id);
    if (!now) return;
    const edits = renumberEdits(now.content, extractOutline(now.content, classify(now.content)));
    if (!edits.length) {
      notify('La numeración ya está al día');
      return;
    }
    updateDoc(now.id, (doc) => (doc.content === now.content ? replaceMany(doc, edits) : doc));
    notify(edits.length === 1 ? 'Se ha renumerado 1 encabezado' : `Se han renumerado ${edits.length} encabezados`);
  }, [activeDoc?.id, updateDoc, notify]);

  const handleReorderOutlineItem = useCallback(
    (index: number, steps: number) => {
      if (activeDoc) updateDoc(activeDoc.id, (doc) => reorderScene(doc, index, steps));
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

  const openPerson = (id: string, anchor: Anchor | null, scene?: string) => {
    if (activeDoc) setPerson({ docId: activeDoc.id, id, anchor, scene });
  };
  /** El modelo actancial, en la película o en una escena */
  const openModel = (scene?: string, who?: string) => {
    if (!activeDoc) return;
    // Mejor el modelo donde esa persona tiene un papel
    const model = who ? modelList(activeDoc).find((m) => Object.values(rolesOf(activeDoc, m.id, scene)).some((r) => r.includes(`c:${who}`)))?.id : undefined;
    setPerson(null);
    setPeople((v) => ({ docId: activeDoc.id, tab: 'models', model: model ?? (v?.docId === activeDoc.id ? v.model : undefined), scene, subject: who }));
    updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: 'story' }));
  };
  const openSceneAt = (offset: number) => {
    if (!activeDoc) return;
    updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: 'script', highlightFilter: null }));
    setScriptJump({ start: 0, end: 0, line: activeDoc.content.slice(0, offset).split('\n').length, token: Date.now() });
  };

  const handleSearchJump = useCallback(
    (match: SearchMatch) => {
      if (!activeDoc) return;
      if (inReviewRef.current && match.source === 'Guion') return setReviewJump({ start: match.start, token: Date.now() });
      setReviewDoc(null);
      if (match.source === 'Guion') {
        updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: 'script', highlightFilter: null }));
        setScriptJump({ start: match.start, end: match.end, token: Date.now() });
      } else {
        setPeople(null);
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
          if (activeDoc && activeDoc.viewMode === 'script' && !inReviewRef.current) setModal({ type: 'find-replace' });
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
        case 'backups':
          if (activeDoc) setModal({ type: 'backups', titles: titlesOf(activeDoc.projectId, activeDoc.projectTitle) });
          break;
        case 'merge':
          if (activeDoc) openMerge(activeDoc.id);
          break;
        case 'review':
          // Desde arriba, donde están sus botones
          if (activeDoc) openReview(activeDoc.id);
          break;
        case 'pack':
          if (activeDoc) setModal({ type: 'pack', docId: activeDoc.id });
          break;
        case 'give-back':
          if (activeDoc) setModal({ type: 'give-back', docId: activeDoc.id });
          break;
        case 'receive':
          setModal({ type: 'collaborator' });
          break;
        case 'inbox':
          setModal({ type: 'inbox' });
          break;
        case 'profile':
          setModal({ type: 'profile' });
          break;
        case 'links':
          setModal({ type: 'links' });
          break;
        case 'wifi':
          setModal({ type: 'wifi', me: loadMyName(activeDoc?.metadata.guionista) || rt.someone, sending: null });
          break;
        case 'unpack':
          handleOpenFileTrigger();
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
      // En la revisión no está el editor: sus atajos actuarían sobre un texto que no se ve
      const editing = !inReviewRef.current;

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
      } else if (check('find-replace') && editing && activeDoc && activeDoc.viewMode === 'script') {
        e.preventDefault();
        setModal({ type: 'find-replace' });
      } else if (check('highlight-apply') && editing && activeDoc && activeDoc.viewMode === 'script') {
        const sel = window.getSelection()?.toString();
        const ta = document.activeElement as HTMLTextAreaElement | null;
        if (ta && ta.tagName === 'TEXTAREA' && ta.selectionEnd > ta.selectionStart) {
          e.preventDefault();
          handleApplyHighlight(ta.selectionStart, ta.selectionEnd);
        } else if (!sel) {
          notify(t.editor.selectTextToHighlight);
        }
      } else if (check('highlight-clear') && editing && activeDoc && activeDoc.viewMode === 'script') {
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

  const folderTitle = (renaming && renaming.id === activeDoc?.id ? renaming.title : activeDoc?.projectTitle) ?? '';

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
        accept=".guion,.guionpack,.json,.fountain,.txt,.fdx"
        onChange={handleFileChosen}
        className="hidden"
      />

      <TopBar
        activeDoc={activeDoc}
        reviewing={Boolean(others)}
        inReview={inReview}
        sidebarVisible={sidebarVisible}
        onToggleSidebar={() => setSidebarVisible((v) => !v)}
        onChangeViewMode={(mode: ViewMode) => {
          setReviewDoc(null);
          if (activeDoc) updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: mode }));
        }}
        onChangeTitle={(next) => {
          if (!activeDoc) return;
          // Las copias siguen en la carpeta del título de antes (el del principio, no el de cada letra)
          if (renaming?.id !== activeDoc.id) {
            rememberTitle(activeDoc.projectId, activeDoc.projectTitle);
            if (document.activeElement === titleInputRef.current)
              setRenaming({ id: activeDoc.id, title: activeDoc.projectTitle });
          }
          updateDoc(activeDoc.id, (d) => ({ ...d, projectTitle: next, modified: true }));
        }}
        onTitleDone={() => setRenaming(null)}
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

      {activeDoc && activeDoc.pending.length > 0 && hiddenPending[activeDoc.id] !== activeDoc.pending.length && (
        <PendingBanner
          count={activeDoc.pending.length}
          onDecide={() => openMerge(activeDoc.id)}
          onHide={() => setHiddenPending((prev) => ({ ...prev, [activeDoc.id]: activeDoc.pending.length }))}
        />
      )}

      {activeDoc && waiting && !inReview && hiddenReview[activeDoc.id] !== waiting.mark && (
        <div role="status" className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 text-xs border-b border-[var(--gs-border)] bg-sky-100 text-sky-950 dark:bg-sky-950 dark:text-sky-100">
          <span className="flex-1 min-w-[12rem]">{rt.banner(waiting.who || rt.someone, waiting.comments, waiting.changes)}</span>
          <button type="button" className="gs-press h-7 px-3 rounded-md font-semibold bg-sky-950 text-sky-50 dark:bg-sky-100 dark:text-sky-950 cursor-pointer" onClick={() => openReview(activeDoc.id)}>
            {rt.see}
          </button>
          <button type="button" className="gs-press h-7 px-2 rounded-md underline underline-offset-2 cursor-pointer" onClick={() => setHiddenReview((prev) => ({ ...prev, [activeDoc.id]: waiting.mark }))}>
            {rt.hide}
          </button>
        </div>
      )}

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
              onCollaborate={() => setModal({ type: 'collaborator' })}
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
              reviews={<ReviewActions hasDoc={false} onAction={handleMenuAction} />}
            />
          </div>
        ) : inReview ? (
          <div key={`view-review-${activeDoc.id}`} className="gs-view-swap flex-1 min-w-0 flex overflow-hidden">
            <ReviewView
              doc={activeDoc}
              me={others?.me || loadMyName() || activeDoc.metadata.guionista}
              zoom={zoom}
              paper={paper}
              darkPaper={isDarkPaper}
              jump={reviewJump}
              onJumpConsumed={() => setReviewJump(null)}
              onUpdate={(change) => updateDoc(activeDoc.id, change)}
              notify={notify}
              onBack={others ? () => setActiveTabId('home') : undefined}
              tools={others ? undefined : <ReviewActions hasDoc onAction={handleMenuAction} />}
              actions={
                others && (
                  <button type="button" className={btnPrimary} onClick={() => setModal({ type: 'give-back', docId: activeDoc.id })}>{rt.giveBack}</button>
                )
              }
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
                onMoveInEscaleta={() =>
                  notify(t.structure.moveInBoard, {
                    actionLabel: t.structure.goToBoard,
                    onAction: () => updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: 'board' })),
                    duration: 9000,
                  })
                }
                onRenumber={handleRenumberOutline}
                onJumpToTerm={handleJumpToTerm}
                onOpenPerson={(name, anchor) => {
                  const id = charactersOf(activeDoc).find((c) => c.name === cleanName(name) || c.aliases.includes(cleanName(name)))?.id;
                  if (id) openPerson(id, anchor);
                }}
              />
            </div>
            <ScriptEditor
              text={activeDoc.content}
              highlights={activeDoc.highlights}
              activeHighlight={activeDoc.activeHighlight}
              highlightFilter={activeDoc.highlightFilter}
              noted={noted}
              characters={names}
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
              onOpenPerson={(position, anchor, speaking) => {
                const id = personAt(activeDoc, position, speaking);
                if (id) openPerson(id, anchor, sceneAt(activeDoc, position));
                return id !== null;
              }}
            />
            {/* La Carpeta madre también desde Guion (recogida al principio) */}
            <MotherFolder
              key={`guion-${activeDoc.projectTitle}`}
              project={folderTitle}
              initiallyOpen={false}
              metadata={activeDoc.metadata}
              onOpenFile={(path) => void openFolderFile(path)}
              onRenamed={handleRenamedFile}
              onReordered={handleReorderedFiles}
              onDeleted={handleDeletedFile}
              onApplyMetadata={(metadata) => updateDoc(activeDoc.id, (d) => ({ ...d, metadata, modified: true }))}
            />
          </div>
        ) : activeDoc.viewMode === 'board' ? (
          <div key={`view-board-${activeDoc.id}`} className="gs-view-swap flex-1 min-w-0 flex overflow-hidden">
            <BoardWorkspace
              doc={activeDoc}
              onUpdate={(change) => updateDoc(activeDoc.id, change)}
              onOpenScene={openSceneAt}
              focus={boardFocus?.docId === activeDoc.id ? boardFocus.id : null}
              onFocusEnd={() => setBoardFocus(null)}
              onOpenPerson={openPerson}
              onOpenModel={(scene) => openModel(scene)}
              onUndo={handleUndoScript}
              onRedo={handleRedoScript}
              canNumber={staleNumbers}
              onNumber={handleRenumberOutline}
              notify={notify}
            />
          </div>
        ) : activeDoc.viewMode === 'refs' ? (
          <div
            key={`view-refs-${activeDoc.id}`}
            className="gs-view-swap flex-1 min-w-0 flex overflow-hidden"
          >
            <ReferencesWorkspace
              projectTitle={folderTitle}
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
              projectTitle={folderTitle}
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
              onSelectSection={(sec) => {
                setPeople(null);
                updateDoc(activeDoc.id, (d) => ({ ...d, activeStorySection: sec }));
              }}
              peopleCount={peopleCount}
              onShowPeople={() => setPeople((v) => (v?.docId === activeDoc.id ? v : { docId: activeDoc.id, tab: 'list' }))}
              people={
                people?.docId === activeDoc.id && (
                  <CharactersWorkspace
                    doc={activeDoc}
                    view={people}
                    onView={(view) => setPeople({ ...view, docId: activeDoc.id })}
                    onUpdate={(change) => updateDoc(activeDoc.id, change)}
                    onOpenPerson={openPerson}
                    onOpenScene={openSceneAt}
                    notify={notify}
                  />
                )
              }
              onChangeSectionText={handleChangeStoryText}
              onUndo={handleUndoStory}
              onRedo={handleRedoStory}
              onExportWord={() => void handleExportStory()}
            />
          </div>
        )}
      </main>

      {person && activeDoc && person.docId === activeDoc.id && (
        <CharacterBox
          key={`${person.id}:${person.scene ?? ''}`}
          doc={activeDoc}
          id={person.id}
          scene={person.scene}
          anchor={person.anchor}
          onUpdate={(change) => updateDoc(activeDoc.id, change)}
          onUndoScript={handleUndoScript}
          onShowScenes={() => {
            setBoardFocus({ docId: activeDoc.id, id: person.id });
            setPerson(null);
            updateDoc(activeDoc.id, (d) => ({ ...d, viewMode: 'board' }));
          }}
          onOpenModel={() => openModel(person.scene, person.id)}
          notify={notify}
          onClose={() => setPerson(null)}
        />
      )}

      {/* Modals */}
      {modal.type === 'metadata' && activeDoc && (
        <MetadataModal
          metadata={activeDoc.metadata}
          signature={signatureLine(activeDoc.id)}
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
            updateDoc(activeDoc.id, (d) => applyScriptEdit(d, nextText, { ranges: nextRanges }))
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
          onSaveProject={async () => {
            const { project } = modal;
            const open = docsRef.current.find((d) => d.projectId === project.project_id);
            // El guion de otra persona no va a la Carpeta madre
            if (project.reviewing) return;
            if (open) await saveProjectFile(open);
            // Desde Recientes puede ser más antiguo que el de la carpeta: solo se crea si falta
            else await writeProjectFile(project, { onlyNew: true });
          }}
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
            // Si ya está abierto sin cambios, ocupa su pestaña: dos del mismo se pisarían
            const open = docsRef.current.find((d) => !d.modified && d.projectId === doc.projectId);
            if (open) doc.filePath = open.filePath;
            setDocs((prev) => (open ? prev.map((d) => (d.id === open.id ? doc : d)) : [...prev, doc]));
            setActiveTabId(doc.id);
            recovered.current.add(doc.id);
            fromRecents.current.add(doc.id);
            void joinFolderRef.current();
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
            actuallyCloseDoc(unsavedDoc.id, true);
            setModal({ type: 'none' });
          }}
          onCancel={() => setModal({ type: 'none' })}
        />
      )}

      {modal.type === 'about' && <AboutModal onClose={() => setModal({ type: 'none' })} />}
      {modal.type === 'backups' && (
        <BackupsDialog
          titles={modal.titles}
          onOpen={({ project }) => {
            openAsCopy(project);
            setModal({ type: 'none' });
          }}
          onClose={() => setModal({ type: 'none' })}
        />
      )}
      {(() => {
        const doc = modal.type === 'merge' ? docs.find((d) => d.id === modal.docId) : undefined;
        if (!doc) return null;
        return (
          <MergeDialog
            pending={doc.pending.map((p) => current(doc, p))}
            canUndo={lastDecision(doc.id) !== null}
            onDecide={(id, choice) => applyDecision(doc, decide(doc, id, choice), doc.pending.filter((p) => p.id === id), () => choice)}
            onDecideAll={(from) =>
              applyDecision(
                doc,
                decideAll(doc, from),
                doc.pending.filter((p) => p.a.from === from || p.b.from === from),
                (p) => (p.b.from === from ? 'b' : 'a')
              )
            }
            onUndo={() => {
              const last = lastDecision(doc.id);
              if (!last) return;
              updateDoc(doc.id, () => last.before);
              setDecided((prev) => prev.slice(0, -1));
            }}
            onClose={() => setModal({ type: 'none' })}
          />
        );
      })()}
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
            checkFolderFilesRef.current(undefined, { closing: true });
            if (allDirect) void written().then(goodbye);
            else {
              postToLauncher('close-cancel');
              notify(t.quit.finishSaving, { duration: 7000 });
            }
          }}
          onDiscard={() => {
            for (const d of docsRef.current) if (d.modified) removeRecoverySession(d.autosaveId);
            leaving.current = true;
            setModal({ type: 'none' });
            void written().then(goodbye);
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

      {(modal.type === 'pack' || modal.type === 'give-back') &&
        (() => {
          const doc = docs.find((d) => d.id === modal.docId);
          const onClose = () => setModal({ type: 'none' });
          const onWifi = (sending: ToSend, me: string) => setModal({ type: 'wifi', me, sending });
          if (!doc) return null;
          if (modal.type === 'pack') return <PackDialog doc={doc} onWifi={onWifi} onClose={onClose} />;
          return (
            <ReturnDialog
              doc={doc}
              onSign={(name) => {
                updateDoc(doc.id, (d) => signReview(d, name));
                return signReview(doc, name);
              }}
              onWifi={onWifi}
              via={openedLink(reviewingOf(doc)?.id ?? '')}
              onClose={onClose}
            />
          );
        })()}
      {modal.type === 'links' && (
        <LinksDialog
          onOpen={(raw, link) => setModal({ type: 'unpack', raw, link })}
          onReturned={(returned) => setModal({ type: 'unpack', raw: returned.raw, returned })}
          onClose={() => setModal({ type: 'none' })}
        />
      )}
      {modal.type === 'device-sign' && <DeviceSignDialog onClose={() => setModal({ type: 'none' })} />}
      {modal.type === 'inbox' && (
        <InboxDialog
          onOpen={(letter) => setModal({ type: 'unpack', raw: letter.text, letter })}
          onProfile={() => setModal({ type: 'profile' })}
          onClose={() => setModal({ type: 'none' })}
        />
      )}
      {modal.type === 'profile' && (
        <ProfileDialog
          first={modal.first}
          onDevice={() => setModal({ type: 'device-sign' })}
          onClose={() => {
            if (modal.first && !myself()) askLater();
            setModal({ type: 'none' });
          }}
        />
      )}
      {modal.type === 'collaborator' && (
        <CollaboratorDialog
          onOpen={(pack, me, link) => {
            rememberOpened(pack.id, link);
            startReview(pack, me);
          }}
          onReturned={(raw) => setModal({ type: 'unpack', raw })}
          onWifi={(me) => setModal({ type: 'wifi', me: me || rt.someone, sending: null, join: true })}
          onFile={() => {
            setModal({ type: 'none' });
            handleOpenFileTrigger();
          }}
          onInbox={() => setModal({ type: 'inbox' })}
          onLinks={() => setModal({ type: 'links' })}
          onClose={() => setModal({ type: 'none' })}
        />
      )}
      {modal.type === 'wifi' && (
        <WifiDialog me={modal.me} sending={modal.sending} join={modal.join} onReceive={(raw, received) => setModal({ type: 'unpack', raw, received })} onClose={() => setModal({ type: 'none' })} />
      )}
      {modal.type === 'unpack' && (
        <UnpackDialog raw={modal.raw} find={findReturned} onOpen={(pack, me) => { settle(pack); if (modal.link) rememberOpened(pack.id, modal.link); startReview(pack, me); }} onImport={(pack, place) => { settle(pack); if (modal.returned) markTaken(modal.returned); bringReturn(pack, place); }} onClose={() => setModal({ type: 'none' })} />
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
