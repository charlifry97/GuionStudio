import type {
  EditableElementType,
  ExportFormat,
  PaperPresetName,
  PartialSectionName,
  Role,
  SpellLanguage,
  StorySectionKey,
  UILanguage,
} from '../types/guion';
import type { TemplateId } from './scriptTemplates';

export interface UILanguageMeta {
  code: UILanguage;
  nativeLabel: string;
  shortLabel: string;
  bcp47: string;
}

export const UI_LANGUAGES: readonly UILanguageMeta[] = [
  { code: 'es', nativeLabel: 'Español', shortLabel: 'ES', bcp47: 'es' },
  { code: 'en', nativeLabel: 'English', shortLabel: 'EN', bcp47: 'en' },
  { code: 'fr', nativeLabel: 'Français', shortLabel: 'FR', bcp47: 'fr' },
  { code: 'pt', nativeLabel: 'Português', shortLabel: 'PT', bcp47: 'pt' },
] as const;

export interface Translations {
  common: {
    untitled: string;
    cancel: string;
    save: string;
    close: string;
    done: string;
    apply: string;
    add: string;
    undo: string;
    redo: string;
    remove: string;
    discard: string;
    import: string;
    export: string;
    all: string;
    empty: string;
    available: string;
    closeNotice: string;
    unsavedChanges: string;
    modified: string;
    project: string;
    projects: string;
    word: string;
    words: string;
    page: string;
    pages: string;
    paragraph: string;
    paragraphs: string;
    line: string;
    lines: string;
    char: string;
    chars: string;
    match: string;
    matches: string;
    error: string;
    errors: string;
  };
  topBar: {
    hideSidebar: string;
    showSidebar: string;
    script: string;
    board: string;
    story: string;
    refs: string;
    titlePlaceholder: string;
    titleAria: string;
    /** Móvil en vertical: botón que abre la edición del título */
    titleButton: string;
    searchTooltip: string;
    paperTooltip: string;
    zoomTooltip: (zoom: number) => string;
    zoomAria: string;
    glassTooltip: string;
    newTooltip: string;
    newAria: string;
    saveTooltip: string;
    saveAria: string;
    menuTooltip: string;
  };
  tabs: {
    openTabsAria: string;
    home: string;
    closeTab: (title: string) => string;
  };
  paper: {
    title: string;
    names: Record<PaperPresetName, string>;
  };
  zoom: {
    title: string;
    reset: string;
  };
  glass: {
    transparency: string;
    brightness: string;
    reset: string;
    appearance: string;
    system: string;
    light: string;
    dark: string;
  };
  menu: {
    home: string;
    homeShortcut: string;
    newScript: string;
    open: string;
    editTitle: string;
    metadata: string;
    closeTab: string;
    save: string;
    saveAs: string;
    exportProject: string;
    exportScript: string;
    exportStoryWord: string;
    viewScript: string;
    viewStory: string;
    findReplace: string;
    spellcheck: string;
    shortcuts: string;
    lanSync: string;
    backups: string;
    about: string;
    update: string;
  };
  search: {
    placeholder: string;
    closeAria: string;
    hint: string;
    maxShown: string;
    fileLabel: string;
    unsaved: string;
    scriptSource: string;
  };
  home: {
    eyebrow: string;
    subtitle: string;
    newScript: string;
    openProject: string;
    recentTitle: string;
    emptyRecentsBefore: string;
    emptyRecentsOr: string;
    emptyRecentsAfter: string;
    removeRecentTitle: string;
    removeRecentAria: (name: string) => string;
    projectActions: string;
    exportComplete: string;
    exportPartial: string;
    shortcutsFooter: string;
  };
  structure: {
    tabs: {
      outline: string;
      escaleta: string;
      characters: string;
      locations: string;
    };
    emptyOutline: (act: string, seq: string, scene: string) => string;
    emptyOutlinePrefix: string;
    emptyOutlineMid1: string;
    emptyOutlineMid2: string;
    emptyOutlineEnd: string;
    actExample: string;
    seqExample: string;
    sceneExample: string;
    typeTag: {
      ACT: string;
      SEQ: string;
      SCENE: string;
    };
    moveUp: string;
    moveUpDisabled: string;
    moveDown: string;
    moveDownDisabled: string;
    dragHint: string;
    /** Al intentar arrastrar una escena de la Escaleta, que no se mueve */
    moveInBoard: string;
    goToBoard: string;
    emptyEscaleta: string;
    scenePrefix: string;
    emptyCharacters: string;
    emptyLocations: string;
    jumpNextTitle: string;
  };
  editor: {
    formatLabels: Record<EditableElementType, string>;
    formatTooltip: (label: string, shortcut: string) => string;
    printPreview: string;
    printPreviewTitle: string;
    backToEditor: string;
    backToEditorTitle: string;
    placeholder: string;
    ariaLabel: string;
    autocompleteHint: string;
    kindCharacter: string;
    kindLocation: string;
    readingMode: (category: string, count: number) => string;
    copyFragments: string;
    showAll: string;
    copiedFragments: (count: number) => string;
    copyFailed: string;
    highlightCatAria: string;
    highlight: string;
    highlightTooltip: string;
    showKeyboard: string;
    hideKeyboard: string;
    clearHighlight: string;
    clearHighlightTooltip: string;
    view: string;
    onlyCat: (cat: string) => string;
    viewOnly: string;
    showAllTooltip: string;
    manageCatsTitle: string;
    manageCatsAria: string;
    selectTextToHighlight: string;
    selectTextToClear: string;
    clickAllBeforeFormat: string;
    counts: (words: number, pages: string, paragraphs: number, lines: number, chars: number) => string;
  };
  story: {
    sidebarTitle: string;
    sections: Record<StorySectionKey, { label: string; hint: string }>;
    totalWords: (total: number) => string;
    saveWord: string;
    saveWordTooltip: string;
    accentHint: string;
    placeholder: (sectionLabel: string) => string;
    counts: (words: number, paragraphs: number, chars: number) => string;
  };
  spell: {
    buttonTooltip: string;
    off: string;
    loadingTag: (tag: string) => string;
    title: string;
    moreCount: (n: number) => string;
    languagesBtn: string;
    disabledHint: string;
    loadingDict: string;
    noErrors: string;
    ofCount: (current: number, total: number) => string;
    jumpWordTitle: string;
    prevErrorAria: string;
    nextErrorAria: string;
    suggestions: string;
    noSuggestions: string;
    noSuggestionsShort: string;
    ignore: string;
    addToDict: string;
    dictShort: string;
    menuLabel: (word: string) => string;
    configTooltip: string;
    languages: Record<SpellLanguage, { label: string; region: string }>;
  };
  modals: {
    metadata: {
      title: string;
      subtitle: string;
      writer: string;
      writerPh: string;
      version: string;
      date: string;
      datePh: string;
      producer: string;
      producerPh: string;
      footage: string;
      footagePh: string;
      saveBtn: string;
    };
    findReplace: {
      title: string;
      subtitle: string;
      find: string;
      findPh: string;
      replaceWith: string;
      replaceWithPh: string;
      ignoreAccents: string;
      findNext: string;
      replace: string;
      replaceAll: string;
      noneFound: string;
      findFirst: string;
      replacedOne: string;
      replacedAll: (n: number) => string;
    };
    highlights: {
      title: string;
      subtitle: string;
      defaultName: (n: number) => string;
      errAtLeastOne: string;
      errAllNamed: string;
      errDuplicate: string;
      pickColor: string;
      deleteCat: string;
      addCat: string;
      paletteNames: string[];
      shadeLabels: [string, string, string];
    };
    formats: Record<ExportFormat, string>;
    sections: Record<PartialSectionName, string>;
    exportScript: {
      title: string;
      subtitle: string;
      exporting: string;
      exportBtn: string;
      error: string;
    };
    exportPartial: {
      title: string;
      subtitle: (title: string) => string;
      sectionLabel: string;
      formatLabel: string;
      exporting: string;
      exportBtn: string;
      error: string;
    };
    exportComplete: {
      title: string;
      subtitle: string;
      packing: string;
      downloadBtn: string;
      error: string;
    };
    spellcheck: {
      title: string;
      subtitle: string;
      uiLangTitle: string;
      uiLangHint: string;
      activeLabel: string;
      ignoreCharsLabel: string;
      primaryLang: string;
      extraLangsTitle: string;
      extraLangsHint: string;
      testerTitle: string;
      testerPh: string;
      correct: string;
      notRecognized: string;
      suggestionsLabel: string;
      personalDict: (shortLabel: string, count: number) => string;
      newWordPh: string;
      emptyDict: string;
      removeWordAria: (w: string) => string;
      importInvalid: string;
      importAdded: (n: number) => string;
      importError: string;
    };
    shortcuts: {
      title: string;
      subtitle: string;
      restore: string;
      duplicateErr: (a: string, b: string) => string;
      labels: Record<string, string>;
    };
    recovery: {
      title: string;
      subtitle: string;
      newDraft: string;
      recover: string;
      notNow: string;
    };
    unsaved: {
      title: string;
      body: (name: string) => string;
      discardChanges: string;
    };
    about: {
      title: string;
      version: string;
      description: string;
      author: string;
    };
    templates: {
      title: string;
      subtitle: string;
      useBtn: string;
      exampleLabel: string;
      actsStages: (acts: number, stages: number) => string;
      blankBadge: string;
      previewStages: string;
      items: Record<TemplateId, { name: string; author: string; description: string }>;
    };
  };
  quit: {
    title: string;
    body: string;
    saveAll: string;
    discard: string;
    finishSaving: string;
  };
  update: {
    title: string;
    current: (v: string) => string;
    checking: string;
    upToDate: (v: string) => string;
    available: (v: string) => string;
    notes: string;
    updateNow: string;
    downloading: string;
    installing: string;
    passwordHint: string;
    saveFirst: string;
    doneRestart: string;
    restartNow: string;
    closing: string;
    androidDone: string;
    androidUnknown: string;
    iosAvailable: string;
    iosSteps: string[];
    webHint: string;
    openPage: string;
    retry: string;
  };
  backups: {
    title: string;
    size: (size: string) => string;
    kinds: Record<'original' | 'fichas' | 'version' | 'mezcla', string>;
    from: (who: string) => string;
    open: string;
    remove: string;
    confirm: string;
    empty: string;
    note: string;
    copyTitle: (title: string) => string;
  };
  board: {
    title: string;
    script: string;
    scene: (n: number) => string;
    scenes: (n: number) => string;
    pages: (n: number) => string;
    idea: string;
    ideaText: string;
    ideaPlaceholder: string;
    summary: string;
    summaryEmpty: string;
    notes: string;
    notesPlaceholder: string;
    hasNotes: string;
    color: string;
    noColor: string;
    colorNames: string[];
    status: string;
    statuses: Record<string, string>;
    moveTo: string;
    noAct: string;
    loose: string;
    keptText: string;
    remove: string;
    removed: string;
    goToScene: string;
    provisional: string;
    retired: string;
    cardHint: string;
    sequenceHint: string;
    orderLabel: string;
    current: string;
    rename: string;
    deleteTrial: string;
    deleteNote: string;
    trialName: (n: number) => string;
    tryOther: string;
    tryNote: string;
    nameLabel: string;
    create: string;
    sameAsScript: string;
    trialNote: string;
    apply: string;
    applied: string;
    applyNote: string;
    number: string;
    willMove: (n: number) => string;
    willRemove: (n: number) => string;
    willAdd: (n: number) => string;
    willReorder: string;
    emptyAct: string;
    emptyLoose: string;
  };
  people: {
    count: (n: number) => string;
    appears: (s: number, l: number, p: number) => string;
    title: string;
    wants: string;
    needs: string;
    notes: string;
    wantsHint: string;
    needsHint: string;
    notesHint: string;
    inFilm: string;
    inScene: string;
    noRole: string;
    notYet: string;
    seeScenes: string;
    model: string;
    rename: string;
    join: string;
    remove: string;
    removed: (n: string) => string;
    also: string;
    separate: string;
    newName: string;
    renameLines: (n: number) => string;
    renameHits: string;
    renameNone: string;
    renamed: (n: string) => string;
    taken: (n: string) => string;
    all: string;
    none: string;
    joinNote: (n: string) => string;
    joinPick: string;
    joined: (a: string, b: string) => string;
    add: string;
    addHint: string;
    name: string;
    create: string;
    empty: string;
    list: string;
    card: string;
    nobody: string;
    cast: string;
    castAdd: string;
    castRemove: (n: string) => string;
    focus: (n: string) => string;
    focusEnd: string;
    turn: string;
    models: string;
    journey: string;
    modelNew: string;
    modelSubject: string;
    modelSubjectNote: string;
    modelName: string;
    modelEmpty: string;
    modelDelete: string;
    modelDeleted: (n: string) => string;
    modelRename: string;
    film: string;
    where: string;
    changed: string;
    asFilm: string;
    allAsFilm: string;
    blank: string;
    blankOn: string;
    follows: string;
    addTo: string;
    pick: string;
    addIdea: (n: string) => string;
    takeOff: (n: string) => string;
    pdf: string;
    scene: string;
    journeyNote: string;
    journeyEmpty: string;
    goScene: (n: number) => string;
    roles: Record<Role, string>;
    short: Record<Role, string>;
    help: Record<Role, string>;
    /** Saber o comunicación, deseo y poder */
    axes: [string, string, string];
  };
  merge: {
    title: string;
    banner: (n: number) => string;
    decide: string;
    hide: string;
    progress: (i: number, n: number) => string;
    order: string;
    projectTitle: string;
    category: string;
    other: string;
    fields: Record<string, string>;
    gone: string;
    empty: string;
    words: (n: number) => string;
    keep: string;
    accept: string;
    both: string;
    bothScene: string;
    bothFile: string;
    later: string;
    forRest: string;
    always: (name: string) => string;
    confirmAlways: (name: string, n: number, changes: number) => string;
    undo: string;
    done: string;
    joined: (who: string) => string;
    left: (n: number) => string;
    undone: string;
    cannotUndo: string;
    thisDevice: string;
    folder: string;
    otherProgram: string;
    fileChanged: (name: string) => string;
  };
  lanMerge: {
    totalNote: string;
    oldPc: string;
    oldPhone: string;
    joins: string;
    joinsLine: (phone: number, pc: number, pending: number) => string;
    differ: (n: number) => string;
    differNote: string;
    reasons: Record<'otro-proyecto' | 'danado', string>;
    choices: Record<'pc' | 'movil' | 'los-dos' | 'despues', string>;
    all: string;
    changed: string;
    remade: string;
    renamed: string;
    later: (n: number) => string;
    decide: string;
  };
  versions: {
    title: string;
    subtitle: string;
    newest: string;
    similar: (percent: number) => string;
    remove: (n: number) => string;
    removeForever: (n: number) => string;
    none: string;
    reading: (done: number, total: number) => string;
    done: (n: number) => string;
  };
  toasts: {
    welcomeOpened: string;
    templateOpened: (name: string, story?: string) => string;
    alreadyOpen: (name: string) => string;
    readFileFailed: string;
    removedRecent: (name: string) => string;
    savedAs: (name: string) => string;
    storyExported: (name: string) => string;
    storyExportFailed: string;
    wordIgnored: (word: string) => string;
    wordAdded: (word: string) => string;
    scriptExported: (name: string) => string;
    sectionExported: (name: string) => string;
    zipExported: (name: string) => string;
    shortcutsUpdated: string;
    recovered: (name: string) => string;
    uiLangChanged: (langName: string) => string;
    cardsLost: string;
    cardsLostOnSave: string;
    projectReplaced: string;
    fileChanged: (name: string) => string;
    seeBackups: string;
    alreadyOpenOther: (name: string) => string;
    openAsCopy: string;
    cardsRecover: string;
    cardsWithout: string;
    cardsRecovered: string;
    backupFailed: (reason: string) => string;
    projectFileFailed: (reason: string) => string;
  };
}

export const UI_DICT: Record<UILanguage, Translations> = {
  es: {
    common: {
      untitled: 'Sin título',
      cancel: 'Cancelar',
      save: 'Guardar',
      close: 'Cerrar',
      done: 'Listo',
      apply: 'Aplicar',
      add: 'Añadir',
      undo: 'Deshacer',
      redo: 'Rehacer',
      remove: 'Quitar',
      discard: 'Descartar',
      import: 'Importar',
      export: 'Exportar',
      all: 'Todo',
      empty: 'vacía',
      available: 'disponible',
      closeNotice: 'Cerrar aviso',
      unsavedChanges: 'Cambios sin guardar',
      modified: 'Modificado',
      project: 'proyecto',
      projects: 'proyectos',
      word: 'palabra',
      words: 'palabras',
      page: 'página',
      pages: 'páginas',
      paragraph: 'párrafo',
      paragraphs: 'párrafos',
      line: 'línea',
      lines: 'líneas',
      char: 'carácter',
      chars: 'caracteres',
      match: 'coincidencia',
      matches: 'coincidencias',
      error: 'error',
      errors: 'errores',
    },
    topBar: {
      hideSidebar: 'Ocultar panel lateral',
      showSidebar: 'Mostrar panel lateral',
      script: 'Guion',
      board: 'Tablero',
      story: 'Historia',
      refs: 'Medias',
      titlePlaceholder: 'Título del proyecto (F2)',
      titleAria: 'Título del proyecto',
      titleButton: 'Título',
      searchTooltip: 'Buscar en todo el proyecto',
      paperTooltip: 'Tema y color del papel',
      zoomTooltip: (z) => `Tamaño del texto (${z} %)`,
      zoomAria: 'Tamaño del texto',
      glassTooltip: 'Tema',
      newTooltip: 'Nuevo guion (Ctrl+N)',
      newAria: 'Nuevo guion',
      saveTooltip: 'Guardar proyecto (.guion) (Ctrl+S)',
      saveAria: 'Guardar proyecto',
      menuTooltip: 'Menú principal',
    },
    tabs: {
      openTabsAria: 'Pestañas abiertas',
      home: 'Inicio',
      closeTab: (title) => `Cerrar ${title}`,
    },
    paper: {
      title: 'Color del papel',
      names: {
        Marfil: 'Marfil',
        Blanco: 'Blanco',
        Sepia: 'Sepia',
        'Verde suave': 'Verde suave',
        Gris: 'Gris',
        Noche: 'Noche',
      },
    },
    zoom: {
      title: 'Tamaño del texto',
      reset: 'Vista por defecto',
    },
    glass: {
      transparency: 'Transparencia',
      brightness: 'Brillo',
      reset: 'Restablecer',
      appearance: 'Apariencia',
      system: 'Sistema',
      light: 'Claro',
      dark: 'Oscuro',
    },
    menu: {
      home: 'Inicio',
      homeShortcut: 'Alt+Inicio',
      newScript: 'Nuevo guion',
      open: 'Abrir…',
      editTitle: 'Título del proyecto',
      metadata: 'Datos del proyecto…',
      closeTab: 'Cerrar pestaña',
      save: 'Guardar (.guion)',
      saveAs: 'Guardar como…',
      exportProject: 'Exportar proyecto completo…',
      exportScript: 'Exportar guion…',
      exportStoryWord: 'Exportar historia a Word…',
      viewScript: 'Espacio del guion',
      viewStory: 'Espacio de la historia',
      findReplace: 'Buscar y reemplazar…',
      spellcheck: 'Diccionario e idiomas…',
      shortcuts: 'Atajos de teclado…',
      lanSync: 'Sincronización LAN…',
      backups: 'Copias de seguridad…',
      about: 'Acerca de GuionStudio',
      update: 'Actualizar programa…',
    },
    search: {
      placeholder: 'Buscar en todo el proyecto',
      closeAria: 'Cerrar búsqueda',
      hint: 'Escribe una palabra (ignora tildes, respeta ñ)',
      maxShown: ' (máximo mostrado)',
      fileLabel: 'Archivo',
      unsaved: 'sin guardar',
      scriptSource: 'Guion',
    },
    home: {
      eyebrow: 'El arte de contar historias',
      subtitle:
        'Un espacio para imaginar, estructurar y escribir historias para la pantalla, con fichas narrativas, escaleta, resaltadores y exportación profesional.',
      newScript: 'Crear nuevo guion',
      openProject: 'Abrir proyecto',
      recentTitle: 'Proyectos recientes',
      emptyRecentsBefore: 'Todavía no hay proyectos recientes. Crea un guion o abre un archivo ',
      emptyRecentsOr: ' o ',
      emptyRecentsAfter: ' para comenzar.',
      removeRecentTitle: 'Quitar de la lista (no borra el archivo)',
      removeRecentAria: (n) => `Quitar ${n}`,
      projectActions: 'Acciones del proyecto',
      exportComplete: 'Exportar completo',
      exportPartial: 'Exportar una parte',
      shortcutsFooter:
        'Ctrl+N nuevo guion · Ctrl+O abrir · Ctrl+S guardar · Alt+Inicio volver aquí · Ctrl+Shift+H abrir la historia · F2 editar título',
    },
    structure: {
      tabs: {
        outline: 'Estructura',
        escaleta: 'Escaleta',
        characters: 'Personajes',
        locations: 'Locaciones',
      },
      emptyOutline: () => '',
      emptyOutlinePrefix: 'Sin estructura aún. Añade un acto con ',
      emptyOutlineMid1: ', una secuencia con ',
      emptyOutlineMid2: ' o una escena con ',
      emptyOutlineEnd: '.',
      actExample: 'ACTO 1',
      seqExample: 'SECUENCIA 1',
      sceneExample: 'INT. LUGAR - DÍA',
      typeTag: { ACT: 'Acto', SEQ: 'Sec', SCENE: 'Esc' },
      moveUp: 'Mover arriba',
      moveUpDisabled: 'No se puede mover más arriba',
      moveDown: 'Mover abajo',
      moveDownDisabled: 'No se puede mover más abajo',
      dragHint: 'Clic: ir a esta parte · Arrastra para moverla',
      moveInBoard: 'La escaleta es solo para consultar. Si quieres mover las escenas, hazlo en el Tablero.',
      goToBoard: 'Ir al Tablero',
      emptyEscaleta: 'La escaleta aparecerá aquí al añadir encabezados de escena.',
      scenePrefix: 'Escena',
      emptyCharacters:
        'Aún no hay personajes. Escribe un nombre en mayúsculas sobre su diálogo y aparecerá aquí.',
      emptyLocations: 'Aún no hay locaciones. Crea una escena con INT. o EXT. y aparecerá aquí.',
      jumpNextTitle: 'Clic para ir a la siguiente aparición',
    },
    editor: {
      formatLabels: {
        ACTION: 'Acción',
        SCENE: 'Escena',
        CHARACTER: 'Personaje',
        DIALOGUE: 'Diálogo',
        PARENTHETICAL: 'Acotación',
        TRANSITION: 'Transición',
        ACT: 'Acto',
        SEQ: 'Secuencia',
      },
      formatTooltip: (label, sc) => `Formatear como ${label} (${sc})`,
      printPreview: 'Vista impresa',
      printPreviewTitle: 'Vista previa de página de guion',
      backToEditor: 'Editar',
      backToEditorTitle: 'Volver al editor',
      placeholder: 'Comienza con ACTO 1, INT. LUGAR - DÍA o una línea de acción…',
      ariaLabel: 'Editor de guion',
      autocompleteHint: 'Sugerencias · Tab o ↑↓ + Enter',
      kindCharacter: 'personaje',
      kindLocation: 'locación',
      readingMode: (cat, n) => `Modo lectura: «${cat}» (${n})`,
      copyFragments: 'Copiar fragmentos',
      showAll: 'Mostrar todo',
      copiedFragments: (n) => `Copiados ${n} fragmentos resaltados.`,
      copyFailed: 'No se pudo copiar al portapapeles.',
      highlightCatAria: 'Categoría de resaltado',
      highlight: 'Resaltar',
      highlightTooltip: 'Aplicar resaltado a la selección (Ctrl+Alt+H)',
      showKeyboard: 'Mostrar teclado',
      hideKeyboard: 'Ocultar teclado',
      clearHighlight: 'Borrar',
      clearHighlightTooltip: 'Quitar resaltado de la selección (Ctrl+Alt+B)',
      view: 'Ver',
      onlyCat: (cat) => `Solo: ${cat}`,
      viewOnly: 'Ver solo',
      showAllTooltip: 'Mostrar y editar todo el texto (Ctrl+Alt+0)',
      manageCatsTitle: 'Gestionar categorías y colores',
      manageCatsAria: 'Gestionar categorías',
      selectTextToHighlight: 'Pincel resaltador activo: arrastra sobre el texto para resaltarlo. Esc para terminar.',
      selectTextToClear: 'Pincel borrador activo: arrastra sobre el texto para quitar el resaltado. Esc para terminar.',
      clickAllBeforeFormat: 'Pulsa «Todo» antes de cambiar el formato.',
      counts: (w, p, par, l, c) =>
        `${w} palabras · ${p} páginas · ${par} párrafos · ${l} líneas · ${c} caracteres`,
    },
    story: {
      sidebarTitle: 'Desarrollo de la historia',
      sections: {
        Argumento: {
          label: 'Argumento',
          hint: 'Desarrollo narrativo completo: acontecimientos, causalidad y evolución.',
        },
        Sinopsis: {
          label: 'Sinopsis',
          hint: 'Resumen de la historia, sus personajes y su conflicto principal.',
        },
        Storyline: {
          label: 'Storyline',
          hint: 'La historia condensada en una línea narrativa.',
        },
        Logline: {
          label: 'Logline',
          hint: 'Protagonista + objetivo + conflicto + elemento diferencial.',
        },
      },
      totalWords: (t) => `Total: ${t} palabras en las cuatro fichas`,
      saveWord: 'Guardar en Word…',
      saveWordTooltip: 'Exporta las cuatro fichas a un documento .docx (Ctrl+Shift+E)',
      accentHint: "Atajo de acentos: vocal + ' · n + ' → ñ",
      placeholder: (label) => `Escribe aquí el ${label.toLowerCase()} de tu historia…`,
      counts: (w, par, c) => `${w} palabras · ${par} párrafos · ${c} caracteres`,
    },
    spell: {
      buttonTooltip: 'Revisión ortográfica e idiomas',
      off: 'Ortografía off',
      loadingTag: (tag) => `Cargando ${tag}…`,
      title: 'Corrector Hunspell',
      moreCount: (n) => ` + ${n} más`,
      languagesBtn: 'Idiomas',
      disabledHint: 'La revisión ortográfica está desactivada. Actívala desde «Idiomas».',
      loadingDict: 'Cargando diccionario…',
      noErrors: 'Sin errores ortográficos detectados.',
      ofCount: (c, t) => `${c} de ${t}`,
      jumpWordTitle: 'Ir a la palabra',
      prevErrorAria: 'Error anterior',
      nextErrorAria: 'Siguiente error',
      suggestions: 'Sugerencias',
      noSuggestions: 'No hay sugerencias para esta palabra.',
      noSuggestionsShort: 'Sin sugerencias disponibles.',
      ignore: 'Ignorar',
      addToDict: 'Al diccionario',
      dictShort: 'Diccionario',
      menuLabel: (word) => `Correcciones para ${word}`,
      configTooltip: 'Configurar idiomas y diccionario',
      languages: {
        es_ES: { label: 'Español (España)', region: 'España' },
        es_MX: { label: 'Español (México)', region: 'México' },
        es_AR: { label: 'Español (Argentina)', region: 'Argentina' },
        en_US: { label: 'Inglés (EE. UU.)', region: 'EE. UU.' },
        en_GB: { label: 'Inglés (Reino Unido)', region: 'Reino Unido' },
        fr_FR: { label: 'Francés', region: 'Francia' },
        pt_BR: { label: 'Portugués (Brasil)', region: 'Brasil' },
        it_IT: { label: 'Italiano', region: 'Italia' },
      },
    },
    modals: {
      metadata: {
        title: 'Datos del proyecto',
        subtitle: 'Se incluyen en la portada al exportar el guion.',
        writer: 'Guionista',
        writerPh: 'Nombre del autor o equipo',
        version: 'Versión',
        date: 'Fecha',
        datePh: 'Ej. 2026-12-26',
        producer: 'Productora',
        producerPh: 'Opcional',
        footage: 'Tipo de metraje',
        footagePh: 'Largometraje, Cortometraje, Serie…',
        saveBtn: 'Guardar datos',
      },
      findReplace: {
        title: 'Buscar y reemplazar',
        subtitle: 'Conserva los resaltados del guion al reemplazar texto.',
        find: 'Buscar',
        findPh: 'Texto a buscar…',
        replaceWith: 'Reemplazar por',
        replaceWithPh: 'Nuevo texto…',
        ignoreAccents: 'Ignorar tildes (respeta ñ)',
        findNext: 'Buscar siguiente',
        replace: 'Reemplazar',
        replaceAll: 'Reemplazar todos',
        noneFound: 'No se encontraron coincidencias.',
        findFirst: 'Busca primero una coincidencia para reemplazar.',
        replacedOne: 'Reemplazo aplicado conservando los resaltados.',
        replacedAll: (n) => `Se reemplazaron ${n} coincidencias.`,
      },
      highlights: {
        title: 'Categorías de resaltado',
        subtitle: 'Edita nombres y colores; al renombrar se conservan los fragmentos existentes.',
        defaultName: (n) => `Categoría ${n}`,
        errAtLeastOne: 'Debe existir al menos una categoría de resaltado.',
        errAllNamed: 'Todas las categorías deben tener un nombre.',
        errDuplicate: 'No puede haber dos categorías con el mismo nombre.',
        pickColor: 'Elegir color',
        deleteCat: 'Eliminar categoría',
        addCat: 'Añadir categoría',
        paletteNames: ['Rojo', 'Naranja', 'Amarillo', 'Verde', 'Cian', 'Azul', 'Morado'],
        shadeLabels: ['Claro', 'Medio', 'Oscuro'],
      },
      formats: {
        docx: 'Documento Word (.docx)',
        pdf: 'Documento PDF (.pdf)',
        txt: 'Texto plano (.txt)',
        html: 'Página HTML (.html)',
        rtf: 'Texto enriquecido (.rtf)',
        fountain: 'Fountain (.fountain)',
        fdx: 'Final Draft (.fdx)',
      },
      sections: {
        Sinopsis: 'Sinopsis',
        Argumento: 'Argumento',
        Guion: 'Guion',
        Logline: 'Logline',
        Storyline: 'Storyline',
      },
      exportScript: {
        title: 'Exportar guion',
        subtitle: 'Selecciona el formato de salida con sangrías profesionales de guion.',
        exporting: 'Exportando…',
        exportBtn: 'Exportar',
        error: 'No se pudo exportar el guion.',
      },
      exportPartial: {
        title: 'Exportar una parte',
        subtitle: (t) => `Proyecto: ${t}`,
        sectionLabel: 'Sección',
        formatLabel: 'Formato',
        exporting: 'Exportando…',
        exportBtn: 'Exportar sección',
        error: 'No se pudo exportar la sección.',
      },
      exportComplete: {
        title: 'Exportar proyecto completo',
        subtitle:
          'Descarga un archivo .zip con carpetas por sección, copia editable .guion y metadata.json.',
        packing: 'Empaquetando…',
        downloadBtn: 'Descargar .zip',
        error: 'No se pudo generar el paquete ZIP.',
      },
      spellcheck: {
        title: 'Diccionarios e idioma',
        subtitle:
          'Idioma de la interfaz y motor Hunspell (nspell) con 8 diccionarios multilingües.',
        uiLangTitle: 'Idioma de la interfaz',
        uiLangHint: 'Se detecta automáticamente según tu sistema la primera vez.',
        activeLabel: 'Corrección ortográfica activa',
        ignoreCharsLabel: 'Ignorar automáticamente los nombres de personajes del guion',
        primaryLang: 'Idioma principal de corrección',
        extraLangsTitle: 'Idiomas adicionales (modo multilingüe)',
        extraLangsHint: 'Activa diccionarios secundarios para diálogos o términos en otros idiomas.',
        testerTitle: 'Prueba rápida del motor',
        testerPh: 'Escribe una palabra para probar…',
        correct: '✓ Correcta',
        notRecognized: '✗ No reconocida',
        suggestionsLabel: 'Sugerencias:',
        personalDict: (short, count) => `Diccionario personal · ${short} (${count})`,
        newWordPh: 'Añadir nombre propio o término…',
        emptyDict: 'Aún no has guardado palabras en este diccionario personal.',
        removeWordAria: (w) => `Quitar ${w}`,
        importInvalid: 'El archivo no contiene palabras válidas.',
        importAdded: (n) => `Se añadieron ${n} palabras nuevas al diccionario.`,
        importError: 'No se pudo leer el archivo seleccionado.',
      },
      shortcuts: {
        title: 'Atajos de teclado',
        subtitle: 'Personaliza combinaciones (ej. Ctrl+S, Ctrl+Shift+E, Alt+Home).',
        restore: 'Restaurar valores',
        duplicateErr: (a, b) => `Atajo duplicado entre «${a}» y «${b}».`,
        labels: {
          new: 'Nueva pestaña',
          open: 'Abrir proyecto',
          save: 'Guardar',
          'save-as': 'Guardar como',
          export: 'Exportar guion',
          'export-story': 'Exportar historia a Word',
          'edit-title': 'Editar título del proyecto',
          'close-tab': 'Cerrar pestaña',
          home: 'Ir al inicio',
          'view-script': 'Ir al guion',
          'view-story': 'Ir a la historia',
          'find-replace': 'Buscar y reemplazar',
          'format-action': 'Acción',
          'format-scene': 'Escena',
          'format-character': 'Personaje',
          'format-dialogue': 'Diálogo',
          'format-parenthetical': 'Acotación',
          'format-transition': 'Transición',
          'format-act': 'Acto',
          'format-seq': 'Secuencia',
          'highlight-apply': 'Resaltar selección',
          'highlight-clear': 'Borrar resaltado',
          'highlight-filter-1': 'Mostrar categoría 1',
          'highlight-filter-2': 'Mostrar categoría 2',
          'highlight-filter-3': 'Mostrar categoría 3',
          'highlight-filter-4': 'Mostrar categoría 4',
          'highlight-show-all': 'Mostrar todo',
        },
      },
      recovery: {
        title: 'Sesiones recuperables',
        subtitle: 'GuionStudio se cerró con cambios sin guardar. Puedes recuperarlos aquí.',
        newDraft: 'Borrador nuevo',
        recover: 'Recuperar',
        notNow: 'Ahora no',
      },
      unsaved: {
        title: 'Cambios sin guardar',
        body: (name) =>
          `«${name}» tiene cambios sin guardar. ¿Qué deseas hacer antes de cerrar la pestaña?`,
        discardChanges: 'Descartar cambios',
      },
      about: {
        title: 'Acerca de GuionStudio',
        version: 'Versión',
        description:
          'Editor de guiones cinematográficos con fichas narrativas, escaleta, resaltadores y exportación profesional a DOCX, PDF, HTML, RTF, Fountain y paquetes ZIP.',
        author: 'Diseño y desarrollo: Carlos A. Rguez Padrón',
      },
      templates: {
        title: 'Elige una plantilla narrativa',
        subtitle:
          'Empieza en blanco o abre un proyecto completo de ejemplo: guion, historia, fichas de escena, personajes y modelos actanciales.',
        useBtn: 'Usar plantilla',
        exampleLabel: 'Ejemplo:',
        actsStages: (acts, stages) =>
          `${acts} ${acts === 1 ? 'acto' : 'actos'} · ${stages} etapas`,
        blankBadge: 'Desde cero',
        previewStages: 'Etapas incluidas',
        items: {
          'hero-journey': {
            name: 'El viaje del héroe',
            author: 'Joseph Campbell · Christopher Vogler',
            description:
              'Transformación del protagonista a través de la separación, la iniciación y el retorno con un nuevo aprendizaje.',
          },
          'heroine-journey': {
            name: 'El viaje de la heroína',
            author: 'Maureen Murdock',
            description:
              'Recorrido interior desde la máscara impuesta y la ilusión del éxito hasta la sanación e integración de la propia identidad.',
          },
          'three-acts': {
            name: 'Estructura en tres actos',
            author: 'Syd Field',
            description:
              'Modelo clásico de planteamiento, confrontación y resolución articulado con dos puntos de giro y un punto medio.',
          },
          'save-the-cat': {
            name: '¡Salva al gato!',
            author: 'Blake Snyder',
            description:
              'Hoja de ritmos de cine comercial con detonante, trama B, punto medio, noche oscura del alma y cierre en espejo.',
          },
          'story-circle': {
            name: 'Círculo de la historia',
            author: 'Dan Harmon',
            description:
              'Ocho pasos circulares que llevan al personaje de su zona de confort a pagar un precio y regresar transformado.',
          },
          'five-acts': {
            name: 'Pirámide de Freytag (5 actos)',
            author: 'Gustav Freytag',
            description:
              'Arquitectura dramática ideal para tragedias y grandes dramas: exposición, ascenso, clímax, caída y desenlace.',
          },
          blank: {
            name: 'Guion en blanco',
            author: 'Lienzo libre',
            description:
              'Empieza una historia completamente nueva sin escenas ni textos precargados.',
          },
        },
      },
    },
    quit: {
      title: 'Tienes cambios sin guardar',
      body: 'Antes de cerrar GuionStudio, ¿guardas estos proyectos?',
      saveAll: 'Guardar todo y cerrar',
      discard: 'Cerrar sin guardar',
      finishSaving: 'Termina de guardar los proyectos nuevos y vuelve a cerrar el programa.',
    },
    update: {
      title: 'Actualizar programa',
      current: (v) => `Versión instalada: ${v}`,
      checking: 'Buscando actualizaciones…',
      upToDate: (v) => `Tienes la última versión (${v}).`,
      available: (v) => `Hay una versión nueva: ${v}.`,
      notes: 'Novedades',
      updateNow: 'Actualizar ahora',
      downloading: 'Descargando…',
      installing: 'Instalando…',
      passwordHint: 'El sistema te pedirá tu contraseña para instalarla.',
      saveFirst: 'Guarda tus cambios antes de actualizar: el programa se reiniciará.',
      doneRestart: 'Actualizado. Reinicia GuionStudio para usar la versión nueva.',
      restartNow: 'Reiniciar ahora',
      closing: 'Instalando: GuionStudio se cerrará y se volverá a abrir solo.',
      androidDone: 'Se ha abierto el instalador de Android: pulsa «Instalar».',
      androidUnknown: 'Si el móvil lo pide, permite «instalar apps de esta fuente» para GuionStudio (solo la primera vez).',
      iosAvailable: 'Para actualizar en iPhone o iPad:',
      iosSteps: ['En tu Mac, abre la página de GuionStudio y pulsa «iPhone · iPad» para descargar el proyecto nuevo.', 'Ábrelo en Xcode, conecta tu iPhone o iPad con el cable y pulsa ▶.', 'La app se actualiza sin perder tus proyectos.'],
      webHint: 'Descarga la versión nueva desde la página de GuionStudio.',
      openPage: 'Abrir la página de descargas',
      retry: 'Reintentar',
    },
    backups: {
      title: 'Copias de seguridad',
      size: (size) => `ocupan ${size}`,
      kinds: { original: 'Original anterior a la 4.0', fichas: 'Últimas fichas', version: 'Versión anterior', mezcla: 'Antes de mezclar' },
      from: (who) => `de ${who}`,
      open: 'Abrir',
      remove: 'Borrar',
      confirm: '¿Borrar esta copia? No se puede deshacer',
      empty: 'Todavía no hay copias de este proyecto',
      note: 'Se guardan las 5 últimas y el original. No se sincronizan.',
      copyTitle: (title) => `${title} (copia)`,
    },
    board: {
      title: 'Tablero',
      script: 'Guion',
      scene: (n) => `Escena ${n}`,
      scenes: (n) => (n === 1 ? '1 escena' : `${n} escenas`),
      pages: (n) => `${String(n).replace('.', ',')} pág.`,
      idea: 'Idea',
      ideaText: 'La idea',
      ideaPlaceholder: 'Una línea basta: «Ana descubre la carta»',
      summary: 'Resumen',
      summaryEmpty: 'Escribe tu resumen, o deja que salga el principio de la escena',
      notes: 'Notas',
      notesPlaceholder: 'Lo que quieras recordar de esta escena',
      hasNotes: 'Con notas',
      color: 'Color',
      noColor: 'Sin color',
      colorNames: ['Rojo', 'Naranja', 'Amarillo', 'Verde', 'Azul', 'Morado', 'Gris'],
      status: 'Estado',
      statuses: { idea: 'Idea', draft: 'Borrador', done: 'Lista' },
      moveTo: 'Mover a',
      noAct: 'Sin acto',
      loose: 'Sin colocar',
      keptText: 'Ver el texto guardado',
      remove: 'Eliminar',
      removed: 'Tarjeta eliminada',
      goToScene: 'Ir a la escena',
      provisional: 'INT. POR DEFINIR - DÍA',
      retired: 'La escena está ahora en «Sin colocar», con su texto',
      cardHint: 'Arrastra para mover. Doble clic: ir a la escena',
      sequenceHint: 'Arrastra para mover la secuencia con sus escenas',
      orderLabel: 'Orden que se ve',
      current: 'Orden actual',
      rename: 'Cambiar el nombre',
      deleteTrial: 'Eliminar esta prueba',
      deleteNote: 'El guion no cambia: solo se borra este orden de prueba.',
      trialName: (n) => `Prueba ${n}`,
      tryOther: 'Probar otro orden',
      tryNote: 'Mueve las tarjetas sin tocar el guion. Si te convence, lo aplicas.',
      nameLabel: 'Nombre de la prueba',
      create: 'Crear',
      sameAsScript: 'Igual que el guion',
      trialNote: 'El guion no cambia hasta que lo apliques',
      apply: 'Aplicar al guion',
      applied: 'El guion tiene ahora este orden',
      applyNote: 'Se deshace con un solo «Deshacer». La prueba se conserva.',
      number: 'Numerar',
      willMove: (n) => (n === 1 ? '1 escena cambia de sitio' : `${n} escenas cambian de sitio`),
      willRemove: (n) => (n === 1 ? '1 escena pasa a «Sin colocar», con su texto' : `${n} escenas pasan a «Sin colocar», con su texto`),
      willAdd: (n) => (n === 1 ? '1 tarjeta suelta entra en el guion' : `${n} tarjetas sueltas entran en el guion`),
      willReorder: 'Cambia el orden de actos o secuencias',
      emptyAct: 'Arrastra aquí una escena',
      emptyLoose: 'Trae aquí las escenas que quieras apartar, o apunta ideas. No aparecen en el guion.',
    },
    people: {
      count: (n) => (n === 1 ? '1 personaje' : `${n} personajes`),
      appears: (s, l, p) => `Sale en ${s} ${s === 1 ? 'escena' : 'escenas'} · ${l} ${l === 1 ? 'diálogo' : 'diálogos'}` + (p ? ` · sin hablar en ${p}` : ''),
      title: 'Personajes',
      wants: 'Quiere',
      needs: 'Necesita',
      notes: 'Notas',
      wantsHint: 'Lo que persigue en la película',
      needsHint: 'Lo que de verdad le hace falta',
      notesHint: 'Pasado, voz, secretos…',
      inFilm: 'En la película',
      inScene: 'En esta escena',
      noRole: 'Sin papel',
      notYet: 'Aún no aparece en el guion',
      seeScenes: 'Ver sus escenas',
      model: 'Modelo actancial',
      rename: 'Cambiar nombre',
      join: 'Unir con otro',
      remove: 'Quitar personaje',
      removed: (n) => `Has quitado a ${n}`,
      also: 'También escrito',
      separate: 'Volver a separar',
      newName: 'Nombre nuevo',
      renameLines: (n) => `${n === 1 ? 'Su diálogo cambia' : `Sus ${n} diálogos cambian`} siempre.`,
      renameHits: 'Marca dónde cambiarlo también en el resto del guion:',
      renameNone: 'No se le nombra en ningún otro sitio del guion.',
      renamed: (n) => `Ahora se llama ${n}`,
      taken: (n) => `Ya hay un personaje que se llama ${n}. Si son la misma persona, usa «Unir con otro».`,
      all: 'Marcar todos',
      none: 'Quitar todos',
      joinNote: (n) => `El que elijas pasa a ser otra forma de escribir ${n}. Se suman sus diálogos y se guarda lo escrito en las dos fichas. El guion no cambia.`,
      joinPick: '¿Con quién?',
      joined: (a, b) => `${a} y ${b} son ahora el mismo personaje`,
      add: 'Personaje nuevo',
      addHint: 'Puedes crearlo aunque todavía no hable en el guion.',
      name: 'Nombre',
      create: 'Crear',
      empty: 'Aquí salen los personajes que hablan en tu guion. También puedes crear los que aún no aparecen.',
      list: 'Lista',
      card: 'Ficha del personaje',
      nobody: 'Pon el cursor en un personaje o en su diálogo',
      cast: 'Personajes',
      castAdd: 'Añadir a quien está sin hablar…',
      castRemove: (n) => `Quitar a ${n} de la escena`,
      focus: (n) => `Escenas de ${n}`,
      focusEnd: 'Ver todas',
      turn: 'Aquí alguien cambia de función',
      models: 'Modelos',
      journey: 'Recorrido',
      modelNew: 'Modelo nuevo',
      modelSubject: '¿Quién es el sujeto?',
      modelSubjectNote: 'El modelo se mira desde ese personaje: qué busca, quién ayuda y quién estorba.',
      modelName: 'Nombre del modelo',
      modelEmpty: 'El modelo actancial muestra qué función cumple cada uno: quién busca algo, quién ayuda y quién lo impide. Empieza por tu protagonista.',
      modelDelete: 'Quitar modelo',
      modelDeleted: (n) => `Has quitado el modelo ${n}`,
      modelRename: 'Cambiar el nombre del modelo',
      film: 'Toda la película',
      where: 'Dónde',
      changed: 'Cambia aquí',
      asFilm: 'Como en la película',
      allAsFilm: 'Dejar toda la escena como en la película',
      blank: 'Empezar desde cero',
      blankOn: 'Esta escena no sigue a la película',
      follows: 'Esta escena sigue a la película. Lo que cambies aquí solo cambia aquí.',
      addTo: 'Añadir',
      pick: 'Personaje o idea',
      addIdea: (n) => `Añadir la idea «${n}»`,
      takeOff: (n) => `Quitar ${n}`,
      pdf: 'Guardar PDF',
      scene: 'Escena',
      journeyNote: 'En amarillo, donde cumple otra función que en su escena anterior. Pulsa una casilla para ir a la escena.',
      journeyEmpty: 'Pon a alguien en el modelo y aquí verás su función escena a escena.',
      goScene: (n) => `Ir a la escena ${n}`,
      roles: { sender: 'Destinador', object: 'Objeto', receiver: 'Destinatario', helper: 'Ayudante', subject: 'Sujeto', opponent: 'Oponente' },
      short: { sender: 'Dr', object: 'Ob', receiver: 'Do', helper: 'Ay', subject: 'S', opponent: 'Op' },
      help: { sender: 'Quien o lo que empuja a actuar', object: 'Lo que se busca', receiver: 'Quien se beneficia si se consigue', helper: 'Quien o lo que lo favorece', subject: 'Quien busca el objeto', opponent: 'Quien o lo que lo impide' },
      axes: ['Eje del saber o la comunicación', 'Eje del deseo', 'Eje del poder'],
    },
    merge: {
      title: 'Elegir versión',
      banner: (n) => n === 1 ? 'Hay 1 decisión pendiente: algo cambió en dos sitios a la vez' : `Hay ${n} decisiones pendientes: algo cambió en dos sitios a la vez`,
      decide: 'Decidir',
      hide: 'Ahora no',
      progress: (i, n) => `${i} de ${n}`,
      order: 'Orden de las escenas',
      projectTitle: 'Título del proyecto',
      category: 'Color de resaltado',
      other: 'Otro dato',
      fields: { wants: 'Quiere', needs: 'Necesita', name: 'Nombre', notes: 'Notas', summary: 'Resumen', color: 'Color', status: 'Estado', guionista: 'Guionista', version: 'Versión', fecha: 'Fecha', productora: 'Productora', metraje: 'Tipo de metraje' },
      gone: 'Aquí se borró',
      empty: 'Vacío',
      words: (n) => n === 1 ? '1 palabra' : `${n} palabras`,
      keep: 'Quedarme con esta',
      accept: 'Dejarla borrada',
      both: 'Quedarme con las dos',
      bothScene: 'La segunda se guarda en «Sin colocar», fuera del guion.',
      bothFile: 'Se guardará lo tuyo en un archivo nuevo.',
      later: 'Decidir después',
      forRest: 'Para todo lo que falta:',
      always: (name) => `Siempre ${name}`,
      confirmAlways: (name, n, changes) => `${name}: ${n === 1 ? '1 decisión' : `${n} decisiones`}, ${changes === 1 ? '1 cambia' : `${changes} cambian`} lo que hay ahora. ¿Seguir?`,
      undo: 'Deshacer la última',
      done: 'No queda nada por decidir.',
      joined: (who) => `Se han juntado los cambios de ${who}.`,
      left: (n) => n === 1 ? 'Queda 1 por decidir.' : `Quedan ${n} por decidir.`,
      undone: 'Se ha deshecho la mezcla.',
      cannotUndo: 'Has seguido escribiendo: la versión de antes está en «Copias de seguridad».',
      thisDevice: 'Este equipo',
      folder: 'Carpeta madre',
      otherProgram: 'Otro programa',
      fileChanged: (name) => `«${name}» ha cambiado con otro programa.`,
    },
    lanMerge: {
      totalNote: 'Junta lo que ha cambiado en los dos; lo dudoso te lo pregunta',
      oldPc: 'Este PC tiene una versión anterior a la 4.0. Se puede sincronizar, pero no abras y guardes allí el proyecto: se perderían las fichas.',
      oldPhone: 'Este móvil tiene una versión anterior a la 4.0: se copiará sin juntar los cambios. Lo que se sustituya se guarda antes.',
      joins: 'Se juntan',
      joinsLine: (phone, pc, pending) => `Del móvil: ${phone} · del PC: ${pc}${pending ? ` · por decidir: ${pending}` : ''}`,
      differ: (n) => n === 1 ? '1 archivo es distinto en los dos equipos' : `${n} archivos son distintos en los dos equipos`,
      differNote: 'Elige con cuál te quedas. Sin elegir, no se toca ninguno.',
      reasons: { 'otro-proyecto': 'son proyectos distintos con el mismo nombre', danado: 'uno de los dos no se puede leer' },
      choices: { pc: 'PC', movil: 'Móvil', 'los-dos': 'Los dos', despues: 'Después' },
      all: 'Para todos:',
      changed: 'ha cambiado',
      remade: 'se rehace',
      renamed: 'cambia de nombre',
      later: (n) => n === 1 ? 'Queda 1 archivo por elegir: se preguntará la próxima vez.' : `Quedan ${n} archivos por elegir: se preguntará la próxima vez.`,
      decide: 'Abre el proyecto y pulsa «Decidir» para elegir lo que falta, en este equipo o en el otro.',
    },
    versions: {
      title: 'Limpiar versiones',
      subtitle: 'Versiones muy parecidas del mismo documento. Deja marcadas las que quieras conservar.',
      newest: 'la más nueva',
      similar: (percent) => `${percent} % igual que la más nueva`,
      remove: (n) => `Mover a la papelera (${n})`,
      removeForever: (n) => `Borrar para siempre (${n})`,
      none: 'No hay versiones parecidas.',
      reading: (done, total) => `Leyendo archivos: ${done} de ${total}…`,
      done: (n) => n === 1 ? 'Se ha quitado 1 versión.' : `Se han quitado ${n} versiones.`,
    },
    toasts: {
      welcomeOpened: 'Se abrió el ejemplo de Shrek con 3 actos y las 12 etapas del viaje del héroe.',
      templateOpened: (name, story) =>
        story
          ? `Se abrió la plantilla «${name}» (${story}).`
          : 'Se abrió un guion en blanco.',
      alreadyOpen: (name) => `«${name}» ya está abierto.`,
      readFileFailed: 'No se pudo leer el archivo seleccionado.',
      removedRecent: (name) => `«${name}» se quitó de recientes.`,
      savedAs: (name) => `Proyecto guardado como «${name}».`,
      storyExported: (name) => `Historia exportada como «${name}».`,
      storyExportFailed: 'No se pudo exportar la historia.',
      wordIgnored: (word) => `«${word}» se ignorará en esta sesión.`,
      wordAdded: (word) => `«${word}» añadida al diccionario personal.`,
      scriptExported: (name) => `Guion exportado como «${name}».`,
      sectionExported: (name) => `Sección exportada como «${name}».`,
      zipExported: (name) => `Paquete completo descargado como «${name}».`,
      shortcutsUpdated: 'Atajos de teclado actualizados.',
      recovered: (name) => `Se recuperó «${name}».`,
      uiLangChanged: (langName) => `Idioma de la interfaz cambiado a ${langName}.`,
      cardsLost: 'Este proyecto tenía fichas que ya no están. ¿Las recuperas?',
      cardsLostOnSave: 'Este proyecto tenía fichas que ya no están. Hasta que elijas, no se guarda en la Carpeta madre. ¿Las recuperas?',
      projectReplaced: 'La Carpeta madre tenía otra versión de este proyecto. Se ha guardado el tuyo y queda una copia de la otra.',
      fileChanged: (name) => `Alguien ha puesto otro proyecto en «${name}». No se ha tocado: guarda el tuyo con otro nombre.`,
      seeBackups: 'Ver copias',
      alreadyOpenOther: (name) => `«${name}» ya está abierto, pero este archivo es distinto.`,
      openAsCopy: 'Abrir como copia',
      cardsRecover: 'Recuperar',
      cardsWithout: 'Seguir sin ellas',
      cardsRecovered: 'Fichas recuperadas.',
      backupFailed: (reason) => `No se pudo hacer la copia de seguridad: ${reason}`,
      projectFileFailed: (reason) => `El proyecto no se guardó en la Carpeta madre: ${reason}`,
    },
  },

  en: {
    common: {
      untitled: 'Untitled',
      cancel: 'Cancel',
      save: 'Save',
      close: 'Close',
      done: 'Done',
      apply: 'Apply',
      add: 'Add',
      undo: 'Undo',
      redo: 'Redo',
      remove: 'Remove',
      discard: 'Discard',
      import: 'Import',
      export: 'Export',
      all: 'All',
      empty: 'empty',
      available: 'available',
      closeNotice: 'Dismiss notice',
      unsavedChanges: 'Unsaved changes',
      modified: 'Modified',
      project: 'project',
      projects: 'projects',
      word: 'word',
      words: 'words',
      page: 'page',
      pages: 'pages',
      paragraph: 'paragraph',
      paragraphs: 'paragraphs',
      line: 'line',
      lines: 'lines',
      char: 'character',
      chars: 'characters',
      match: 'match',
      matches: 'matches',
      error: 'error',
      errors: 'errors',
    },
    topBar: {
      hideSidebar: 'Hide sidebar',
      showSidebar: 'Show sidebar',
      script: 'Script',
      board: 'Board',
      story: 'Story',
      refs: 'Media',
      titlePlaceholder: 'Project title (F2)',
      titleAria: 'Project title',
      titleButton: 'Title',
      searchTooltip: 'Search entire project',
      paperTooltip: 'Theme and paper color',
      zoomTooltip: (z) => `Text size (${z}%)`,
      zoomAria: 'Text size',
      glassTooltip: 'Theme',
      newTooltip: 'New script (Ctrl+N)',
      newAria: 'New script',
      saveTooltip: 'Save project (.guion) (Ctrl+S)',
      saveAria: 'Save project',
      menuTooltip: 'Main menu',
    },
    tabs: {
      openTabsAria: 'Open tabs',
      home: 'Home',
      closeTab: (title) => `Close ${title}`,
    },
    paper: {
      title: 'Paper color',
      names: {
        Marfil: 'Ivory',
        Blanco: 'White',
        Sepia: 'Sepia',
        'Verde suave': 'Soft green',
        Gris: 'Gray',
        Noche: 'Night',
      },
    },
    zoom: {
      title: 'Text size',
      reset: 'Default view',
    },
    glass: {
      transparency: 'Transparency',
      brightness: 'Brightness',
      reset: 'Reset',
      appearance: 'Appearance',
      system: 'System',
      light: 'Light',
      dark: 'Dark',
    },
    menu: {
      home: 'Home',
      homeShortcut: 'Alt+Home',
      newScript: 'New script',
      open: 'Open…',
      editTitle: 'Project title',
      metadata: 'Project details…',
      closeTab: 'Close tab',
      save: 'Save (.guion)',
      saveAs: 'Save as…',
      exportProject: 'Export complete project…',
      exportScript: 'Export script…',
      exportStoryWord: 'Export story to Word…',
      viewScript: 'Script workspace',
      viewStory: 'Story workspace',
      findReplace: 'Find and replace…',
      spellcheck: 'Dictionaries & languages…',
      shortcuts: 'Keyboard shortcuts…',
      lanSync: 'LAN sync…',
      backups: 'Backup copies…',
      about: 'About GuionStudio',
      update: 'Update app…',
    },
    search: {
      placeholder: 'Search entire project',
      closeAria: 'Close search',
      hint: 'Type a word (ignores accents, respects ñ)',
      maxShown: ' (max shown)',
      fileLabel: 'File',
      unsaved: 'unsaved',
      scriptSource: 'Script',
    },
    home: {
      eyebrow: 'The art of storytelling',
      subtitle:
        'A calm workspace to imagine, structure, and write stories for the screen, with story sheets, step outline, highlighters, and professional export.',
      newScript: 'Create new script',
      openProject: 'Open project',
      recentTitle: 'Recent projects',
      emptyRecentsBefore: 'No recent projects yet. Create a script or open a ',
      emptyRecentsOr: ' or ',
      emptyRecentsAfter: ' file to get started.',
      removeRecentTitle: 'Remove from list (keeps the file)',
      removeRecentAria: (n) => `Remove ${n}`,
      projectActions: 'Project actions',
      exportComplete: 'Export full',
      exportPartial: 'Export section',
      shortcutsFooter:
        'Ctrl+N new script · Ctrl+O open · Ctrl+S save · Alt+Home home · Ctrl+Shift+H story view · F2 edit title',
    },
    structure: {
      tabs: {
        outline: 'Outline',
        escaleta: 'Step outline',
        characters: 'Characters',
        locations: 'Locations',
      },
      emptyOutline: () => '',
      emptyOutlinePrefix: 'No structure yet. Add an act with ',
      emptyOutlineMid1: ', a sequence with ',
      emptyOutlineMid2: ' or a scene with ',
      emptyOutlineEnd: '.',
      actExample: 'ACT 1',
      seqExample: 'SEQUENCE 1',
      sceneExample: 'INT. PLACE - DAY',
      typeTag: { ACT: 'Act', SEQ: 'Seq', SCENE: 'Sc' },
      moveUp: 'Move up',
      moveUpDisabled: 'Cannot move higher',
      moveDown: 'Move down',
      moveDownDisabled: 'Cannot move lower',
      dragHint: 'Click: go here · Drag to move it',
      moveInBoard: 'The step outline is for reference only. To move scenes, use the Board.',
      goToBoard: 'Go to the Board',
      emptyEscaleta: 'The step outline will appear here once you add scene headings.',
      scenePrefix: 'Scene',
      emptyCharacters:
        'No characters yet. Type a name in uppercase above their dialogue to list them here.',
      emptyLocations: 'No locations yet. Create a scene with INT. or EXT. to list it here.',
      jumpNextTitle: 'Click to jump to next occurrence',
    },
    editor: {
      formatLabels: {
        ACTION: 'Action',
        SCENE: 'Scene',
        CHARACTER: 'Character',
        DIALOGUE: 'Dialogue',
        PARENTHETICAL: 'Parenthetical',
        TRANSITION: 'Transition',
        ACT: 'Act',
        SEQ: 'Sequence',
      },
      formatTooltip: (label, sc) => `Format as ${label} (${sc})`,
      printPreview: 'Print preview',
      printPreviewTitle: 'Preview screenplay page',
      backToEditor: 'Edit',
      backToEditorTitle: 'Back to editor',
      placeholder: 'Start with ACT 1, INT. PLACE - DAY, or an action line…',
      ariaLabel: 'Script editor',
      autocompleteHint: 'Suggestions · Tab or ↑↓ + Enter',
      kindCharacter: 'character',
      kindLocation: 'location',
      readingMode: (cat, n) => `Reading mode: “${cat}” (${n})`,
      copyFragments: 'Copy fragments',
      showAll: 'Show all',
      copiedFragments: (n) => `Copied ${n} highlighted fragments.`,
      copyFailed: 'Could not copy to clipboard.',
      highlightCatAria: 'Highlight category',
      highlight: 'Highlight',
      highlightTooltip: 'Highlight selection (Ctrl+Alt+H)',
      showKeyboard: 'Show keyboard',
      hideKeyboard: 'Hide keyboard',
      clearHighlight: 'Erase',
      clearHighlightTooltip: 'Remove highlight from selection (Ctrl+Alt+B)',
      view: 'View',
      onlyCat: (cat) => `Only: ${cat}`,
      viewOnly: 'Show only',
      showAllTooltip: 'Show and edit all text (Ctrl+Alt+0)',
      manageCatsTitle: 'Manage categories and colors',
      manageCatsAria: 'Manage categories',
      selectTextToHighlight: 'Highlighter brush on: drag over the text to highlight it. Esc to finish.',
      selectTextToClear: 'Eraser brush on: drag over the text to remove its highlight. Esc to finish.',
      clickAllBeforeFormat: 'Click “All” before changing formatting.',
      counts: (w, p, par, l, c) =>
        `${w} words · ${p} pages · ${par} paragraphs · ${l} lines · ${c} chars`,
    },
    story: {
      sidebarTitle: 'Story development',
      sections: {
        Argumento: {
          label: 'Treatment',
          hint: 'Full narrative development: events, causality, and progression.',
        },
        Sinopsis: {
          label: 'Synopsis',
          hint: 'Summary of the story, main characters, and central conflict.',
        },
        Storyline: {
          label: 'Storyline',
          hint: 'The entire story condensed into a single narrative line.',
        },
        Logline: {
          label: 'Logline',
          hint: 'Protagonist + goal + conflict + unique hook.',
        },
      },
      totalWords: (t) => `Total: ${t} words across all four sheets`,
      saveWord: 'Save as Word…',
      saveWordTooltip: 'Export all four sheets to a .docx document (Ctrl+Shift+E)',
      accentHint: "Accent shortcut: vowel + ' · n + ' → ñ",
      placeholder: (label) => `Write your story's ${label.toLowerCase()} here…`,
      counts: (w, par, c) => `${w} words · ${par} paragraphs · ${c} chars`,
    },
    spell: {
      buttonTooltip: 'Spellcheck and languages',
      off: 'Spellcheck off',
      loadingTag: (tag) => `Loading ${tag}…`,
      title: 'Hunspell Checker',
      moreCount: (n) => ` + ${n} more`,
      languagesBtn: 'Languages',
      disabledHint: 'Spellchecking is turned off. Enable it under “Languages”.',
      loadingDict: 'Loading dictionary…',
      noErrors: 'No spelling errors detected.',
      ofCount: (c, t) => `${c} of ${t}`,
      jumpWordTitle: 'Jump to word',
      prevErrorAria: 'Previous error',
      nextErrorAria: 'Next error',
      suggestions: 'Suggestions',
      noSuggestions: 'No suggestions for this word.',
      noSuggestionsShort: 'No suggestions available.',
      ignore: 'Ignore',
      addToDict: 'Add to dict',
      dictShort: 'Dictionary',
      menuLabel: (word) => `Corrections for ${word}`,
      configTooltip: 'Configure languages and dictionary',
      languages: {
        es_ES: { label: 'Spanish (Spain)', region: 'Spain' },
        es_MX: { label: 'Spanish (Mexico)', region: 'Mexico' },
        es_AR: { label: 'Spanish (Argentina)', region: 'Argentina' },
        en_US: { label: 'English (US)', region: 'US' },
        en_GB: { label: 'English (UK)', region: 'UK' },
        fr_FR: { label: 'French', region: 'France' },
        pt_BR: { label: 'Portuguese (Brazil)', region: 'Brazil' },
        it_IT: { label: 'Italian', region: 'Italy' },
      },
    },
    modals: {
      metadata: {
        title: 'Project details',
        subtitle: 'Included on the title page when exporting the script.',
        writer: 'Screenwriter',
        writerPh: 'Author or team name',
        version: 'Version',
        date: 'Date',
        datePh: 'e.g. 2026-12-26',
        producer: 'Production company',
        producerPh: 'Optional',
        footage: 'Format / runtime',
        footagePh: 'Feature film, Short film, Series…',
        saveBtn: 'Save details',
      },
      findReplace: {
        title: 'Find and replace',
        subtitle: 'Preserves script highlights when replacing text.',
        find: 'Find',
        findPh: 'Text to find…',
        replaceWith: 'Replace with',
        replaceWithPh: 'New text…',
        ignoreAccents: 'Ignore accents (keeps ñ)',
        findNext: 'Find next',
        replace: 'Replace',
        replaceAll: 'Replace all',
        noneFound: 'No matches found.',
        findFirst: 'Find a match first before replacing.',
        replacedOne: 'Replaced while keeping highlights intact.',
        replacedAll: (n) => `Replaced ${n} matches.`,
      },
      highlights: {
        title: 'Highlight categories',
        subtitle: 'Edit names and colors; renaming preserves existing ranges.',
        defaultName: (n) => `Category ${n}`,
        errAtLeastOne: 'At least one highlight category must exist.',
        errAllNamed: 'All categories must have a name.',
        errDuplicate: 'Two categories cannot share the same name.',
        pickColor: 'Pick color',
        deleteCat: 'Delete category',
        addCat: 'Add category',
        paletteNames: ['Red', 'Orange', 'Yellow', 'Green', 'Cyan', 'Blue', 'Purple'],
        shadeLabels: ['Light', 'Medium', 'Dark'],
      },
      formats: {
        docx: 'Word document (.docx)',
        pdf: 'PDF document (.pdf)',
        txt: 'Plain text (.txt)',
        html: 'HTML page (.html)',
        rtf: 'Rich text (.rtf)',
        fountain: 'Fountain (.fountain)',
        fdx: 'Final Draft (.fdx)',
      },
      sections: {
        Sinopsis: 'Synopsis',
        Argumento: 'Treatment',
        Guion: 'Script',
        Logline: 'Logline',
        Storyline: 'Storyline',
      },
      exportScript: {
        title: 'Export script',
        subtitle: 'Choose an output format with standard screenplay margins.',
        exporting: 'Exporting…',
        exportBtn: 'Export',
        error: 'Could not export the script.',
      },
      exportPartial: {
        title: 'Export section',
        subtitle: (t) => `Project: ${t}`,
        sectionLabel: 'Section',
        formatLabel: 'Format',
        exporting: 'Exporting…',
        exportBtn: 'Export section',
        error: 'Could not export the section.',
      },
      exportComplete: {
        title: 'Export complete project',
        subtitle:
          'Download a .zip archive with section folders, an editable .guion copy, and metadata.json.',
        packing: 'Packaging…',
        downloadBtn: 'Download .zip',
        error: 'Could not generate the ZIP archive.',
      },
      spellcheck: {
        title: 'Dictionaries & language',
        subtitle:
          'Interface language and built-in Hunspell engine (nspell) with 8 multilingual dictionaries.',
        uiLangTitle: 'Interface language',
        uiLangHint: 'Automatically matches your system language on first launch.',
        activeLabel: 'Spellcheck enabled',
        ignoreCharsLabel: 'Automatically ignore character names from the script',
        primaryLang: 'Primary spellcheck language',
        extraLangsTitle: 'Additional languages (multilingual mode)',
        extraLangsHint: 'Enable extra dictionaries for dialogues or terms in other languages.',
        testerTitle: 'Quick engine test',
        testerPh: 'Type a word to check…',
        correct: '✓ Correct',
        notRecognized: '✗ Not recognized',
        suggestionsLabel: 'Suggestions:',
        personalDict: (short, count) => `Personal dictionary · ${short} (${count})`,
        newWordPh: 'Add proper noun or custom term…',
        emptyDict: 'No words saved in this personal dictionary yet.',
        removeWordAria: (w) => `Remove ${w}`,
        importInvalid: 'The file contains no valid words.',
        importAdded: (n) => `Added ${n} new words to the dictionary.`,
        importError: 'Could not read the selected file.',
      },
      shortcuts: {
        title: 'Keyboard shortcuts',
        subtitle: 'Customize combinations (e.g. Ctrl+S, Ctrl+Shift+E, Alt+Home).',
        restore: 'Restore defaults',
        duplicateErr: (a, b) => `Duplicate shortcut between “${a}” and “${b}”.`,
        labels: {
          new: 'New tab',
          open: 'Open project',
          save: 'Save',
          'save-as': 'Save as',
          export: 'Export script',
          'export-story': 'Export story to Word',
          'edit-title': 'Edit project title',
          'close-tab': 'Close tab',
          home: 'Go home',
          'view-script': 'Go to script',
          'view-story': 'Go to story',
          'find-replace': 'Find and replace',
          'format-action': 'Action',
          'format-scene': 'Scene',
          'format-character': 'Character',
          'format-dialogue': 'Dialogue',
          'format-parenthetical': 'Parenthetical',
          'format-transition': 'Transition',
          'format-act': 'Act',
          'format-seq': 'Sequence',
          'highlight-apply': 'Highlight selection',
          'highlight-clear': 'Erase highlight',
          'highlight-filter-1': 'Show category 1',
          'highlight-filter-2': 'Show category 2',
          'highlight-filter-3': 'Show category 3',
          'highlight-filter-4': 'Show category 4',
          'highlight-show-all': 'Show all',
        },
      },
      recovery: {
        title: 'Recoverable sessions',
        subtitle: 'GuionStudio closed with unsaved changes. You can recover them here.',
        newDraft: 'New draft',
        recover: 'Recover',
        notNow: 'Not now',
      },
      unsaved: {
        title: 'Unsaved changes',
        body: (name) =>
          `“${name}” has unsaved changes. What would you like to do before closing this tab?`,
        discardChanges: 'Discard changes',
      },
      about: {
        title: 'About GuionStudio',
        version: 'Version',
        description:
          'Screenplay editor featuring story sheets, step outline, highlighters, and professional export to DOCX, PDF, HTML, RTF, Fountain, and ZIP packages.',
        author: 'Design & development: Carlos A. Rguez Padrón',
      },
      templates: {
        title: 'Choose a narrative template',
        subtitle:
          'Start blank or open a complete sample project: script, story, scene cards, characters and actantial models. The samples are in Spanish.',
        useBtn: 'Use template',
        exampleLabel: 'Example:',
        actsStages: (acts, stages) =>
          `${acts} ${acts === 1 ? 'act' : 'acts'} · ${stages} stages`,
        blankBadge: 'From scratch',
        previewStages: 'Included stages',
        items: {
          'hero-journey': {
            name: 'Hero’s Journey',
            author: 'Joseph Campbell · Christopher Vogler',
            description:
              'The protagonist’s transformation across separation, initiation, and return with hard-earned wisdom.',
          },
          'heroine-journey': {
            name: 'Heroine’s Journey',
            author: 'Maureen Murdock',
            description:
              'An inner path from an imposed mask and illusion of success toward healing and integrating true identity.',
          },
          'three-acts': {
            name: 'Three-Act Structure',
            author: 'Syd Field',
            description:
              'Classic setup, confrontation, and resolution shaped around two plot points and a midpoint.',
          },
          'save-the-cat': {
            name: 'Save the Cat!',
            author: 'Blake Snyder',
            description:
              'Feature-film beat sheet with catalyst, B-story, midpoint, dark night of the soul, and mirror finale.',
          },
          'story-circle': {
            name: 'Story Circle',
            author: 'Dan Harmon',
            description:
              'Eight circular steps taking a character out of comfort to pay a heavy price and return changed.',
          },
          'five-acts': {
            name: 'Freytag’s Pyramid (5 Acts)',
            author: 'Gustav Freytag',
            description:
              'Dramatic architecture built for tragedies and sweeping dramas: exposition, rising action, climax, fall, and resolution.',
          },
          blank: {
            name: 'Blank screenplay',
            author: 'Empty canvas',
            description: 'Start a brand-new story with no preloaded scenes or text.',
          },
        },
      },
    },
    quit: {
      title: 'You have unsaved changes',
      body: 'Before closing GuionStudio, save these projects?',
      saveAll: 'Save all and close',
      discard: 'Close without saving',
      finishSaving: 'Finish saving the new projects and close the app again.',
    },
    update: {
      title: 'Update app',
      current: (v) => `Installed version: ${v}`,
      checking: 'Checking for updates…',
      upToDate: (v) => `You have the latest version (${v}).`,
      available: (v) => `A new version is available: ${v}.`,
      notes: 'What’s new',
      updateNow: 'Update now',
      downloading: 'Downloading…',
      installing: 'Installing…',
      passwordHint: 'Your system will ask for your password to install it.',
      saveFirst: 'Save your changes before updating: the app will restart.',
      doneRestart: 'Updated. Restart GuionStudio to use the new version.',
      restartNow: 'Restart now',
      closing: 'Installing: GuionStudio will close and reopen by itself.',
      androidDone: 'The Android installer is open: tap “Install”.',
      androidUnknown: 'If your phone asks, allow “install apps from this source” for GuionStudio (only the first time).',
      iosAvailable: 'To update on iPhone or iPad:',
      iosSteps: ['On your Mac, open the GuionStudio page and tap “iPhone · iPad” to download the new project.', 'Open it in Xcode, connect your iPhone or iPad with the cable and press ▶.', 'The app updates without losing your projects.'],
      webHint: 'Download the new version from the GuionStudio page.',
      openPage: 'Open the downloads page',
      retry: 'Try again',
    },
    backups: {
      title: 'Backup copies',
      size: (size) => `using ${size}`,
      kinds: { original: 'Original from before 4.0', fichas: 'Latest scene cards', version: 'Previous version', mezcla: 'Before merging' },
      from: (who) => `from ${who}`,
      open: 'Open',
      remove: 'Delete',
      confirm: 'Delete this copy? This cannot be undone',
      empty: 'There are no copies of this project yet',
      note: 'The 5 most recent copies and the original are kept. They are not synced.',
      copyTitle: (title) => `${title} (copy)`,
    },
    board: {
      title: 'Board',
      script: 'Script',
      scene: (n) => `Scene ${n}`,
      scenes: (n) => (n === 1 ? '1 scene' : `${n} scenes`),
      pages: (n) => `${String(n)} pp.`,
      idea: 'Idea',
      ideaText: 'The idea',
      ideaPlaceholder: 'One line is enough: “Ana finds the letter”',
      summary: 'Summary',
      summaryEmpty: 'Write your own summary, or leave the start of the scene',
      notes: 'Notes',
      notesPlaceholder: 'Anything you want to remember about this scene',
      hasNotes: 'Has notes',
      color: 'Color',
      noColor: 'No color',
      colorNames: ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Gray'],
      status: 'Status',
      statuses: { idea: 'Idea', draft: 'Draft', done: 'Ready' },
      moveTo: 'Move to',
      noAct: 'No act',
      loose: 'Unplaced',
      keptText: 'See the saved text',
      remove: 'Delete',
      removed: 'Card deleted',
      goToScene: 'Go to scene',
      provisional: 'INT. TO BE DEFINED - DAY',
      retired: 'The scene is now in “Unplaced”, with its text',
      cardHint: 'Drag to move. Double click: go to the scene',
      sequenceHint: 'Drag to move the sequence with its scenes',
      orderLabel: 'Order shown',
      current: 'Current order',
      rename: 'Rename',
      deleteTrial: 'Delete this trial',
      deleteNote: 'The script does not change: only this trial order is deleted.',
      trialName: (n) => `Trial ${n}`,
      tryOther: 'Try another order',
      tryNote: 'Move the cards without touching the script. If you like it, apply it.',
      nameLabel: 'Trial name',
      create: 'Create',
      sameAsScript: 'Same as the script',
      trialNote: 'The script does not change until you apply it',
      apply: 'Apply to script',
      applied: 'The script now has this order',
      applyNote: 'A single “Undo” reverts it. The trial is kept.',
      number: 'Number',
      willMove: (n) => (n === 1 ? '1 scene changes place' : `${n} scenes change place`),
      willRemove: (n) => (n === 1 ? '1 scene moves to “Unplaced”, with its text' : `${n} scenes move to “Unplaced”, with their text`),
      willAdd: (n) => (n === 1 ? '1 loose card enters the script' : `${n} loose cards enter the script`),
      willReorder: 'The order of acts or sequences changes',
      emptyAct: 'Drag a scene here',
      emptyLoose: 'Bring here the scenes you want to set aside, or jot down ideas. They do not appear in the script.',
    },
    people: {
      count: (n) => (n === 1 ? '1 character' : `${n} characters`),
      appears: (s, l, p) => `In ${s} ${s === 1 ? 'scene' : 'scenes'} · ${l} ${l === 1 ? 'line' : 'lines'} of dialogue` + (p ? ` · silent in ${p}` : ''),
      title: 'Characters',
      wants: 'Wants',
      needs: 'Needs',
      notes: 'Notes',
      wantsHint: 'What they pursue in the film',
      needsHint: 'What they truly need',
      notesHint: 'Past, voice, secrets…',
      inFilm: 'In the film',
      inScene: 'In this scene',
      noRole: 'No role',
      notYet: 'Not in the script yet',
      seeScenes: 'See their scenes',
      model: 'Actantial model',
      rename: 'Rename',
      join: 'Join with another',
      remove: 'Remove character',
      removed: (n) => `${n} removed`,
      also: 'Also written as',
      separate: 'Separate again',
      newName: 'New name',
      renameLines: (n) => `${n === 1 ? 'Their dialogue cue always changes' : `Their ${n} dialogue cues always change`}.`,
      renameHits: 'Tick where else to change it in the script:',
      renameNone: 'They are not mentioned anywhere else in the script.',
      renamed: (n) => `Now called ${n}`,
      taken: (n) => `There is already a character called ${n}. If they are the same person, use “Join with another”.`,
      all: 'Tick all',
      none: 'Untick all',
      joinNote: (n) => `The one you choose becomes another way of writing ${n}. Their dialogue is added up and what you wrote on both cards is kept. The script does not change.`,
      joinPick: 'With whom?',
      joined: (a, b) => `${a} and ${b} are now the same character`,
      add: 'New character',
      addHint: 'You can create them even if they do not speak in the script yet.',
      name: 'Name',
      create: 'Create',
      empty: 'The characters who speak in your script appear here. You can also create those who are not in it yet.',
      list: 'List',
      card: 'Character card',
      nobody: 'Place the cursor on a character or their dialogue',
      cast: 'Characters',
      castAdd: 'Add someone who is there but silent…',
      castRemove: (n) => `Remove ${n} from the scene`,
      focus: (n) => `${n}’s scenes`,
      focusEnd: 'Show all',
      turn: 'Someone changes function here',
      models: 'Models',
      journey: 'Journey',
      modelNew: 'New model',
      modelSubject: 'Who is the subject?',
      modelSubjectNote: 'The model is seen from that character: what they seek, who helps and who stands in the way.',
      modelName: 'Model name',
      modelEmpty: 'The actantial model shows what function each one has: who seeks something, who helps and who prevents it. Start with your protagonist.',
      modelDelete: 'Remove model',
      modelDeleted: (n) => `Model ${n} removed`,
      modelRename: 'Rename the model',
      film: 'The whole film',
      where: 'Where',
      changed: 'Changes here',
      asFilm: 'Same as the film',
      allAsFilm: 'Make the whole scene follow the film',
      blank: 'Start from scratch',
      blankOn: 'This scene does not follow the film',
      follows: 'This scene follows the film. What you change here only changes here.',
      addTo: 'Add',
      pick: 'Character or idea',
      addIdea: (n) => `Add the idea “${n}”`,
      takeOff: (n) => `Remove ${n}`,
      pdf: 'Save PDF',
      scene: 'Scene',
      journeyNote: 'In yellow, where they have a different function from their previous scene. Click a cell to go to the scene.',
      journeyEmpty: 'Put someone in the model and you will see their function here, scene by scene.',
      goScene: (n) => `Go to scene ${n}`,
      roles: { sender: 'Sender', object: 'Object', receiver: 'Receiver', helper: 'Helper', subject: 'Subject', opponent: 'Opponent' },
      short: { sender: 'Se', object: 'Ob', receiver: 'Re', helper: 'He', subject: 'Su', opponent: 'Op' },
      help: { sender: 'Who or what sets it in motion', object: 'What is sought', receiver: 'Who gains if it is achieved', helper: 'Who or what helps', subject: 'The one who seeks the object', opponent: 'Who or what prevents it' },
      axes: ['Axis of knowledge or communication', 'Axis of desire', 'Axis of power'],
    },
    merge: {
      title: 'Choose a version',
      banner: (n) => n === 1 ? 'There is 1 pending decision: something changed in two places at once' : `There are ${n} pending decisions: something changed in two places at once`,
      decide: 'Decide',
      hide: 'Not now',
      progress: (i, n) => `${i} of ${n}`,
      order: 'Scene order',
      projectTitle: 'Project title',
      category: 'Highlight color',
      other: 'Other data',
      fields: { wants: 'Wants', needs: 'Needs', name: 'Name', notes: 'Notes', summary: 'Summary', color: 'Color', status: 'Status', guionista: 'Writer', version: 'Version', fecha: 'Date', productora: 'Production company', metraje: 'Format' },
      gone: 'Deleted here',
      empty: 'Empty',
      words: (n) => n === 1 ? '1 word' : `${n} words`,
      keep: 'Keep this one',
      accept: 'Leave it deleted',
      both: 'Keep both',
      bothScene: 'The second one goes to “Unplaced”, outside the script.',
      bothFile: 'Yours will be saved as a new file.',
      later: 'Decide later',
      forRest: 'For everything left:',
      always: (name) => `Always ${name}`,
      confirmAlways: (name, n, changes) => `${name}: ${n === 1 ? '1 decision' : `${n} decisions`}, ${changes === 1 ? '1 changes' : `${changes} change`} what is there now. Continue?`,
      undo: 'Undo last',
      done: 'Nothing left to decide.',
      joined: (who) => `Changes from ${who} have been merged.`,
      left: (n) => n === 1 ? '1 left to decide.' : `${n} left to decide.`,
      undone: 'The merge has been undone.',
      cannotUndo: 'You kept writing: the earlier version is in “Backup copies”.',
      thisDevice: 'This device',
      folder: 'Main folder',
      otherProgram: 'Another program',
      fileChanged: (name) => `“${name}” was changed by another program.`,
    },
    lanMerge: {
      totalNote: 'Merges what changed on both; asks you when in doubt',
      oldPc: 'This PC has a version older than 4.0. You can sync, but do not open and save the project there: the scene cards would be lost.',
      oldPhone: 'This phone has a version older than 4.0: files will be copied without merging changes. Anything replaced is saved first.',
      joins: 'Merging',
      joinsLine: (phone, pc, pending) => `From phone: ${phone} · from PC: ${pc}${pending ? ` · to decide: ${pending}` : ''}`,
      differ: (n) => n === 1 ? '1 file is different on each device' : `${n} files are different on each device`,
      differNote: 'Choose which one to keep. If you do not choose, neither is touched.',
      reasons: { 'otro-proyecto': 'they are different projects with the same name', danado: 'one of them cannot be read' },
      choices: { pc: 'PC', movil: 'Phone', 'los-dos': 'Both', despues: 'Later' },
      all: 'For all:',
      changed: 'changed',
      remade: 'rebuilt',
      renamed: 'renamed',
      later: (n) => n === 1 ? '1 file left to choose: you will be asked next time.' : `${n} files left to choose: you will be asked next time.`,
      decide: 'Open the project and press “Decide” to choose what is left, on this device or the other.',
    },
    versions: {
      title: 'Clean up versions',
      subtitle: 'Very similar versions of the same document. Leave ticked the ones you want to keep.',
      newest: 'the newest',
      similar: (percent) => `${percent}% the same as the newest`,
      remove: (n) => `Move to trash (${n})`,
      removeForever: (n) => `Delete forever (${n})`,
      none: 'There are no similar versions.',
      reading: (done, total) => `Reading files: ${done} of ${total}…`,
      done: (n) => n === 1 ? '1 version removed.' : `${n} versions removed.`,
    },
    toasts: {
      welcomeOpened: 'Opened the Shrek example with 3 acts and all 12 Hero’s Journey stages.',
      templateOpened: (name, story) =>
        story ? `Opened “${name}” template (${story}).` : 'Opened a blank screenplay.',
      alreadyOpen: (name) => `“${name}” is already open.`,
      readFileFailed: 'Could not read the selected file.',
      removedRecent: (name) => `Removed “${name}” from recents.`,
      savedAs: (name) => `Project saved as “${name}”.`,
      storyExported: (name) => `Story exported as “${name}”.`,
      storyExportFailed: 'Could not export the story.',
      wordIgnored: (word) => `“${word}” will be ignored for this session.`,
      wordAdded: (word) => `“${word}” added to your personal dictionary.`,
      scriptExported: (name) => `Script exported as “${name}”.`,
      sectionExported: (name) => `Section exported as “${name}”.`,
      zipExported: (name) => `Full package downloaded as “${name}”.`,
      shortcutsUpdated: 'Keyboard shortcuts updated.',
      recovered: (name) => `Recovered “${name}”.`,
      uiLangChanged: (langName) => `Interface language switched to ${langName}.`,
      cardsLost: 'This project had scene cards that are now missing. Recover them?',
      cardsLostOnSave: 'This project had scene cards that are now missing. It will not be saved in the main folder until you choose. Recover them?',
      projectReplaced: 'The main folder had another version of this project. Yours was saved and a copy of the other one was kept.',
      fileChanged: (name) => `Another project is now in “${name}”. It was left as it is: save yours under another name.`,
      seeBackups: 'See copies',
      alreadyOpenOther: (name) => `“${name}” is already open, but this file is different.`,
      openAsCopy: 'Open as a copy',
      cardsRecover: 'Recover',
      cardsWithout: 'Continue without them',
      cardsRecovered: 'Scene cards recovered.',
      backupFailed: (reason) => `Could not make the backup copy: ${reason}`,
      projectFileFailed: (reason) => `The project was not saved in the main folder: ${reason}`,
    },
  },

  fr: {
    common: {
      untitled: 'Sans titre',
      cancel: 'Annuler',
      save: 'Enregistrer',
      close: 'Fermer',
      done: 'Terminé',
      apply: 'Appliquer',
      add: 'Ajouter',
      undo: 'Annuler',
      redo: 'Rétablir',
      remove: 'Retirer',
      discard: 'Ignorer',
      import: 'Importer',
      export: 'Exporter',
      all: 'Tout',
      empty: 'vide',
      available: 'disponible',
      closeNotice: 'Fermer la notification',
      unsavedChanges: 'Modifications non enregistrées',
      modified: 'Modifié',
      project: 'projet',
      projects: 'projets',
      word: 'mot',
      words: 'mots',
      page: 'page',
      pages: 'pages',
      paragraph: 'paragraphe',
      paragraphs: 'paragraphes',
      line: 'ligne',
      lines: 'lignes',
      char: 'caractère',
      chars: 'caractères',
      match: 'résultat',
      matches: 'résultats',
      error: 'erreur',
      errors: 'erreurs',
    },
    topBar: {
      hideSidebar: 'Masquer le panneau latéral',
      showSidebar: 'Afficher le panneau latéral',
      script: 'Scénario',
      board: 'Tableau',
      story: 'Histoire',
      refs: 'Médias',
      titlePlaceholder: 'Titre du projet (F2)',
      titleAria: 'Titre du projet',
      titleButton: 'Titre',
      searchTooltip: 'Rechercher dans tout le projet',
      paperTooltip: 'Thème et couleur du papier',
      zoomTooltip: (z) => `Taille du texte (${z} %)`,
      zoomAria: 'Taille du texte',
      glassTooltip: 'Thème',
      newTooltip: 'Nouveau scénario (Ctrl+N)',
      newAria: 'Nouveau scénario',
      saveTooltip: 'Enregistrer le projet (.guion) (Ctrl+S)',
      saveAria: 'Enregistrer le projet',
      menuTooltip: 'Menu principal',
    },
    tabs: {
      openTabsAria: 'Onglets ouverts',
      home: 'Accueil',
      closeTab: (title) => `Fermer ${title}`,
    },
    paper: {
      title: 'Couleur du papier',
      names: {
        Marfil: 'Ivoire',
        Blanco: 'Blanc',
        Sepia: 'Sépia',
        'Verde suave': 'Vert doux',
        Gris: 'Gris',
        Noche: 'Nuit',
      },
    },
    zoom: {
      title: 'Taille du texte',
      reset: 'Vue par défaut',
    },
    glass: {
      transparency: 'Transparence',
      brightness: 'Luminosité',
      reset: 'Réinitialiser',
      appearance: 'Apparence',
      system: 'Système',
      light: 'Clair',
      dark: 'Sombre',
    },
    menu: {
      home: 'Accueil',
      homeShortcut: 'Alt+Début',
      newScript: 'Nouveau scénario',
      open: 'Ouvrir…',
      editTitle: 'Titre du projet',
      metadata: 'Informations du projet…',
      closeTab: 'Fermer l’onglet',
      save: 'Enregistrer (.guion)',
      saveAs: 'Enregistrer sous…',
      exportProject: 'Exporter le projet complet…',
      exportScript: 'Exporter le scénario…',
      exportStoryWord: 'Exporter l’histoire en Word…',
      viewScript: 'Espace scénario',
      viewStory: 'Espace histoire',
      findReplace: 'Rechercher et remplacer…',
      spellcheck: 'Dictionnaires et langues…',
      shortcuts: 'Raccourcis clavier…',
      lanSync: 'Synchronisation LAN…',
      backups: 'Copies de sécurité…',
      about: 'À propos de GuionStudio',
      update: 'Mettre à jour…',
    },
    search: {
      placeholder: 'Rechercher dans tout le projet',
      closeAria: 'Fermer la recherche',
      hint: 'Tapez un mot (ignore les accents, respecte ñ)',
      maxShown: ' (maximum affiché)',
      fileLabel: 'Fichier',
      unsaved: 'non enregistré',
      scriptSource: 'Scénario',
    },
    home: {
      eyebrow: 'L’art de raconter des histoires',
      subtitle:
        'Un espace pensé pour imaginer, structurer et écrire pour l’écran, avec fiches narratives, séquencier, surligneurs et export professionnel.',
      newScript: 'Créer un scénario',
      openProject: 'Ouvrir un projet',
      recentTitle: 'Projets récents',
      emptyRecentsBefore: 'Aucun projet récent. Créez un scénario ou ouvrez un fichier ',
      emptyRecentsOr: ' ou ',
      emptyRecentsAfter: ' pour commencer.',
      removeRecentTitle: 'Retirer de la liste (conserve le fichier)',
      removeRecentAria: (n) => `Retirer ${n}`,
      projectActions: 'Actions du projet',
      exportComplete: 'Exporter tout',
      exportPartial: 'Exporter une partie',
      shortcutsFooter:
        'Ctrl+N nouveau · Ctrl+O ouvrir · Ctrl+S enregistrer · Alt+Début accueil · Ctrl+Shift+H histoire · F2 titre',
    },
    structure: {
      tabs: {
        outline: 'Structure',
        escaleta: 'Séquencier',
        characters: 'Personnages',
        locations: 'Lieux',
      },
      emptyOutline: () => '',
      emptyOutlinePrefix: 'Aucune structure. Ajoutez un acte avec ',
      emptyOutlineMid1: ', une séquence avec ',
      emptyOutlineMid2: ' ou une scène avec ',
      emptyOutlineEnd: '.',
      actExample: 'ACTE 1',
      seqExample: 'SÉQUENCE 1',
      sceneExample: 'INT. LIEU - JOUR',
      typeTag: { ACT: 'Acte', SEQ: 'Séq', SCENE: 'Sc' },
      moveUp: 'Monter',
      moveUpDisabled: 'Impossible de monter plus haut',
      moveDown: 'Descendre',
      moveDownDisabled: 'Impossible de descendre plus bas',
      dragHint: 'Clic : y aller · Glisser pour la déplacer',
      moveInBoard: 'Le séquencier sert seulement à consulter. Pour déplacer les scènes, utilisez le Tableau.',
      goToBoard: 'Aller au Tableau',
      emptyEscaleta: 'Le séquencier apparaîtra ici dès que vous ajouterez des scènes.',
      scenePrefix: 'Scène',
      emptyCharacters:
        'Aucun personnage. Écrivez un nom en majuscules au-dessus d’un dialogue pour le lister ici.',
      emptyLocations: 'Aucun lieu. Créez une scène avec INT. ou EXT. pour le lister ici.',
      jumpNextTitle: 'Cliquer pour aller à l’occurrence suivante',
    },
    editor: {
      formatLabels: {
        ACTION: 'Action',
        SCENE: 'Scène',
        CHARACTER: 'Personnage',
        DIALOGUE: 'Dialogue',
        PARENTHETICAL: 'Didascalie',
        TRANSITION: 'Transition',
        ACT: 'Acte',
        SEQ: 'Séquence',
      },
      formatTooltip: (label, sc) => `Formater en ${label} (${sc})`,
      printPreview: 'Aperçu imprimé',
      printPreviewTitle: 'Aperçu de la page du scénario',
      backToEditor: 'Éditer',
      backToEditorTitle: 'Retour à l’éditeur',
      placeholder: 'Commencez par ACTE 1, INT. LIEU - JOUR ou une ligne d’action…',
      ariaLabel: 'Éditeur de scénario',
      autocompleteHint: 'Suggestions · Tab ou ↑↓ + Entrée',
      kindCharacter: 'personnage',
      kindLocation: 'lieu',
      readingMode: (cat, n) => `Mode lecture : « ${cat} » (${n})`,
      copyFragments: 'Copier les extraits',
      showAll: 'Tout afficher',
      copiedFragments: (n) => `${n} extraits surlignés copiés.`,
      copyFailed: 'Impossible de copier dans le presse-papiers.',
      highlightCatAria: 'Catégorie de surlignage',
      highlight: 'Surligner',
      highlightTooltip: 'Surligner la sélection (Ctrl+Alt+H)',
      showKeyboard: 'Afficher le clavier',
      hideKeyboard: 'Masquer le clavier',
      clearHighlight: 'Effacer',
      clearHighlightTooltip: 'Retirer le surlignage (Ctrl+Alt+B)',
      view: 'Voir',
      onlyCat: (cat) => `Seulement : ${cat}`,
      viewOnly: 'Voir seulement',
      showAllTooltip: 'Afficher et modifier tout le texte (Ctrl+Alt+0)',
      manageCatsTitle: 'Gérer les catégories et couleurs',
      manageCatsAria: 'Gérer les catégories',
      selectTextToHighlight: 'Pinceau surligneur actif : glissez sur le texte pour le surligner. Échap pour terminer.',
      selectTextToClear: 'Pinceau gomme actif : glissez sur le texte pour retirer le surlignage. Échap pour terminer.',
      clickAllBeforeFormat: 'Cliquez sur « Tout » avant de changer le format.',
      counts: (w, p, par, l, c) =>
        `${w} mots · ${p} pages · ${par} paragraphes · ${l} lignes · ${c} car.`,
    },
    story: {
      sidebarTitle: 'Développement de l’histoire',
      sections: {
        Argumento: {
          label: 'Traitement',
          hint: 'Développement narratif complet : événements, causalité et évolution.',
        },
        Sinopsis: {
          label: 'Synopsis',
          hint: 'Résumé de l’histoire, des personnages et du conflit principal.',
        },
        Storyline: {
          label: 'Storyline',
          hint: 'L’histoire condensée en une ligne narrative.',
        },
        Logline: {
          label: 'Logline',
          hint: 'Protagoniste + objectif + conflit + élément différenciant.',
        },
      },
      totalWords: (t) => `Total : ${t} mots dans les quatre fiches`,
      saveWord: 'Enregistrer en Word…',
      saveWordTooltip: 'Exporter les quatre fiches au format .docx (Ctrl+Shift+E)',
      accentHint: "Raccourci d’accents : voyelle + ' · n + ' → ñ",
      placeholder: (label) => `Écrivez ici : ${label.toLowerCase()}…`,
      counts: (w, par, c) => `${w} mots · ${par} paragraphes · ${c} car.`,
    },
    spell: {
      buttonTooltip: 'Orthographe et langues',
      off: 'Orthographe off',
      loadingTag: (tag) => `Chargement ${tag}…`,
      title: 'Correcteur Hunspell',
      moreCount: (n) => ` + ${n} autre(s)`,
      languagesBtn: 'Langues',
      disabledHint: 'La vérification orthographique est désactivée. Activez-la dans « Langues ».',
      loadingDict: 'Chargement du dictionnaire…',
      noErrors: 'Aucune faute d’orthographe détectée.',
      ofCount: (c, t) => `${c} sur ${t}`,
      jumpWordTitle: 'Aller au mot',
      prevErrorAria: 'Erreur précédente',
      nextErrorAria: 'Erreur suivante',
      suggestions: 'Suggestions',
      noSuggestions: 'Aucune suggestion pour ce mot.',
      noSuggestionsShort: 'Aucune suggestion disponible.',
      ignore: 'Ignorer',
      addToDict: 'Ajouter',
      dictShort: 'Dictionnaire',
      menuLabel: (word) => `Corrections pour ${word}`,
      configTooltip: 'Configurer les langues et le dictionnaire',
      languages: {
        es_ES: { label: 'Espagnol (Espagne)', region: 'Espagne' },
        es_MX: { label: 'Espagnol (Mexique)', region: 'Mexique' },
        es_AR: { label: 'Espagnol (Argentine)', region: 'Argentine' },
        en_US: { label: 'Anglais (É.-U.)', region: 'É.-U.' },
        en_GB: { label: 'Anglais (R.-U.)', region: 'R.-U.' },
        fr_FR: { label: 'Français', region: 'France' },
        pt_BR: { label: 'Portugais (Brésil)', region: 'Brésil' },
        it_IT: { label: 'Italien', region: 'Italie' },
      },
    },
    modals: {
      metadata: {
        title: 'Informations du projet',
        subtitle: 'Incluses sur la page de garde lors de l’export du scénario.',
        writer: 'Scénariste',
        writerPh: 'Nom de l’auteur ou de l’équipe',
        version: 'Version',
        date: 'Date',
        datePh: 'Ex. 2026-12-26',
        producer: 'Production',
        producerPh: 'Optionnel',
        footage: 'Format / durée',
        footagePh: 'Long-métrage, Court-métrage, Série…',
        saveBtn: 'Enregistrer',
      },
      findReplace: {
        title: 'Rechercher et remplacer',
        subtitle: 'Préserve les surlignages du scénario lors du remplacement.',
        find: 'Rechercher',
        findPh: 'Texte à rechercher…',
        replaceWith: 'Remplacer par',
        replaceWithPh: 'Nouveau texte…',
        ignoreAccents: 'Ignorer les accents (respecte ñ)',
        findNext: 'Suivant',
        replace: 'Remplacer',
        replaceAll: 'Tout remplacer',
        noneFound: 'Aucun résultat trouvé.',
        findFirst: 'Recherchez d’abord une occurrence.',
        replacedOne: 'Remplacement effectué en conservant les surlignages.',
        replacedAll: (n) => `${n} occurrences remplacées.`,
      },
      highlights: {
        title: 'Catégories de surlignage',
        subtitle: 'Modifiez noms et couleurs ; renommer conserve les passages existants.',
        defaultName: (n) => `Catégorie ${n}`,
        errAtLeastOne: 'Il doit y avoir au moins une catégorie.',
        errAllNamed: 'Toutes les catégories doivent avoir un nom.',
        errDuplicate: 'Deux catégories ne peuvent pas porter le même nom.',
        pickColor: 'Choisir une couleur',
        deleteCat: 'Supprimer la catégorie',
        addCat: 'Ajouter une catégorie',
        paletteNames: ['Rouge', 'Orange', 'Jaune', 'Vert', 'Cyan', 'Bleu', 'Violet'],
        shadeLabels: ['Clair', 'Moyen', 'Foncé'],
      },
      formats: {
        docx: 'Document Word (.docx)',
        pdf: 'Document PDF (.pdf)',
        txt: 'Texte brut (.txt)',
        html: 'Page HTML (.html)',
        rtf: 'Texte enrichi (.rtf)',
        fountain: 'Fountain (.fountain)',
        fdx: 'Final Draft (.fdx)',
      },
      sections: {
        Sinopsis: 'Synopsis',
        Argumento: 'Traitement',
        Guion: 'Scénario',
        Logline: 'Logline',
        Storyline: 'Storyline',
      },
      exportScript: {
        title: 'Exporter le scénario',
        subtitle: 'Choisissez le format de sortie avec les marges standard de scénario.',
        exporting: 'Export en cours…',
        exportBtn: 'Exporter',
        error: 'Impossible d’exporter le scénario.',
      },
      exportPartial: {
        title: 'Exporter une partie',
        subtitle: (t) => `Projet : ${t}`,
        sectionLabel: 'Section',
        formatLabel: 'Format',
        exporting: 'Export en cours…',
        exportBtn: 'Exporter la section',
        error: 'Impossible d’exporter la section.',
      },
      exportComplete: {
        title: 'Exporter le projet complet',
        subtitle:
          'Télécharge une archive .zip contenant chaque dossier, le fichier .guion et metadata.json.',
        packing: 'Compression…',
        downloadBtn: 'Télécharger .zip',
        error: 'Impossible de créer l’archive ZIP.',
      },
      spellcheck: {
        title: 'Dictionnaires et langue',
        subtitle:
          'Langue de l’interface et moteur Hunspell intégré (nspell) avec 8 dictionnaires.',
        uiLangTitle: 'Langue de l’interface',
        uiLangHint: 'Détectée automatiquement selon votre système au premier lancement.',
        activeLabel: 'Correction orthographique active',
        ignoreCharsLabel: 'Ignorer automatiquement les noms des personnages du scénario',
        primaryLang: 'Langue principale de correction',
        extraLangsTitle: 'Langues supplémentaires (mode multilingue)',
        extraLangsHint: 'Activez des dictionnaires secondaires pour les dialogues multilingues.',
        testerTitle: 'Test rapide du moteur',
        testerPh: 'Tapez un mot à tester…',
        correct: '✓ Correct',
        notRecognized: '✗ Non reconnu',
        suggestionsLabel: 'Suggestions :',
        personalDict: (short, count) => `Dictionnaire personnel · ${short} (${count})`,
        newWordPh: 'Ajouter un nom propre ou terme…',
        emptyDict: 'Aucun mot enregistré dans ce dictionnaire personnel.',
        removeWordAria: (w) => `Supprimer ${w}`,
        importInvalid: 'Le fichier ne contient aucun mot valide.',
        importAdded: (n) => `${n} nouveaux mots ajoutés au dictionnaire.`,
        importError: 'Impossible de lire le fichier sélectionné.',
      },
      shortcuts: {
        title: 'Raccourcis clavier',
        subtitle: 'Personnalisez les combinaisons (ex. Ctrl+S, Ctrl+Shift+E, Alt+Home).',
        restore: 'Rétablir par défaut',
        duplicateErr: (a, b) => `Raccourci en double entre « ${a} » et « ${b} ».`,
        labels: {
          new: 'Nouvel onglet',
          open: 'Ouvrir un projet',
          save: 'Enregistrer',
          'save-as': 'Enregistrer sous',
          export: 'Exporter le scénario',
          'export-story': 'Exporter l’histoire en Word',
          'edit-title': 'Modifier le titre',
          'close-tab': 'Fermer l’onglet',
          home: 'Aller à l’accueil',
          'view-script': 'Aller au scénario',
          'view-story': 'Aller à l’histoire',
          'find-replace': 'Rechercher et remplacer',
          'format-action': 'Action',
          'format-scene': 'Scène',
          'format-character': 'Personnage',
          'format-dialogue': 'Dialogue',
          'format-parenthetical': 'Didascalie',
          'format-transition': 'Transition',
          'format-act': 'Acte',
          'format-seq': 'Séquence',
          'highlight-apply': 'Surligner la sélection',
          'highlight-clear': 'Effacer le surlignage',
          'highlight-filter-1': 'Afficher catégorie 1',
          'highlight-filter-2': 'Afficher catégorie 2',
          'highlight-filter-3': 'Afficher catégorie 3',
          'highlight-filter-4': 'Afficher catégorie 4',
          'highlight-show-all': 'Tout afficher',
        },
      },
      recovery: {
        title: 'Sessions récupérables',
        subtitle: 'GuionStudio s’est fermé avec des modifications non enregistrées. Vous pouvez les récupérer ici.',
        newDraft: 'Nouveau brouillon',
        recover: 'Récupérer',
        notNow: 'Plus tard',
      },
      unsaved: {
        title: 'Modifications non enregistrées',
        body: (name) =>
          `« ${name} » contient des modifications non enregistrées. Que faire avant de fermer ?`,
        discardChanges: 'Ignorer les modifications',
      },
      about: {
        title: 'À propos de GuionStudio',
        version: 'Version',
        description:
          'Éditeur de scénarios avec fiches narratives, séquencier, surligneurs et export professionnel en DOCX, PDF, HTML, RTF, Fountain et ZIP.',
        author: 'Conception et développement : Carlos A. Rguez Padrón',
      },
      templates: {
        title: 'Choisir un modèle narratif',
        subtitle:
          'Partez de zéro ou ouvrez un projet d’exemple complet : scénario, histoire, fiches de scène, personnages et modèles actantiels. Les exemples sont en espagnol.',
        useBtn: 'Utiliser ce modèle',
        exampleLabel: 'Exemple :',
        actsStages: (acts, stages) =>
          `${acts} ${acts === 1 ? 'acte' : 'actes'} · ${stages} étapes`,
        blankBadge: 'Page blanche',
        previewStages: 'Étapes incluses',
        items: {
          'hero-journey': {
            name: 'Le voyage du héros',
            author: 'Joseph Campbell · Christopher Vogler',
            description:
              'Transformation du protagoniste à travers la séparation, l’initiation et le retour avec un savoir nouveau.',
          },
          'heroine-journey': {
            name: 'Le voyage de l’héroïne',
            author: 'Maureen Murdock',
            description:
              'Parcours intérieur du masque imposé et de l’illusion du succès vers la guérison et l’identité retrouvée.',
          },
          'three-acts': {
            name: 'Structure en trois actes',
            author: 'Syd Field',
            description:
              'Modèle classique exposition, confrontation et résolution articulé autour de deux nœuds dramatiques et d’un point médian.',
          },
          'save-the-cat': {
            name: 'Save the Cat!',
            author: 'Blake Snyder',
            description:
              'Feuille de route rythmée avec catalyseur, intrigue B, point médian, nuit noire de l’âme et image finale.',
          },
          'story-circle': {
            name: 'Cercle de l’histoire',
            author: 'Dan Harmon',
            description:
              'Huit étapes circulaires qui poussent le personnage à sortir de son confort, payer le prix et revenir transformé.',
          },
          'five-acts': {
            name: 'Pyramide de Freytag (5 actes)',
            author: 'Gustav Freytag',
            description:
              'Architecture dramatique pour tragédies et grands drames : exposition, montée, climax, chute et dénouement.',
          },
          blank: {
            name: 'Scénario vierge',
            author: 'Toile libre',
            description: 'Commencez une nouvelle histoire sans scène ni texte prérempli.',
          },
        },
      },
    },
    quit: {
      title: 'Vous avez des modifications non enregistrées',
      body: 'Avant de fermer GuionStudio, enregistrer ces projets ?',
      saveAll: 'Tout enregistrer et fermer',
      discard: 'Fermer sans enregistrer',
      finishSaving: 'Terminez d’enregistrer les nouveaux projets puis refermez le programme.',
    },
    update: {
      title: 'Mettre à jour le programme',
      current: (v) => `Version installée : ${v}`,
      checking: 'Recherche de mises à jour…',
      upToDate: (v) => `Vous avez la dernière version (${v}).`,
      available: (v) => `Une nouvelle version est disponible : ${v}.`,
      notes: 'Nouveautés',
      updateNow: 'Mettre à jour',
      downloading: 'Téléchargement…',
      installing: 'Installation…',
      passwordHint: 'Le système vous demandera votre mot de passe pour l’installer.',
      saveFirst: 'Enregistrez vos modifications avant : le programme va redémarrer.',
      doneRestart: 'Mis à jour. Redémarrez GuionStudio pour utiliser la nouvelle version.',
      restartNow: 'Redémarrer',
      closing: 'Installation : GuionStudio va se fermer et se rouvrir tout seul.',
      androidDone: 'L’installateur Android est ouvert : touchez « Installer ».',
      androidUnknown: 'Si le téléphone le demande, autorisez « installer des applis de cette source » pour GuionStudio (la première fois seulement).',
      iosAvailable: 'Pour mettre à jour sur iPhone ou iPad :',
      iosSteps: ['Sur votre Mac, ouvrez la page de GuionStudio et touchez « iPhone · iPad » pour télécharger le nouveau projet.', 'Ouvrez-le dans Xcode, branchez votre iPhone ou iPad et appuyez sur ▶.', 'L’app se met à jour sans perdre vos projets.'],
      webHint: 'Téléchargez la nouvelle version depuis la page de GuionStudio.',
      openPage: 'Ouvrir la page de téléchargement',
      retry: 'Réessayer',
    },
    backups: {
      title: 'Copies de sécurité',
      size: (size) => `${size} utilisés`,
      kinds: { original: 'Original d’avant la 4.0', fichas: 'Dernières fiches', version: 'Version précédente', mezcla: 'Avant la fusion' },
      from: (who) => `de ${who}`,
      open: 'Ouvrir',
      remove: 'Supprimer',
      confirm: 'Supprimer cette copie ? Action irréversible',
      empty: 'Aucune copie de ce projet pour l’instant',
      note: 'Les 5 dernières copies et l’original sont conservés. Ils ne sont pas synchronisés.',
      copyTitle: (title) => `${title} (copie)`,
    },
    board: {
      title: 'Tableau',
      script: 'Scénario',
      scene: (n) => `Scène ${n}`,
      scenes: (n) => (n === 1 ? '1 scène' : `${n} scènes`),
      pages: (n) => `${String(n).replace('.', ',')} p.`,
      idea: 'Idée',
      ideaText: 'L’idée',
      ideaPlaceholder: 'Une ligne suffit : « Ana découvre la lettre »',
      summary: 'Résumé',
      summaryEmpty: 'Écrivez votre résumé, ou laissez le début de la scène',
      notes: 'Notes',
      notesPlaceholder: 'Ce que vous voulez retenir de cette scène',
      hasNotes: 'Avec notes',
      color: 'Couleur',
      noColor: 'Sans couleur',
      colorNames: ['Rouge', 'Orange', 'Jaune', 'Vert', 'Bleu', 'Violet', 'Gris'],
      status: 'État',
      statuses: { idea: 'Idée', draft: 'Brouillon', done: 'Prête' },
      moveTo: 'Déplacer vers',
      noAct: 'Sans acte',
      loose: 'Non placées',
      keptText: 'Voir le texte conservé',
      remove: 'Supprimer',
      removed: 'Carte supprimée',
      goToScene: 'Aller à la scène',
      provisional: 'INT. À DÉFINIR - JOUR',
      retired: 'La scène est maintenant dans « Non placées », avec son texte',
      cardHint: 'Glissez pour déplacer. Double-clic : aller à la scène',
      sequenceHint: 'Glissez pour déplacer la séquence avec ses scènes',
      orderLabel: 'Ordre affiché',
      current: 'Ordre actuel',
      rename: 'Renommer',
      deleteTrial: 'Supprimer cet essai',
      deleteNote: 'Le scénario ne change pas : seul cet ordre d’essai est supprimé.',
      trialName: (n) => `Essai ${n}`,
      tryOther: 'Essayer un autre ordre',
      tryNote: 'Déplacez les cartes sans toucher au scénario. Si cela vous plaît, appliquez-le.',
      nameLabel: 'Nom de l’essai',
      create: 'Créer',
      sameAsScript: 'Identique au scénario',
      trialNote: 'Le scénario ne change pas avant de l’appliquer',
      apply: 'Appliquer au scénario',
      applied: 'Le scénario a maintenant cet ordre',
      applyNote: 'Un seul « Annuler » suffit pour revenir. L’essai est conservé.',
      number: 'Numéroter',
      willMove: (n) => (n === 1 ? '1 scène change de place' : `${n} scènes changent de place`),
      willRemove: (n) => (n === 1 ? '1 scène passe dans « Non placées », avec son texte' : `${n} scènes passent dans « Non placées », avec leur texte`),
      willAdd: (n) => (n === 1 ? '1 carte libre entre dans le scénario' : `${n} cartes libres entrent dans le scénario`),
      willReorder: 'L’ordre des actes ou séquences change',
      emptyAct: 'Glissez une scène ici',
      emptyLoose: 'Mettez ici les scènes à écarter, ou notez des idées. Elles n’apparaissent pas dans le scénario.',
    },
    people: {
      count: (n) => (n === 1 ? '1 personnage' : `${n} personnages`),
      appears: (s, l, p) => `Dans ${s} ${s === 1 ? 'scène' : 'scènes'} · ${l} ${l === 1 ? 'réplique' : 'répliques'}` + (p ? ` · sans parler dans ${p}` : ''),
      title: 'Personnages',
      wants: 'Veut',
      needs: 'A besoin de',
      notes: 'Notes',
      wantsHint: 'Ce qu’il ou elle poursuit dans le film',
      needsHint: 'Ce qui lui manque vraiment',
      notesHint: 'Passé, voix, secrets…',
      inFilm: 'Dans le film',
      inScene: 'Dans cette scène',
      noRole: 'Sans rôle',
      notYet: 'Pas encore dans le scénario',
      seeScenes: 'Voir ses scènes',
      model: 'Modèle actantiel',
      rename: 'Renommer',
      join: 'Réunir avec un autre',
      remove: 'Retirer le personnage',
      removed: (n) => `${n} a été retiré`,
      also: 'Aussi écrit',
      separate: 'Séparer à nouveau',
      newName: 'Nouveau nom',
      renameLines: (n) => `${n === 1 ? 'Sa réplique change' : `Ses ${n} répliques changent`} toujours.`,
      renameHits: 'Cochez où le changer aussi dans le reste du scénario :',
      renameNone: 'Ce nom n’apparaît nulle part ailleurs dans le scénario.',
      renamed: (n) => `S’appelle maintenant ${n}`,
      taken: (n) => `Un personnage s’appelle déjà ${n}. S’il s’agit de la même personne, utilisez « Réunir avec un autre ».`,
      all: 'Tout cocher',
      none: 'Tout décocher',
      joinNote: (n) => `Celui que vous choisissez devient une autre façon d’écrire ${n}. Leurs répliques s’additionnent et ce qui est écrit sur les deux fiches est gardé. Le scénario ne change pas.`,
      joinPick: 'Avec qui ?',
      joined: (a, b) => `${a} et ${b} sont maintenant le même personnage`,
      add: 'Nouveau personnage',
      addHint: 'Vous pouvez le créer même s’il ne parle pas encore dans le scénario.',
      name: 'Nom',
      create: 'Créer',
      empty: 'Les personnages qui parlent dans votre scénario apparaissent ici. Vous pouvez aussi créer ceux qui n’y sont pas encore.',
      list: 'Liste',
      card: 'Fiche du personnage',
      nobody: 'Placez le curseur sur un personnage ou sa réplique',
      cast: 'Personnages',
      castAdd: 'Ajouter quelqu’un qui est là sans parler…',
      castRemove: (n) => `Retirer ${n} de la scène`,
      focus: (n) => `Scènes de ${n}`,
      focusEnd: 'Tout voir',
      turn: 'Ici, quelqu’un change de fonction',
      models: 'Modèles',
      journey: 'Parcours',
      modelNew: 'Nouveau modèle',
      modelSubject: 'Qui est le sujet ?',
      modelSubjectNote: 'Le modèle se regarde depuis ce personnage : ce qu’il cherche, qui l’aide et qui le gêne.',
      modelName: 'Nom du modèle',
      modelEmpty: 'Le modèle actantiel montre la fonction de chacun : qui cherche quelque chose, qui aide et qui empêche. Commencez par votre protagoniste.',
      modelDelete: 'Retirer le modèle',
      modelDeleted: (n) => `Modèle ${n} retiré`,
      modelRename: 'Renommer le modèle',
      film: 'Tout le film',
      where: 'Où',
      changed: 'Change ici',
      asFilm: 'Comme dans le film',
      allAsFilm: 'Laisser toute la scène comme dans le film',
      blank: 'Partir de zéro',
      blankOn: 'Cette scène ne suit pas le film',
      follows: 'Cette scène suit le film. Ce que vous changez ici ne change qu’ici.',
      addTo: 'Ajouter',
      pick: 'Personnage ou idée',
      addIdea: (n) => `Ajouter l’idée « ${n} »`,
      takeOff: (n) => `Retirer ${n}`,
      pdf: 'Enregistrer en PDF',
      scene: 'Scène',
      journeyNote: 'En jaune, là où sa fonction diffère de sa scène précédente. Cliquez sur une case pour aller à la scène.',
      journeyEmpty: 'Mettez quelqu’un dans le modèle et vous verrez ici sa fonction, scène par scène.',
      goScene: (n) => `Aller à la scène ${n}`,
      roles: { sender: 'Destinateur', object: 'Objet', receiver: 'Destinataire', helper: 'Adjuvant', subject: 'Sujet', opponent: 'Opposant' },
      short: { sender: 'Dr', object: 'Ob', receiver: 'De', helper: 'Ad', subject: 'S', opponent: 'Op' },
      help: { sender: 'Qui ou quoi met en mouvement', object: 'Ce qui est recherché', receiver: 'Qui y gagne si c’est obtenu', helper: 'Qui ou quoi aide', subject: 'Qui cherche l’objet', opponent: 'Qui ou quoi empêche' },
      axes: ['Axe du savoir ou de la communication', 'Axe du désir', 'Axe du pouvoir'],
    },
    merge: {
      title: 'Choisir une version',
      banner: (n) => n === 1 ? 'Il y a 1 décision en attente : quelque chose a changé à deux endroits' : `Il y a ${n} décisions en attente : quelque chose a changé à deux endroits`,
      decide: 'Décider',
      hide: 'Pas maintenant',
      progress: (i, n) => `${i} sur ${n}`,
      order: 'Ordre des scènes',
      projectTitle: 'Titre du projet',
      category: 'Couleur de surlignage',
      other: 'Autre donnée',
      fields: { wants: 'Veut', needs: 'A besoin de', name: 'Nom', notes: 'Notes', summary: 'Résumé', color: 'Couleur', status: 'État', guionista: 'Scénariste', version: 'Version', fecha: 'Date', productora: 'Production', metraje: 'Format' },
      gone: 'Supprimée ici',
      empty: 'Vide',
      words: (n) => n === 1 ? '1 mot' : `${n} mots`,
      keep: 'Garder celle-ci',
      accept: 'La laisser supprimée',
      both: 'Garder les deux',
      bothScene: 'La seconde va dans « Non placées », hors du scénario.',
      bothFile: 'La vôtre sera enregistrée dans un nouveau fichier.',
      later: 'Décider plus tard',
      forRest: 'Pour tout ce qui reste :',
      always: (name) => `Toujours ${name}`,
      confirmAlways: (name, n, changes) => `${name} : ${n === 1 ? '1 décision' : `${n} décisions`}, dont ${changes} qui ${changes === 1 ? 'change' : 'changent'} l’état actuel. Continuer ?`,
      undo: 'Annuler la dernière',
      done: 'Il ne reste rien à décider.',
      joined: (who) => `Les changements de ${who} ont été réunis.`,
      left: (n) => n === 1 ? 'Il reste 1 décision.' : `Il reste ${n} décisions.`,
      undone: 'La fusion a été annulée.',
      cannotUndo: 'Vous avez continué à écrire : la version précédente est dans « Copies de sauvegarde ».',
      thisDevice: 'Cet appareil',
      folder: 'Dossier principal',
      otherProgram: 'Un autre programme',
      fileChanged: (name) => `« ${name} » a été modifié par un autre programme.`,
    },
    lanMerge: {
      totalNote: 'Réunit ce qui a changé des deux côtés ; demande en cas de doute',
      oldPc: 'Ce PC a une version antérieure à la 4.0. Vous pouvez synchroniser, mais n’y ouvrez et n’y enregistrez pas le projet : les fiches seraient perdues.',
      oldPhone: 'Ce mobile a une version antérieure à la 4.0 : la copie se fera sans réunir les changements. Ce qui est remplacé est d’abord sauvegardé.',
      joins: 'Fusion',
      joinsLine: (phone, pc, pending) => `Du mobile : ${phone} · du PC : ${pc}${pending ? ` · à décider : ${pending}` : ''}`,
      differ: (n) => n === 1 ? '1 fichier est différent sur les deux appareils' : `${n} fichiers sont différents sur les deux appareils`,
      differNote: 'Choisissez lequel garder. Sans choix, aucun n’est modifié.',
      reasons: { 'otro-proyecto': 'ce sont deux projets différents du même nom', danado: 'l’un des deux est illisible' },
      choices: { pc: 'PC', movil: 'Mobile', 'los-dos': 'Les deux', despues: 'Plus tard' },
      all: 'Pour tous :',
      changed: 'modifié',
      remade: 'refait',
      renamed: 'renommé',
      later: (n) => n === 1 ? 'Il reste 1 fichier à choisir : la question reviendra.' : `Il reste ${n} fichiers à choisir : la question reviendra.`,
      decide: 'Ouvrez le projet et appuyez sur « Décider » pour choisir ce qui reste, sur cet appareil ou sur l’autre.',
    },
    versions: {
      title: 'Nettoyer les versions',
      subtitle: 'Versions très proches du même document. Laissez cochées celles que vous voulez garder.',
      newest: 'la plus récente',
      similar: (percent) => `${percent} % identique à la plus récente`,
      remove: (n) => `Mettre à la corbeille (${n})`,
      removeForever: (n) => `Supprimer définitivement (${n})`,
      none: 'Aucune version proche.',
      reading: (done, total) => `Lecture des fichiers : ${done} sur ${total}…`,
      done: (n) => n === 1 ? '1 version retirée.' : `${n} versions retirées.`,
    },
    toasts: {
      welcomeOpened: 'Exemple de Shrek ouvert avec 3 actes et les 12 étapes du voyage du héros.',
      templateOpened: (name, story) =>
        story
          ? `Modèle « ${name} » ouvert (${story}).`
          : 'Scénario vierge ouvert.',
      alreadyOpen: (name) => `« ${name} » est déjà ouvert.`,
      readFileFailed: 'Impossible de lire le fichier sélectionné.',
      removedRecent: (name) => `« ${name} » retiré des récents.`,
      savedAs: (name) => `Projet enregistré sous « ${name} ».`,
      storyExported: (name) => `Histoire exportée sous « ${name} ».`,
      storyExportFailed: 'Impossible d’exporter l’histoire.',
      wordIgnored: (word) => `« ${word} » sera ignoré pour cette session.`,
      wordAdded: (word) => `« ${word} » ajouté au dictionnaire personnel.`,
      scriptExported: (name) => `Scénario exporté sous « ${name} ».`,
      sectionExported: (name) => `Section exportée sous « ${name} ».`,
      zipExported: (name) => `Archive complète téléchargée : « ${name} ».`,
      shortcutsUpdated: 'Raccourcis clavier mis à jour.',
      recovered: (name) => `« ${name} » récupéré.`,
      uiLangChanged: (langName) => `Langue de l’interface changée en ${langName}.`,
      cardsLost: 'Ce projet avait des fiches de scène qui ont disparu. Les récupérer ?',
      cardsLostOnSave: 'Ce projet avait des fiches qui ont disparu. Il ne sera pas enregistré dans le dossier principal tant que vous n’aurez pas choisi. Les récupérer ?',
      projectReplaced: 'Le dossier principal contenait une autre version de ce projet. La vôtre est enregistrée et une copie de l’autre est conservée.',
      fileChanged: (name) => `Un autre projet se trouve maintenant dans « ${name} ». Il n’a pas été modifié : enregistrez le vôtre sous un autre nom.`,
      seeBackups: 'Voir les copies',
      alreadyOpenOther: (name) => `« ${name} » est déjà ouvert, mais ce fichier est différent.`,
      openAsCopy: 'Ouvrir comme copie',
      cardsRecover: 'Récupérer',
      cardsWithout: 'Continuer sans elles',
      cardsRecovered: 'Fiches récupérées.',
      backupFailed: (reason) => `Impossible de faire la copie de sécurité : ${reason}`,
      projectFileFailed: (reason) => `Le projet n’a pas été enregistré dans le dossier principal : ${reason}`,
    },
  },

  pt: {
    common: {
      untitled: 'Sem título',
      cancel: 'Cancelar',
      save: 'Salvar',
      close: 'Fechar',
      done: 'Concluir',
      apply: 'Aplicar',
      add: 'Adicionar',
      undo: 'Desfazer',
      redo: 'Refazer',
      remove: 'Remover',
      discard: 'Descartar',
      import: 'Importar',
      export: 'Exportar',
      all: 'Tudo',
      empty: 'vazia',
      available: 'disponível',
      closeNotice: 'Fechar aviso',
      unsavedChanges: 'Alterações não salvas',
      modified: 'Modificado',
      project: 'projeto',
      projects: 'projetos',
      word: 'palavra',
      words: 'palavras',
      page: 'página',
      pages: 'páginas',
      paragraph: 'parágrafo',
      paragraphs: 'parágrafos',
      line: 'linha',
      lines: 'linhas',
      char: 'caractere',
      chars: 'caracteres',
      match: 'ocorrência',
      matches: 'ocorrências',
      error: 'erro',
      errors: 'erros',
    },
    topBar: {
      hideSidebar: 'Ocultar painel lateral',
      showSidebar: 'Mostrar painel lateral',
      script: 'Roteiro',
      board: 'Quadro',
      story: 'História',
      refs: 'Mídias',
      titlePlaceholder: 'Título do projeto (F2)',
      titleAria: 'Título do projeto',
      titleButton: 'Título',
      searchTooltip: 'Buscar em todo o projeto',
      paperTooltip: 'Tema e cor do papel',
      zoomTooltip: (z) => `Tamanho do texto (${z}%)`,
      zoomAria: 'Tamanho do texto',
      glassTooltip: 'Tema',
      newTooltip: 'Novo roteiro (Ctrl+N)',
      newAria: 'Novo roteiro',
      saveTooltip: 'Salvar projeto (.guion) (Ctrl+S)',
      saveAria: 'Salvar projeto',
      menuTooltip: 'Menu principal',
    },
    tabs: {
      openTabsAria: 'Abas abertas',
      home: 'Início',
      closeTab: (title) => `Fechar ${title}`,
    },
    paper: {
      title: 'Cor do papel',
      names: {
        Marfil: 'Marfim',
        Blanco: 'Branco',
        Sepia: 'Sépia',
        'Verde suave': 'Verde suave',
        Gris: 'Cinza',
        Noche: 'Noite',
      },
    },
    zoom: {
      title: 'Tamanho do texto',
      reset: 'Visualização padrão',
    },
    glass: {
      transparency: 'Transparência',
      brightness: 'Brilho',
      reset: 'Redefinir',
      appearance: 'Aparência',
      system: 'Sistema',
      light: 'Claro',
      dark: 'Escuro',
    },
    menu: {
      home: 'Início',
      homeShortcut: 'Alt+Home',
      newScript: 'Novo roteiro',
      open: 'Abrir…',
      editTitle: 'Título do projeto',
      metadata: 'Dados do projeto…',
      closeTab: 'Fechar aba',
      save: 'Salvar (.guion)',
      saveAs: 'Salvar como…',
      exportProject: 'Exportar projeto completo…',
      exportScript: 'Exportar roteiro…',
      exportStoryWord: 'Exportar história para Word…',
      viewScript: 'Espaço do roteiro',
      viewStory: 'Espaço da história',
      findReplace: 'Buscar e substituir…',
      spellcheck: 'Dicionários e idiomas…',
      shortcuts: 'Atalhos de teclado…',
      lanSync: 'Sincronização LAN…',
      backups: 'Cópias de segurança…',
      about: 'Sobre o GuionStudio',
      update: 'Atualizar programa…',
    },
    search: {
      placeholder: 'Buscar em todo o projeto',
      closeAria: 'Fechar busca',
      hint: 'Digite uma palavra (ignora acentos, respeita ñ)',
      maxShown: ' (máximo exibido)',
      fileLabel: 'Arquivo',
      unsaved: 'não salvo',
      scriptSource: 'Roteiro',
    },
    home: {
      eyebrow: 'A arte de contar histórias',
      subtitle:
        'Um espaço para imaginar, estruturar e escrever para a tela, com fichas narrativas, escaleta, marcadores e exportação profissional.',
      newScript: 'Criar novo roteiro',
      openProject: 'Abrir projeto',
      recentTitle: 'Projetos recentes',
      emptyRecentsBefore: 'Nenhum projeto recente ainda. Crie um roteiro ou abra um arquivo ',
      emptyRecentsOr: ' ou ',
      emptyRecentsAfter: ' para começar.',
      removeRecentTitle: 'Remover da lista (não apaga o arquivo)',
      removeRecentAria: (n) => `Remover ${n}`,
      projectActions: 'Ações do projeto',
      exportComplete: 'Exportar completo',
      exportPartial: 'Exportar uma parte',
      shortcutsFooter:
        'Ctrl+N novo · Ctrl+O abrir · Ctrl+S salvar · Alt+Home início · Ctrl+Shift+H história · F2 editar título',
    },
    structure: {
      tabs: {
        outline: 'Estrutura',
        escaleta: 'Escaleta',
        characters: 'Personagens',
        locations: 'Locações',
      },
      emptyOutline: () => '',
      emptyOutlinePrefix: 'Sem estrutura ainda. Adicione um ato com ',
      emptyOutlineMid1: ', uma sequência com ',
      emptyOutlineMid2: ' ou uma cena com ',
      emptyOutlineEnd: '.',
      actExample: 'ATO 1',
      seqExample: 'SEQUÊNCIA 1',
      sceneExample: 'INT. LUGAR - DIA',
      typeTag: { ACT: 'Ato', SEQ: 'Seq', SCENE: 'Cena' },
      moveUp: 'Mover para cima',
      moveUpDisabled: 'Não é possível subir mais',
      moveDown: 'Mover para baixo',
      moveDownDisabled: 'Não é possível descer mais',
      dragHint: 'Clique: ir para aqui · Arraste para mover',
      moveInBoard: 'A escaleta é só para consulta. Para mover as cenas, use o Quadro.',
      goToBoard: 'Ir para o Quadro',
      emptyEscaleta: 'A escaleta aparecerá aqui quando você adicionar cabeçalhos de cena.',
      scenePrefix: 'Cena',
      emptyCharacters:
        'Nenhum personagem ainda. Escreva um nome em maiúsculas acima da fala para listá-lo aqui.',
      emptyLocations: 'Nenhuma locação ainda. Crie uma cena com INT. ou EXT. para listá-la aqui.',
      jumpNextTitle: 'Clique para ir à próxima ocorrência',
    },
    editor: {
      formatLabels: {
        ACTION: 'Ação',
        SCENE: 'Cena',
        CHARACTER: 'Personagem',
        DIALOGUE: 'Diálogo',
        PARENTHETICAL: 'Rubrica',
        TRANSITION: 'Transição',
        ACT: 'Ato',
        SEQ: 'Sequência',
      },
      formatTooltip: (label, sc) => `Formatar como ${label} (${sc})`,
      printPreview: 'Prévia impressa',
      printPreviewTitle: 'Prévia da página do roteiro',
      backToEditor: 'Editar',
      backToEditorTitle: 'Voltar ao editor',
      placeholder: 'Comece com ATO 1, INT. LUGAR - DIA ou uma linha de ação…',
      ariaLabel: 'Editor de roteiro',
      autocompleteHint: 'Sugestões · Tab ou ↑↓ + Enter',
      kindCharacter: 'personagem',
      kindLocation: 'locação',
      readingMode: (cat, n) => `Modo leitura: “${cat}” (${n})`,
      copyFragments: 'Copiar trechos',
      showAll: 'Mostrar tudo',
      copiedFragments: (n) => `${n} trechos destacados copiados.`,
      copyFailed: 'Não foi possível copiar para a área de transferência.',
      highlightCatAria: 'Categoria de destaque',
      highlight: 'Destacar',
      highlightTooltip: 'Destacar seleção (Ctrl+Alt+H)',
      showKeyboard: 'Mostrar teclado',
      hideKeyboard: 'Ocultar teclado',
      clearHighlight: 'Apagar',
      clearHighlightTooltip: 'Remover destaque da seleção (Ctrl+Alt+B)',
      view: 'Ver',
      onlyCat: (cat) => `Apenas: ${cat}`,
      viewOnly: 'Ver apenas',
      showAllTooltip: 'Mostrar e editar todo o texto (Ctrl+Alt+0)',
      manageCatsTitle: 'Gerenciar categorias e cores',
      manageCatsAria: 'Gerenciar categorias',
      selectTextToHighlight: 'Pincel marcador ativo: arraste sobre o texto para destacá-lo. Esc para terminar.',
      selectTextToClear: 'Pincel borracha ativo: arraste sobre o texto para remover o destaque. Esc para terminar.',
      clickAllBeforeFormat: 'Clique em “Tudo” antes de alterar a formatação.',
      counts: (w, p, par, l, c) =>
        `${w} palavras · ${p} páginas · ${par} parágrafos · ${l} linhas · ${c} caracteres`,
    },
    story: {
      sidebarTitle: 'Desenvolvimento da história',
      sections: {
        Argumento: {
          label: 'Argumento',
          hint: 'Desenvolvimento narrativo completo: acontecimentos, causalidade e evolução.',
        },
        Sinopsis: {
          label: 'Sinopse',
          hint: 'Resumo da história, personagens e conflito principal.',
        },
        Storyline: {
          label: 'Storyline',
          hint: 'A história condensada em uma linha narrativa.',
        },
        Logline: {
          label: 'Logline',
          hint: 'Protagonista + objetivo + conflito + diferencial.',
        },
      },
      totalWords: (t) => `Total: ${t} palavras nas quatro fichas`,
      saveWord: 'Salvar em Word…',
      saveWordTooltip: 'Exporta as quatro fichas para um documento .docx (Ctrl+Shift+E)',
      accentHint: "Atalho de acentos: vogal + ' · n + ' → ñ",
      placeholder: (label) => `Escreva aqui: ${label.toLowerCase()}…`,
      counts: (w, par, c) => `${w} palavras · ${par} parágrafos · ${c} caracteres`,
    },
    spell: {
      buttonTooltip: 'Correção ortográfica e idiomas',
      off: 'Ortografia off',
      loadingTag: (tag) => `Carregando ${tag}…`,
      title: 'Corretor Hunspell',
      moreCount: (n) => ` + ${n} mais`,
      languagesBtn: 'Idiomas',
      disabledHint: 'A revisão ortográfica está desativada. Ative-a em “Idiomas”.',
      loadingDict: 'Carregando dicionário…',
      noErrors: 'Nenhum erro ortográfico detectado.',
      ofCount: (c, t) => `${c} de ${t}`,
      jumpWordTitle: 'Ir para a palavra',
      prevErrorAria: 'Erro anterior',
      nextErrorAria: 'Próximo erro',
      suggestions: 'Sugestões',
      noSuggestions: 'Sem sugestões para esta palavra.',
      noSuggestionsShort: 'Sem sugestões disponíveis.',
      ignore: 'Ignorar',
      addToDict: 'Adicionar',
      dictShort: 'Dicionário',
      menuLabel: (word) => `Correções para ${word}`,
      configTooltip: 'Configurar idiomas e dicionário',
      languages: {
        es_ES: { label: 'Espanhol (Espanha)', region: 'Espanha' },
        es_MX: { label: 'Espanhol (México)', region: 'México' },
        es_AR: { label: 'Espanhol (Argentina)', region: 'Argentina' },
        en_US: { label: 'Inglês (EUA)', region: 'EUA' },
        en_GB: { label: 'Inglês (Reino Unido)', region: 'Reino Unido' },
        fr_FR: { label: 'Francês', region: 'França' },
        pt_BR: { label: 'Português (Brasil)', region: 'Brasil' },
        it_IT: { label: 'Italiano', region: 'Itália' },
      },
    },
    modals: {
      metadata: {
        title: 'Dados do projeto',
        subtitle: 'Incluídos na capa ao exportar o roteiro.',
        writer: 'Roteirista',
        writerPh: 'Nome do autor ou equipe',
        version: 'Versão',
        date: 'Data',
        datePh: 'Ex. 2026-12-26',
        producer: 'Produtora',
        producerPh: 'Opcional',
        footage: 'Formato / duração',
        footagePh: 'Longa-metragem, Curta, Série…',
        saveBtn: 'Salvar dados',
      },
      findReplace: {
        title: 'Buscar e substituir',
        subtitle: 'Mantém os destaques do roteiro ao substituir texto.',
        find: 'Buscar',
        findPh: 'Texto a buscar…',
        replaceWith: 'Substituir por',
        replaceWithPh: 'Novo texto…',
        ignoreAccents: 'Ignorar acentos (respeita ñ)',
        findNext: 'Próximo',
        replace: 'Substituir',
        replaceAll: 'Substituir todos',
        noneFound: 'Nenhuma ocorrência encontrada.',
        findFirst: 'Busque primeiro uma ocorrência.',
        replacedOne: 'Substituição aplicada mantendo os destaques.',
        replacedAll: (n) => `${n} ocorrências substituídas.`,
      },
      highlights: {
        title: 'Categorias de destaque',
        subtitle: 'Edite nomes e cores; renomear preserva os trechos existentes.',
        defaultName: (n) => `Categoria ${n}`,
        errAtLeastOne: 'Deve existir pelo menos uma categoria.',
        errAllNamed: 'Todas as categorias devem ter um nome.',
        errDuplicate: 'Duas categorias não podem ter o mesmo nome.',
        pickColor: 'Escolher cor',
        deleteCat: 'Excluir categoria',
        addCat: 'Adicionar categoria',
        paletteNames: ['Vermelho', 'Laranja', 'Amarelo', 'Verde', 'Ciano', 'Azul', 'Roxo'],
        shadeLabels: ['Claro', 'Médio', 'Escuro'],
      },
      formats: {
        docx: 'Documento Word (.docx)',
        pdf: 'Documento PDF (.pdf)',
        txt: 'Texto simples (.txt)',
        html: 'Página HTML (.html)',
        rtf: 'Texto enriquecido (.rtf)',
        fountain: 'Fountain (.fountain)',
        fdx: 'Final Draft (.fdx)',
      },
      sections: {
        Sinopsis: 'Sinopse',
        Argumento: 'Argumento',
        Guion: 'Roteiro',
        Logline: 'Logline',
        Storyline: 'Storyline',
      },
      exportScript: {
        title: 'Exportar roteiro',
        subtitle: 'Escolha o formato de saída com margens profissionais de roteiro.',
        exporting: 'Exportando…',
        exportBtn: 'Exportar',
        error: 'Não foi possível exportar o roteiro.',
      },
      exportPartial: {
        title: 'Exportar uma parte',
        subtitle: (t) => `Projeto: ${t}`,
        sectionLabel: 'Seção',
        formatLabel: 'Formato',
        exporting: 'Exportando…',
        exportBtn: 'Exportar seção',
        error: 'Não foi possível exportar a seção.',
      },
      exportComplete: {
        title: 'Exportar projeto completo',
        subtitle:
          'Baixe um arquivo .zip com pastas por seção, cópia editável .guion e metadata.json.',
        packing: 'Compactando…',
        downloadBtn: 'Baixar .zip',
        error: 'Não foi possível gerar o pacote ZIP.',
      },
      spellcheck: {
        title: 'Dicionários e idioma',
        subtitle:
          'Idioma da interface e motor Hunspell integrado (nspell) com 8 dicionários.',
        uiLangTitle: 'Idioma da interface',
        uiLangHint: 'Detectado automaticamente conforme o sistema na primeira abertura.',
        activeLabel: 'Correção ortográfica ativa',
        ignoreCharsLabel: 'Ignorar automaticamente os nomes de personagens do roteiro',
        primaryLang: 'Idioma principal de correção',
        extraLangsTitle: 'Idiomas adicionais (modo multilíngue)',
        extraLangsHint: 'Ative dicionários secundários para diálogos em outros idiomas.',
        testerTitle: 'Teste rápido do motor',
        testerPh: 'Digite uma palavra para testar…',
        correct: '✓ Correta',
        notRecognized: '✗ Não reconhecida',
        suggestionsLabel: 'Sugestões:',
        personalDict: (short, count) => `Dicionário pessoal · ${short} (${count})`,
        newWordPh: 'Adicionar nome próprio ou termo…',
        emptyDict: 'Nenhuma palavra salva neste dicionário pessoal ainda.',
        removeWordAria: (w) => `Remover ${w}`,
        importInvalid: 'O arquivo não contém palavras válidas.',
        importAdded: (n) => `${n} novas palavras adicionadas ao dicionário.`,
        importError: 'Não foi possível ler o arquivo selecionado.',
      },
      shortcuts: {
        title: 'Atalhos de teclado',
        subtitle: 'Personalize combinações (ex. Ctrl+S, Ctrl+Shift+E, Alt+Home).',
        restore: 'Restaurar padrões',
        duplicateErr: (a, b) => `Atalho duplicado entre “${a}” e “${b}”.`,
        labels: {
          new: 'Nova aba',
          open: 'Abrir projeto',
          save: 'Salvar',
          'save-as': 'Salvar como',
          export: 'Exportar roteiro',
          'export-story': 'Exportar história para Word',
          'edit-title': 'Editar título do projeto',
          'close-tab': 'Fechar aba',
          home: 'Ir ao início',
          'view-script': 'Ir ao roteiro',
          'view-story': 'Ir à história',
          'find-replace': 'Buscar e substituir',
          'format-action': 'Ação',
          'format-scene': 'Cena',
          'format-character': 'Personagem',
          'format-dialogue': 'Diálogo',
          'format-parenthetical': 'Rubrica',
          'format-transition': 'Transição',
          'format-act': 'Ato',
          'format-seq': 'Sequência',
          'highlight-apply': 'Destacar seleção',
          'highlight-clear': 'Remover destaque',
          'highlight-filter-1': 'Mostrar categoria 1',
          'highlight-filter-2': 'Mostrar categoria 2',
          'highlight-filter-3': 'Mostrar categoria 3',
          'highlight-filter-4': 'Mostrar categoria 4',
          'highlight-show-all': 'Mostrar tudo',
        },
      },
      recovery: {
        title: 'Sessões recuperáveis',
        subtitle: 'O GuionStudio fechou com alterações por guardar. Pode recuperá-las aqui.',
        newDraft: 'Novo rascunho',
        recover: 'Recuperar',
        notNow: 'Agora não',
      },
      unsaved: {
        title: 'Alterações não salvas',
        body: (name) =>
          `“${name}” tem alterações não salvas. O que deseja fazer antes de fechar a aba?`,
        discardChanges: 'Descartar alterações',
      },
      about: {
        title: 'Sobre o GuionStudio',
        version: 'Versão',
        description:
          'Editor de roteiros com fichas narrativas, escaleta, marcadores e exportação profissional para DOCX, PDF, HTML, RTF, Fountain e ZIP.',
        author: 'Design e desenvolvimento: Carlos A. Rguez Padrón',
      },
      templates: {
        title: 'Escolha um modelo narrativo',
        subtitle:
          'Comece em branco ou abra um projeto de exemplo completo: roteiro, história, fichas de cena, personagens e modelos actanciais. Os exemplos estão em espanhol.',
        useBtn: 'Usar modelo',
        exampleLabel: 'Exemplo:',
        actsStages: (acts, stages) =>
          `${acts} ${acts === 1 ? 'ato' : 'atos'} · ${stages} etapas`,
        blankBadge: 'Do zero',
        previewStages: 'Etapas incluídas',
        items: {
          'hero-journey': {
            name: 'A jornada do herói',
            author: 'Joseph Campbell · Christopher Vogler',
            description:
              'Transformação do protagonista através da separação, iniciação e retorno com um novo aprendizado.',
          },
          'heroine-journey': {
            name: 'A jornada da heroína',
            author: 'Maureen Murdock',
            description:
              'Caminho interior da máscara imposta e da ilusão do sucesso até a cura e integração da própria identidade.',
          },
          'three-acts': {
            name: 'Estrutura em três atos',
            author: 'Syd Field',
            description:
              'Modelo clássico de apresentação, confrontação e resolução com dois pontos de virada e ponto médio.',
          },
          'save-the-cat': {
            name: 'Salve o Gato!',
            author: 'Blake Snyder',
            description:
              'Estrutura de batidas cinematográficas com catalisador, trama B, ponto médio, noite escura da alma e imagem final.',
          },
          'story-circle': {
            name: 'Círculo da história',
            author: 'Dan Harmon',
            description:
              'Oito passos circulares que tiram o personagem da zona de conforto, cobram um preço e o transformam.',
          },
          'five-acts': {
            name: 'Pirâmide de Freytag (5 atos)',
            author: 'Gustav Freytag',
            description:
              'Arquitetura dramática ideal para tragédias e grandes dramas: exposição, ascensão, clímax, queda e desfecho.',
          },
          blank: {
            name: 'Roteiro em branco',
            author: 'Tela livre',
            description: 'Comece uma nova história sem cenas nem textos pré-carregados.',
          },
        },
      },
    },
    quit: {
      title: 'Tem alterações por guardar',
      body: 'Antes de fechar o GuionStudio, guarda estes projetos?',
      saveAll: 'Guardar tudo e fechar',
      discard: 'Fechar sem guardar',
      finishSaving: 'Termine de guardar os projetos novos e feche o programa de novo.',
    },
    update: {
      title: 'Atualizar programa',
      current: (v) => `Versão instalada: ${v}`,
      checking: 'A procurar atualizações…',
      upToDate: (v) => `Tem a versão mais recente (${v}).`,
      available: (v) => `Há uma versão nova: ${v}.`,
      notes: 'Novidades',
      updateNow: 'Atualizar agora',
      downloading: 'A transferir…',
      installing: 'A instalar…',
      passwordHint: 'O sistema vai pedir a sua palavra-passe para a instalar.',
      saveFirst: 'Guarde as suas alterações antes: o programa vai reiniciar.',
      doneRestart: 'Atualizado. Reinicie o GuionStudio para usar a versão nova.',
      restartNow: 'Reiniciar agora',
      closing: 'A instalar: o GuionStudio vai fechar e abrir-se sozinho.',
      androidDone: 'O instalador do Android está aberto: toque em «Instalar».',
      androidUnknown: 'Se o telemóvel pedir, permita «instalar apps desta fonte» para o GuionStudio (só da primeira vez).',
      iosAvailable: 'Para atualizar no iPhone ou iPad:',
      iosSteps: ['No seu Mac, abra a página do GuionStudio e toque em «iPhone · iPad» para transferir o projeto novo.', 'Abra-o no Xcode, ligue o iPhone ou iPad com o cabo e prima ▶.', 'A app atualiza-se sem perder os seus projetos.'],
      webHint: 'Transfira a versão nova na página do GuionStudio.',
      openPage: 'Abrir a página de transferências',
      retry: 'Tentar de novo',
    },
    backups: {
      title: 'Cópias de segurança',
      size: (size) => `ocupam ${size}`,
      kinds: { original: 'Original anterior à 4.0', fichas: 'Últimas fichas', version: 'Versão anterior', mezcla: 'Antes de juntar' },
      from: (who) => `de ${who}`,
      open: 'Abrir',
      remove: 'Apagar',
      confirm: 'Apagar esta cópia? Não é possível desfazer',
      empty: 'Ainda não há cópias deste projeto',
      note: 'Guardam-se as 5 últimas e o original. Não são sincronizadas.',
      copyTitle: (title) => `${title} (cópia)`,
    },
    board: {
      title: 'Quadro',
      script: 'Roteiro',
      scene: (n) => `Cena ${n}`,
      scenes: (n) => (n === 1 ? '1 cena' : `${n} cenas`),
      pages: (n) => `${String(n).replace('.', ',')} pág.`,
      idea: 'Ideia',
      ideaText: 'A ideia',
      ideaPlaceholder: 'Uma linha basta: “Ana descobre a carta”',
      summary: 'Resumo',
      summaryEmpty: 'Escreva seu resumo, ou deixe o começo da cena',
      notes: 'Notas',
      notesPlaceholder: 'O que você quiser lembrar desta cena',
      hasNotes: 'Com notas',
      color: 'Cor',
      noColor: 'Sem cor',
      colorNames: ['Vermelho', 'Laranja', 'Amarelo', 'Verde', 'Azul', 'Roxo', 'Cinza'],
      status: 'Estado',
      statuses: { idea: 'Ideia', draft: 'Rascunho', done: 'Pronta' },
      moveTo: 'Mover para',
      noAct: 'Sem ato',
      loose: 'Não colocadas',
      keptText: 'Ver o texto guardado',
      remove: 'Excluir',
      removed: 'Cartão excluído',
      goToScene: 'Ir para a cena',
      provisional: 'INT. A DEFINIR - DIA',
      retired: 'A cena agora está em “Não colocadas”, com seu texto',
      cardHint: 'Arraste para mover. Clique duplo: ir para a cena',
      sequenceHint: 'Arraste para mover a sequência com suas cenas',
      orderLabel: 'Ordem exibida',
      current: 'Ordem atual',
      rename: 'Renomear',
      deleteTrial: 'Excluir este teste',
      deleteNote: 'O roteiro não muda: só esta ordem de teste é excluída.',
      trialName: (n) => `Teste ${n}`,
      tryOther: 'Testar outra ordem',
      tryNote: 'Mova os cartões sem tocar no roteiro. Se gostar, aplique.',
      nameLabel: 'Nome do teste',
      create: 'Criar',
      sameAsScript: 'Igual ao roteiro',
      trialNote: 'O roteiro não muda até você aplicar',
      apply: 'Aplicar ao roteiro',
      applied: 'O roteiro agora tem esta ordem',
      applyNote: 'Um único “Desfazer” reverte. O teste é mantido.',
      number: 'Numerar',
      willMove: (n) => (n === 1 ? '1 cena muda de lugar' : `${n} cenas mudam de lugar`),
      willRemove: (n) => (n === 1 ? '1 cena vai para “Não colocadas”, com seu texto' : `${n} cenas vão para “Não colocadas”, com seu texto`),
      willAdd: (n) => (n === 1 ? '1 cartão solto entra no roteiro' : `${n} cartões soltos entram no roteiro`),
      willReorder: 'A ordem dos atos ou sequências muda',
      emptyAct: 'Arraste uma cena para cá',
      emptyLoose: 'Traga aqui as cenas que quiser separar, ou anote ideias. Não aparecem no roteiro.',
    },
    people: {
      count: (n) => (n === 1 ? '1 personagem' : `${n} personagens`),
      appears: (s, l, p) => `Aparece em ${s} ${s === 1 ? 'cena' : 'cenas'} · ${l} ${l === 1 ? 'fala' : 'falas'}` + (p ? ` · sem falar em ${p}` : ''),
      title: 'Personagens',
      wants: 'Quer',
      needs: 'Precisa',
      notes: 'Notas',
      wantsHint: 'O que persegue no filme',
      needsHint: 'O que realmente lhe faz falta',
      notesHint: 'Passado, voz, segredos…',
      inFilm: 'No filme',
      inScene: 'Nesta cena',
      noRole: 'Sem papel',
      notYet: 'Ainda não aparece no roteiro',
      seeScenes: 'Ver as suas cenas',
      model: 'Modelo actancial',
      rename: 'Mudar o nome',
      join: 'Unir com outro',
      remove: 'Remover personagem',
      removed: (n) => `${n} foi removido`,
      also: 'Também escrito',
      separate: 'Voltar a separar',
      newName: 'Novo nome',
      renameLines: (n) => `${n === 1 ? 'A sua fala muda' : `As suas ${n} falas mudam`} sempre.`,
      renameHits: 'Marque onde mudar também no resto do roteiro:',
      renameNone: 'Não é mencionado em nenhum outro lugar do roteiro.',
      renamed: (n) => `Agora se chama ${n}`,
      taken: (n) => `Já há um personagem chamado ${n}. Se são a mesma pessoa, use «Unir com outro».`,
      all: 'Marcar todos',
      none: 'Desmarcar todos',
      joinNote: (n) => `Quem você escolher passa a ser outra forma de escrever ${n}. As falas se somam e o que está escrito nas duas fichas é guardado. O roteiro não muda.`,
      joinPick: 'Com quem?',
      joined: (a, b) => `${a} e ${b} são agora o mesmo personagem`,
      add: 'Novo personagem',
      addHint: 'Você pode criá-lo mesmo que ainda não fale no roteiro.',
      name: 'Nome',
      create: 'Criar',
      empty: 'Aqui aparecem os personagens que falam no seu roteiro. Você também pode criar os que ainda não aparecem.',
      list: 'Lista',
      card: 'Ficha do personagem',
      nobody: 'Coloque o cursor em um personagem ou na sua fala',
      cast: 'Personagens',
      castAdd: 'Adicionar quem está sem falar…',
      castRemove: (n) => `Remover ${n} da cena`,
      focus: (n) => `Cenas de ${n}`,
      focusEnd: 'Ver todas',
      turn: 'Aqui alguém muda de função',
      models: 'Modelos',
      journey: 'Percurso',
      modelNew: 'Novo modelo',
      modelSubject: 'Quem é o sujeito?',
      modelSubjectNote: 'O modelo é visto a partir desse personagem: o que busca, quem ajuda e quem atrapalha.',
      modelName: 'Nome do modelo',
      modelEmpty: 'O modelo actancial mostra que função cada um cumpre: quem busca algo, quem ajuda e quem impede. Comece pelo seu protagonista.',
      modelDelete: 'Remover modelo',
      modelDeleted: (n) => `Modelo ${n} removido`,
      modelRename: 'Mudar o nome do modelo',
      film: 'O filme todo',
      where: 'Onde',
      changed: 'Muda aqui',
      asFilm: 'Como no filme',
      allAsFilm: 'Deixar toda a cena como no filme',
      blank: 'Começar do zero',
      blankOn: 'Esta cena não segue o filme',
      follows: 'Esta cena segue o filme. O que você mudar aqui só muda aqui.',
      addTo: 'Adicionar',
      pick: 'Personagem ou ideia',
      addIdea: (n) => `Adicionar a ideia «${n}»`,
      takeOff: (n) => `Remover ${n}`,
      pdf: 'Salvar PDF',
      scene: 'Cena',
      journeyNote: 'Em amarelo, onde cumpre outra função que na sua cena anterior. Clique em uma casa para ir à cena.',
      journeyEmpty: 'Coloque alguém no modelo e aqui verá a sua função cena a cena.',
      goScene: (n) => `Ir para a cena ${n}`,
      roles: { sender: 'Destinador', object: 'Objeto', receiver: 'Destinatário', helper: 'Ajudante', subject: 'Sujeito', opponent: 'Oponente' },
      short: { sender: 'Dr', object: 'Ob', receiver: 'Do', helper: 'Aj', subject: 'S', opponent: 'Op' },
      help: { sender: 'Quem ou o que põe em marcha', object: 'O que se busca', receiver: 'Quem ganha se for alcançado', helper: 'Quem ou o que ajuda', subject: 'Quem busca o objeto', opponent: 'Quem ou o que impede' },
      axes: ['Eixo do saber ou da comunicação', 'Eixo do desejo', 'Eixo do poder'],
    },
    merge: {
      title: 'Escolher versão',
      banner: (n) => n === 1 ? 'Há 1 decisão pendente: algo mudou em dois lugares ao mesmo tempo' : `Há ${n} decisões pendentes: algo mudou em dois lugares ao mesmo tempo`,
      decide: 'Decidir',
      hide: 'Agora não',
      progress: (i, n) => `${i} de ${n}`,
      order: 'Ordem das cenas',
      projectTitle: 'Título do projeto',
      category: 'Cor de realce',
      other: 'Outro dado',
      fields: { wants: 'Quer', needs: 'Precisa', name: 'Nome', notes: 'Notas', summary: 'Resumo', color: 'Cor', status: 'Estado', guionista: 'Roteirista', version: 'Versão', fecha: 'Data', productora: 'Produtora', metraje: 'Tipo de metragem' },
      gone: 'Aqui foi apagada',
      empty: 'Vazio',
      words: (n) => n === 1 ? '1 palavra' : `${n} palavras`,
      keep: 'Ficar com esta',
      accept: 'Deixar apagada',
      both: 'Ficar com as duas',
      bothScene: 'A segunda vai para «Por colocar», fora do roteiro.',
      bothFile: 'A sua será guardada num ficheiro novo.',
      later: 'Decidir depois',
      forRest: 'Para tudo o que falta:',
      always: (name) => `Sempre ${name}`,
      confirmAlways: (name, n, changes) => `${name}: ${n === 1 ? '1 decisão' : `${n} decisões`}, ${changes === 1 ? '1 muda' : `${changes} mudam`} o que há agora. Continuar?`,
      undo: 'Desfazer a última',
      done: 'Não falta decidir nada.',
      joined: (who) => `As alterações de ${who} foram reunidas.`,
      left: (n) => n === 1 ? 'Falta decidir 1.' : `Faltam decidir ${n}.`,
      undone: 'A mistura foi desfeita.',
      cannotUndo: 'Continuou a escrever: a versão anterior está em «Cópias de segurança».',
      thisDevice: 'Este dispositivo',
      folder: 'Pasta principal',
      otherProgram: 'Outro programa',
      fileChanged: (name) => `«${name}» mudou com outro programa.`,
    },
    lanMerge: {
      totalNote: 'Junta o que mudou nos dois; em caso de dúvida, pergunta',
      oldPc: 'Este PC tem uma versão anterior à 4.0. Pode sincronizar, mas não abra nem guarde lá o projeto: perder-se-iam as fichas.',
      oldPhone: 'Este telemóvel tem uma versão anterior à 4.0: será copiado sem juntar as alterações. O que for substituído é guardado antes.',
      joins: 'Juntam-se',
      joinsLine: (phone, pc, pending) => `Do telemóvel: ${phone} · do PC: ${pc}${pending ? ` · por decidir: ${pending}` : ''}`,
      differ: (n) => n === 1 ? '1 ficheiro é diferente nos dois dispositivos' : `${n} ficheiros são diferentes nos dois dispositivos`,
      differNote: 'Escolha com qual fica. Sem escolher, nenhum é alterado.',
      reasons: { 'otro-proyecto': 'são projetos diferentes com o mesmo nome', danado: 'um dos dois não se consegue ler' },
      choices: { pc: 'PC', movil: 'Telemóvel', 'los-dos': 'Os dois', despues: 'Depois' },
      all: 'Para todos:',
      changed: 'mudou',
      remade: 'é refeito',
      renamed: 'muda de nome',
      later: (n) => n === 1 ? 'Falta escolher 1 ficheiro: será perguntado da próxima vez.' : `Faltam escolher ${n} ficheiros: será perguntado da próxima vez.`,
      decide: 'Abra o projeto e prima «Decidir» para escolher o que falta, neste dispositivo ou no outro.',
    },
    versions: {
      title: 'Limpar versões',
      subtitle: 'Versões muito parecidas do mesmo documento. Deixe marcadas as que quer conservar.',
      newest: 'a mais recente',
      similar: (percent) => `${percent} % igual à mais recente`,
      remove: (n) => `Mover para o lixo (${n})`,
      removeForever: (n) => `Apagar para sempre (${n})`,
      none: 'Não há versões parecidas.',
      reading: (done, total) => `A ler ficheiros: ${done} de ${total}…`,
      done: (n) => n === 1 ? 'Foi retirada 1 versão.' : `Foram retiradas ${n} versões.`,
    },
    toasts: {
      welcomeOpened: 'Exemplo do Shrek aberto com 3 atos e as 12 etapas da jornada do herói.',
      templateOpened: (name, story) =>
        story
          ? `Modelo “${name}” aberto (${story}).`
          : 'Roteiro em branco aberto.',
      alreadyOpen: (name) => `“${name}” já está aberto.`,
      readFileFailed: 'Não foi possível ler o arquivo selecionado.',
      removedRecent: (name) => `“${name}” removido dos recentes.`,
      savedAs: (name) => `Projeto salvo como “${name}”.`,
      storyExported: (name) => `História exportada como “${name}”.`,
      storyExportFailed: 'Não foi possível exportar a história.',
      wordIgnored: (word) => `“${word}” será ignorada nesta sessão.`,
      wordAdded: (word) => `“${word}” adicionada ao dicionário pessoal.`,
      scriptExported: (name) => `Roteiro exportado como “${name}”.`,
      sectionExported: (name) => `Seção exportada como “${name}”.`,
      zipExported: (name) => `Pacote completo baixado como “${name}”.`,
      shortcutsUpdated: 'Atalhos de teclado atualizados.',
      recovered: (name) => `“${name}” recuperado.`,
      uiLangChanged: (langName) => `Idioma da interface alterado para ${langName}.`,
      cardsLost: 'Este projeto tinha fichas de cena que já não estão. Recuperá-las?',
      cardsLostOnSave: 'Este projeto tinha fichas que já não estão. Até escolher, não é guardado na pasta principal. Recuperá-las?',
      projectReplaced: 'A pasta principal tinha outra versão deste projeto. A sua foi guardada e ficou uma cópia da outra.',
      fileChanged: (name) => `Agora há outro projeto em “${name}”. Não foi alterado: guarde o seu com outro nome.`,
      seeBackups: 'Ver cópias',
      alreadyOpenOther: (name) => `«${name}» já está aberto, mas este ficheiro é diferente.`,
      openAsCopy: 'Abrir como cópia',
      cardsRecover: 'Recuperar',
      cardsWithout: 'Continuar sem elas',
      cardsRecovered: 'Fichas recuperadas.',
      backupFailed: (reason) => `Não foi possível fazer a cópia de segurança: ${reason}`,
      projectFileFailed: (reason) => `O projeto não foi guardado na pasta principal: ${reason}`,
    },
  },
};
