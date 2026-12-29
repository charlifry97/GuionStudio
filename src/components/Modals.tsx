import { createPortal } from 'react-dom';
import appIcon from '../assets/icono.svg';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { APP_VERSION, DOWNLOADS_PAGE, applyUpdate, checkForUpdate, desktopRestart, desktopStatus, updateMode, type UpdateStatus } from '../lib/updater';
import {
  X,
  Plus,
  Trash2,
  RotateCcw,
  Search,
  Replace,
  Check,
  AlertTriangle,
  Upload,
  Download,
  Loader2,
  BookOpen,
  Compass,
  Sparkles,
  Layers,
  Clapperboard,
  RefreshCw,
  Crown,
  FilePlus2,
} from 'lucide-react';
import { SCRIPT_TEMPLATES, type ScriptTemplate, type TemplateId } from '../lib/scriptTemplates';
import {
  FORMAT_EXTENSIONS,
  HIGHLIGHT_PALETTE,
  PARTIAL_SECTION_ORDER,
  SHADE_LABELS,
  SHORTCUT_ACTIONS,
  loadCompleteFormat,
  saveCompleteFormat,
} from '../lib/constants';
import { foldForSearch, replaceRangePreservingHighlights } from '../lib/parser';
import {
  exportCompletePackageZip,
  exportSingleSection,
  getProjectSectionsMap,
  foldersBridge,
  triggerDownload,
} from '../lib/exporters';
import { loadPersonalDictionary, savePersonalDictionary } from '../lib/storage';
import {
  SPELL_LANGUAGES,
  getDictionaryStatus,
  getSuggestions,
  isWordCorrect,
  loadDictionary,
} from '../lib/spellEngine';
import { UI_LANGUAGES } from '../lib/i18n';
import { PROFILE_DICT } from '../lib/i18nProfile';
import { credited, namesLeft, type Credit } from '../lib/credit';
import { useMyself } from '../lib/profile';
import { RoleTag } from './ProjectRole';
import { useI18n } from '../contexts/I18nContext';
import { useHeroMotion } from '../lib/heroMotion';
import { isPhone, isTablet } from '../lib/device';
import type {
  ExportFormat,
  GuionProjectFile,
  HighlightCategories,
  HighlightRange,
  PartialSectionName,
  ProjectMetadata,
  RecoveryEntry,
  SpellLanguage,
} from '../types/guion';

export function ModalFrame({
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-lg',
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const [closing, setClosing] = useState(false);
  const closeTimerRef = useRef<number | null>(null);

  const requestClose = () => {
    if (closing) return;
    setClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      onClose();
    }, 175);
  };

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        requestClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  return (
    <div
      data-closing={closing ? 'true' : 'false'}
      className="gs-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[3px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        data-closing={closing ? 'true' : 'false'}
        className={`gs-glass-popover gs-modal-panel w-full ${maxWidth} rounded-2xl overflow-hidden flex flex-col max-h-[88vh]`}
      >
        <div className="px-5 py-4 border-b border-[var(--gs-border)] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--gs-text)]">{title}</h2>
            {subtitle && <p className="text-xs text-[var(--gs-muted)] mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={requestClose}
            aria-label={t.common.close}
            className="gs-press group w-8 h-8 rounded-lg flex items-center justify-center text-[var(--gs-muted)] hover:text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4 transition-transform duration-200 group-hover:rotate-90" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>
  );
}

export const inputCls =
  'w-full h-9 px-3 rounded-lg bg-black/5 dark:bg-white/8 border border-[var(--gs-border)] text-sm text-[var(--gs-text)] placeholder:text-[var(--gs-muted)] focus:outline-none focus:ring-2 focus:ring-neutral-500/40 transition-shadow duration-200';
export const btnSecondary =
  'gs-press h-9 px-4 rounded-lg border border-[var(--gs-border)] bg-black/5 dark:bg-white/8 text-xs font-medium text-[var(--gs-text)] hover:bg-black/10 dark:hover:bg-white/14 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:pointer-events-none';
export const btnPrimary =
  'gs-press h-9 px-4 rounded-lg bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900 text-xs font-semibold hover:opacity-90 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-40 disabled:pointer-events-none shadow-sm hover:shadow';

// ────────────────────────── Metadata ──────────────────────────

export function MetadataModal({
  metadata,
  signature,
  onSave,
  onClose,
}: {
  metadata: ProjectMetadata;
  /** Quién firma el archivo */
  signature: string;
  onSave: (next: ProjectMetadata) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [form, setForm] = useState<ProjectMetadata>({ ...metadata });

  const fields: Array<{ key: keyof ProjectMetadata; label: string; placeholder: string }> = [
    { key: 'guionista', label: t.modals.metadata.writer, placeholder: t.modals.metadata.writerPh },
    { key: 'version', label: t.modals.metadata.version, placeholder: '1.0' },
    { key: 'fecha', label: t.modals.metadata.date, placeholder: t.modals.metadata.datePh },
    { key: 'productora', label: t.modals.metadata.producer, placeholder: t.modals.metadata.producerPh },
    {
      key: 'tipo de metraje',
      label: t.modals.metadata.footage,
      placeholder: t.modals.metadata.footagePh,
    },
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(form);
    onClose();
  };

  return (
    <ModalFrame
      title={t.modals.metadata.title}
      subtitle={t.modals.metadata.subtitle}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
        {fields.map(({ key, label, placeholder }) => (
          <label key={key} className="flex flex-col gap-1">
            <span className="text-xs font-medium text-[var(--gs-muted)]">{label}</span>
            <input
              type="text"
              value={form[key] ?? ''}
              onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
              placeholder={placeholder}
              className={inputCls}
            />
          </label>
        ))}
        <p className="text-xs text-[var(--gs-muted)] break-words">{signature}</p>

        <div className="mt-2 pt-3 border-t border-[var(--gs-border)] flex justify-end gap-2">
          <button type="button" onClick={onClose} className={btnSecondary}>
            {t.common.cancel}
          </button>
          <button type="submit" className={btnPrimary}>
            {t.modals.metadata.saveBtn}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

// ────────────────────────── Find & Replace ──────────────────────────

export function FindReplaceModal({
  text,
  ranges,
  onSelectMatch,
  onReplace,
  onNotify,
  onClose,
}: {
  text: string;
  ranges: HighlightRange[];
  onSelectMatch: (start: number, end: number) => void;
  onReplace: (nextText: string, nextRanges: HighlightRange[]) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [replacement, setReplacement] = useState('');
  const [ignoreAccents, setIgnoreAccents] = useState(true);
  const [currentMatch, setCurrentMatch] = useState<{ start: number; end: number } | null>(null);
  const [cursorIdx, setCursorIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const allMatches = useMemo(() => {
    const q = query;
    if (!q) return [];
    const hay = ignoreAccents ? foldForSearch(text) : text.toLowerCase();
    const needle = ignoreAccents ? foldForSearch(q) : q.toLowerCase();
    if (!needle) return [];
    const hits: Array<{ start: number; end: number }> = [];
    let pos = 0;
    while (pos <= hay.length - needle.length) {
      const idx = hay.indexOf(needle, pos);
      if (idx < 0) break;
      hits.push({ start: idx, end: idx + needle.length });
      pos = idx + Math.max(1, needle.length);
    }
    return hits;
  }, [text, query, ignoreAccents]);

  const handleFindNext = () => {
    if (!allMatches.length) {
      setCurrentMatch(null);
      onNotify(t.modals.findReplace.noneFound);
      return;
    }
    const nextIdx = cursorIdx % allMatches.length;
    const hit = allMatches[nextIdx];
    setCurrentMatch(hit);
    setCursorIdx((nextIdx + 1) % allMatches.length);
    onSelectMatch(hit.start, hit.end);
  };

  const handleReplaceSelection = () => {
    const target = currentMatch ?? allMatches[0];
    if (!target) {
      onNotify(t.modals.findReplace.findFirst);
      return;
    }
    const result = replaceRangePreservingHighlights(
      text,
      ranges,
      target.start,
      target.end,
      replacement
    );
    onReplace(result.text, result.ranges);
    const nextPos = target.start + replacement.length;
    setCurrentMatch(null);
    onSelectMatch(nextPos, nextPos);
    onNotify(t.modals.findReplace.replacedOne);
  };

  const handleReplaceAll = () => {
    if (!allMatches.length) {
      onNotify(t.modals.findReplace.noneFound);
      return;
    }
    let nextText = text;
    let nextRanges = ranges;
    // Apply from end to start so earlier offsets remain exact
    for (let i = allMatches.length - 1; i >= 0; i--) {
      const hit = allMatches[i];
      const res = replaceRangePreservingHighlights(
        nextText,
        nextRanges,
        hit.start,
        hit.end,
        replacement
      );
      nextText = res.text;
      nextRanges = res.ranges;
    }
    onReplace(nextText, nextRanges);
    setCurrentMatch(null);
    setCursorIdx(0);
    onNotify(t.modals.findReplace.replacedAll(allMatches.length));
  };

  return (
    <ModalFrame
      title={t.modals.findReplace.title}
      subtitle={t.modals.findReplace.subtitle}
      onClose={onClose}
      maxWidth="max-w-md"
    >
      <div className="flex flex-col gap-3.5">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[var(--gs-muted)]">
            {t.modals.findReplace.find}
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCursorIdx(0);
              setCurrentMatch(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleFindNext();
              }
            }}
            placeholder={t.modals.findReplace.findPh}
            className={inputCls}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-[var(--gs-muted)]">
            {t.modals.findReplace.replaceWith}
          </span>
          <input
            type="text"
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            placeholder={t.modals.findReplace.replaceWithPh}
            className={inputCls}
          />
        </label>

        <div className="flex items-center justify-between text-xs text-[var(--gs-muted)]">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={ignoreAccents}
              onChange={(e) => {
                setIgnoreAccents(e.target.checked);
                setCursorIdx(0);
              }}
              className="accent-neutral-800 dark:accent-neutral-200"
            />
            <span>{t.modals.findReplace.ignoreAccents}</span>
          </label>
          {query && (
            <span className="tabular-nums">
              {allMatches.length}{' '}
              {allMatches.length === 1 ? t.common.match : t.common.matches}
            </span>
          )}
        </div>

        <div className="mt-1 pt-3 border-t border-[var(--gs-border)] flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={handleFindNext}
            disabled={!query}
            className={btnSecondary}
          >
            <Search className="w-3.5 h-3.5" />
            <span>{t.modals.findReplace.findNext}</span>
          </button>
          <button
            type="button"
            onClick={handleReplaceSelection}
            disabled={!allMatches.length}
            className={btnSecondary}
          >
            <Replace className="w-3.5 h-3.5" />
            <span>{t.modals.findReplace.replace}</span>
          </button>
          <button
            type="button"
            onClick={handleReplaceAll}
            disabled={!allMatches.length}
            className={btnPrimary}
          >
            {t.modals.findReplace.replaceAll}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

// ────────────────────────── Highlight Categories ──────────────────────────

interface CatRow {
  id: string;
  originalName: string;
  name: string;
  color: string;
}

export function HighlightCategoriesModal({
  categories,
  ranges,
  onSave,
  onClose,
}: {
  categories: HighlightCategories;
  ranges: HighlightRange[];
  onSave: (nextCategories: HighlightCategories, nextRanges: HighlightRange[]) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [rows, setRows] = useState<CatRow[]>(() =>
    Object.entries(categories).map(([name, color], idx) => ({
      id: `cat-${idx}-${name}`,
      originalName: name,
      name,
      color,
    }))
  );
  const [openPickerId, setOpenPickerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const countByCat = useMemo(() => {
    const map: Record<string, number> = {};
    for (const r of ranges) {
      map[r.category] = (map[r.category] ?? 0) + 1;
    }
    return map;
  }, [ranges]);

  const handleAdd = () => {
    const id = `cat-new-${Date.now()}`;
    const used = new Set(rows.map((r) => r.name.trim()));
    let n = rows.length + 1;
    while (used.has(t.modals.highlights.defaultName(n))) n++;
    setRows((prev) => [
      ...prev,
      { id, originalName: '', name: t.modals.highlights.defaultName(n), color: '#FFF1A8' },
    ]);
  };

  const handleSave = () => {
    const cleaned = rows.map((r) => ({ ...r, name: r.name.trim() }));
    if (cleaned.length === 0) {
      setError(t.modals.highlights.errAtLeastOne);
      return;
    }
    if (cleaned.some((r) => !r.name)) {
      setError(t.modals.highlights.errAllNamed);
      return;
    }
    const uniqueNames = new Set(cleaned.map((r) => r.name));
    if (uniqueNames.size !== cleaned.length) {
      setError(t.modals.highlights.errDuplicate);
      return;
    }

    const nextCats: HighlightCategories = {};
    const renameMap = new Map<string, string>();
    for (const row of cleaned) {
      nextCats[row.name] = row.color;
      if (row.originalName) renameMap.set(row.originalName, row.name);
    }

    const nextRanges: HighlightRange[] = [];
    for (const r of ranges) {
      const target = renameMap.get(r.category);
      if (target && target in nextCats) {
        nextRanges.push({ ...r, category: target });
      }
    }

    onSave(nextCats, nextRanges);
    onClose();
  };

  return (
    <ModalFrame
      title={t.modals.highlights.title}
      subtitle={t.modals.highlights.subtitle}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3">
        {rows.map((row) => {
          const pickerOpen = openPickerId === row.id;
          const usedCount = row.originalName ? countByCat[row.originalName] ?? 0 : 0;
          return (
            <div
              key={row.id}
              className="rounded-xl border border-[var(--gs-border)] bg-black/[0.03] dark:bg-white/[0.04] p-2.5 flex flex-col gap-2"
            >
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOpenPickerId(pickerOpen ? null : row.id)}
                  title={t.modals.highlights.pickColor}
                  className="gs-press w-8 h-8 rounded-lg border border-black/25 shrink-0 cursor-pointer hover:scale-110 hover:rotate-[-4deg]"
                  style={{ backgroundColor: row.color }}
                />
                <input
                  type="text"
                  value={row.name}
                  onChange={(e) => {
                    setError(null);
                    setRows((prev) =>
                      prev.map((item) =>
                        item.id === row.id ? { ...item, name: e.target.value } : item
                      )
                    );
                  }}
                  className={inputCls}
                />
                <span className="text-[11px] text-[var(--gs-muted)] tabular-nums shrink-0 w-10 text-right">
                  {usedCount}
                </span>
                <button
                  type="button"
                  disabled={rows.length <= 1}
                  onClick={() => setRows((prev) => prev.filter((item) => item.id !== row.id))}
                  title={t.modals.highlights.deleteCat}
                  aria-label={t.modals.highlights.deleteCat}
                  className="gs-press w-8 h-8 rounded-lg flex items-center justify-center text-[var(--gs-muted)] hover:text-red-600 dark:hover:text-red-400 hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="gs-accordion" data-open={pickerOpen ? 'true' : 'false'}>
                <div>
                  <div className="pt-2 border-t border-[var(--gs-border)] grid grid-cols-7 gap-1.5">
                    {HIGHLIGHT_PALETTE.map((group, gIdx) => (
                      <div key={group.name} className="flex flex-col gap-1 items-center">
                        {group.shades.map((hex, idx) => (
                          <button
                            key={hex}
                            type="button"
                            title={`${t.modals.highlights.paletteNames[gIdx] ?? group.name} (${t.modals.highlights.shadeLabels[idx] ?? SHADE_LABELS[idx]})`}
                            onClick={() => {
                              setRows((prev) =>
                                prev.map((item) =>
                                  item.id === row.id ? { ...item, color: hex } : item
                                )
                              );
                              setOpenPickerId(null);
                            }}
                            className={`gs-press w-full h-6 rounded border cursor-pointer hover:scale-110 ${
                              row.color.toUpperCase() === hex.toUpperCase()
                                ? 'border-neutral-900 dark:border-white ring-1 ring-neutral-900/50 scale-105'
                                : 'border-black/20'
                            }`}
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

        <div className="flex items-center justify-between pt-3 border-t border-[var(--gs-border)]">
          <button type="button" onClick={handleAdd} className={btnSecondary}>
            <Plus className="w-3.5 h-3.5" />
            <span>{t.modals.highlights.addCat}</span>
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={btnSecondary}>
              {t.common.cancel}
            </button>
            <button type="button" onClick={handleSave} className={btnPrimary}>
              {t.common.apply}
            </button>
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}

// ────────────────────────── Exports ──────────────────────────

function FormatRadioList({
  value,
  onChange,
}: {
  value: ExportFormat;
  onChange: (fmt: ExportFormat) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
      {(Object.keys(FORMAT_EXTENSIONS) as ExportFormat[]).map((fmt) => {
        const label = t.modals.formats[fmt];
        const active = value === fmt;
        return (
          <button
            key={fmt}
            type="button"
            onClick={() => onChange(fmt)}
            className={`px-3 py-2 rounded-lg border text-left text-xs transition-colors flex items-center justify-between gap-2 cursor-pointer ${
              active
                ? 'border-neutral-800 dark:border-neutral-200 bg-black/8 dark:bg-white/12 font-semibold text-[var(--gs-text)]'
                : 'border-[var(--gs-border)] text-[var(--gs-text)] hover:bg-black/5 dark:hover:bg-white/8'
            }`}
          >
            <span className="truncate">{label}</span>
            {active && <Check className="w-3.5 h-3.5 shrink-0" />}
          </button>
        );
      })}
    </div>
  );
}

/** Qué se dice de quien escribe en lo exportado */
function CreditOptions({ project, value, onChange }: { project: GuionProjectFile; value: Credit; onChange: (next: Credit) => void }) {
  const { lang } = useI18n();
  const p = PROFILE_DICT[lang];
  const own = useMyself();
  const left = value.anonymous ? namesLeft(project) : [];
  // Solo si el contacto llegaría a salir: el guion lo firma esta persona
  const canContact = own && Boolean(credited(project, { contact: true }).metadata.contacto);
  return (
    <div className="flex flex-col gap-2 text-xs">
      <label className="flex items-start gap-2 cursor-pointer">
        <input type="checkbox" className="mt-0.5" checked={Boolean(value.anonymous)} onChange={(e) => onChange({ anonymous: e.target.checked })} />
        <span><span className="font-medium">{p.anonymous}</span><span className="block text-[var(--gs-muted)]">{p.anonymousHint}</span></span>
      </label>
      {left.length > 0 && <p role="alert" className="font-medium text-red-700 dark:text-red-300">{p.namesLeft(left.join(', '))}</p>}
      {canContact && !value.anonymous && (
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={Boolean(value.contact)} onChange={(e) => onChange({ contact: e.target.checked })} />
          <span className="font-medium">{p.contact}</span>
        </label>
      )}
    </div>
  );
}

export function ExportScriptModal({
  project,
  onDone,
  onError,
  onClose,
}: {
  project: GuionProjectFile;
  onDone: (fileName: string) => void;
  onError: (msg: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [fmt, setFmt] = useState<ExportFormat>('pdf');
  const [busy, setBusy] = useState(false);
  const [credit, setCredit] = useState<Credit>({});

  const handleExport = async () => {
    setBusy(true);
    try {
      const fileName = await exportSingleSection(credited(project, credit), 'Guion', fmt);
      onDone(fileName);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : t.modals.exportScript.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={t.modals.exportScript.title}
      subtitle={t.modals.exportScript.subtitle}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <FormatRadioList value={fmt} onChange={setFmt} />
        <CreditOptions project={project} value={credit} onChange={setCredit} />
        <div className="pt-3 border-t border-[var(--gs-border)] flex justify-end gap-2">
          <button type="button" onClick={onClose} className={btnSecondary}>
            {t.common.cancel}
          </button>
          <button type="button" disabled={busy} onClick={handleExport} className={btnPrimary}>
            {busy ? t.modals.exportScript.exporting : t.modals.exportScript.exportBtn}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

export function ExportPartialModal({
  project,
  onDone,
  onError,
  onClose,
}: {
  project: GuionProjectFile;
  onDone: (fileName: string) => void;
  onError: (msg: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const sectionsMap = useMemo(() => getProjectSectionsMap(project), [project]);
  const [section, setSection] = useState<PartialSectionName>(() => {
    const firstNonEmpty = PARTIAL_SECTION_ORDER.find((k) => sectionsMap[k]?.trim());
    return firstNonEmpty ?? 'Guion';
  });
  const [fmt, setFmt] = useState<ExportFormat>('docx');
  const [busy, setBusy] = useState(false);
  const [credit, setCredit] = useState<Credit>({});

  const handleExport = async () => {
    setBusy(true);
    try {
      const fileName = await exportSingleSection(credited(project, credit), section, fmt);
      onDone(fileName);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : t.modals.exportPartial.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={t.modals.exportPartial.title}
      subtitle={t.modals.exportPartial.subtitle(project.title || t.common.untitled)}
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <div>
          <span className="block text-xs font-medium text-[var(--gs-muted)] mb-2">
            {t.modals.exportPartial.sectionLabel}
          </span>
          <div className="flex flex-col gap-1">
            {PARTIAL_SECTION_ORDER.map((name) => {
              const empty = !sectionsMap[name]?.trim();
              const active = section === name;
              return (
                <button
                  key={name}
                  type="button"
                  disabled={empty}
                  onClick={() => setSection(name)}
                  className={`px-3 py-2 rounded-lg border text-left text-xs flex items-center justify-between cursor-pointer disabled:opacity-40 disabled:pointer-events-none ${
                    active
                      ? 'border-neutral-800 dark:border-neutral-200 bg-black/8 dark:bg-white/12 font-semibold text-[var(--gs-text)]'
                      : 'border-[var(--gs-border)] text-[var(--gs-text)] hover:bg-black/5 dark:hover:bg-white/8'
                  }`}
                >
                  <span>{t.modals.sections[name]}</span>
                  <span className="text-[11px] text-[var(--gs-muted)]">
                    {empty ? t.common.empty : active ? '✓' : t.common.available}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-[var(--gs-muted)] mb-2">
            {t.modals.exportPartial.formatLabel}
          </span>
          <FormatRadioList value={fmt} onChange={setFmt} />
        <CreditOptions project={project} value={credit} onChange={setCredit} />
        </div>

        <div className="pt-3 border-t border-[var(--gs-border)] flex justify-end gap-2">
          <button type="button" onClick={onClose} className={btnSecondary}>
            {t.common.cancel}
          </button>
          <button
            type="button"
            disabled={busy || !sectionsMap[section]?.trim()}
            onClick={handleExport}
            className={btnPrimary}
          >
            {busy ? t.modals.exportPartial.exporting : t.modals.exportPartial.exportBtn}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

export function ExportCompleteModal({
  project,
  onSaveProject,
  onDone,
  onError,
  onClose,
}: {
  project: GuionProjectFile;
  /** Guarda el .guion en la Carpeta madre (app instalada) */
  onSaveProject: () => Promise<void>;
  onDone: (fileName: string) => void;
  onError: (msg: string) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [fmt, setFmtState] = useState<ExportFormat>(loadCompleteFormat);
  const setFmt = (next: ExportFormat) => {
    setFmtState(next);
    saveCompleteFormat(next);
  };
  const [busy, setBusy] = useState(false);
  const [credit, setCredit] = useState<Credit>({});

  const handleExport = async () => {
    setBusy(true);
    try {
      const zipName = await exportCompletePackageZip(credited(project, credit), fmt, onSaveProject);
      onDone(zipName);
      onClose();
    } catch (err) {
      onError(err instanceof Error ? err.message : t.modals.exportComplete.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={t.modals.exportComplete.title}
      subtitle={
        foldersBridge()
          ? 'Cada sección se guarda en su carpeta, dentro de la Carpeta madre del proyecto.'
          : t.modals.exportComplete.subtitle
      }
      onClose={onClose}
    >
      <div className="flex flex-col gap-4">
        <FormatRadioList value={fmt} onChange={setFmt} />
        <CreditOptions project={project} value={credit} onChange={setCredit} />
        <div className="pt-3 border-t border-[var(--gs-border)] flex justify-end gap-2">
          <button type="button" onClick={onClose} className={btnSecondary}>
            {t.common.cancel}
          </button>
          <button type="button" disabled={busy} onClick={handleExport} className={btnPrimary}>
            {busy
              ? t.modals.exportComplete.packing
              : foldersBridge()
                ? 'Guardar en Carpeta madre'
                : t.modals.exportComplete.downloadBtn}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

// ────────────────────────── Spellcheck & Dictionary ──────────────────────────

export function SpellcheckModal({
  enabled,
  lang,
  extraLangs,
  ignoreCharacters,
  onToggleEnabled,
  onChangeLang,
  onChangeExtraLangs,
  onToggleIgnoreCharacters,
  onDictionaryChanged,
  onClose,
}: {
  enabled: boolean;
  lang: SpellLanguage;
  extraLangs: SpellLanguage[];
  ignoreCharacters: boolean;
  onToggleEnabled: (next: boolean) => void;
  onChangeLang: (next: SpellLanguage) => void;
  onChangeExtraLangs: (next: SpellLanguage[]) => void;
  onToggleIgnoreCharacters: (next: boolean) => void;
  onDictionaryChanged: () => void;
  onClose: () => void;
}) {
  const { t, lang: uiLang, setLang: setUiLang } = useI18n();
  const [words, setWords] = useState<string[]>(() => loadPersonalDictionary(lang));
  const [newWord, setNewWord] = useState('');
  const [testWord, setTestWord] = useState('');
  const [statusTick, setStatusTick] = useState(0);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setWords(loadPersonalDictionary(lang));
    setImportNotice(null);
  }, [lang]);

  // Preload active languages so status badges & quick tester stay live
  useEffect(() => {
    let active = true;
    const targets = [lang, ...extraLangs.filter((c) => c !== lang)];
    for (const code of targets) {
      if (getDictionaryStatus(code) === 'idle') {
        void loadDictionary(code)
          .catch(() => undefined)
          .finally(() => {
            if (active) setStatusTick((tTick) => tTick + 1);
          });
      }
    }
    return () => {
      active = false;
    };
  }, [lang, extraLangs]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newWord.trim();
    if (!cleaned) return;
    if (words.some((w) => w.toLowerCase() === cleaned.toLowerCase())) {
      setNewWord('');
      return;
    }
    const next = [...words, cleaned].sort((a, b) => a.localeCompare(b, uiLang));
    setWords(next);
    savePersonalDictionary(lang, next);
    onDictionaryChanged();
    setNewWord('');
  };

  const handleRemove = (word: string) => {
    const next = words.filter((w) => w !== word);
    setWords(next);
    savePersonalDictionary(lang, next);
    onDictionaryChanged();
  };

  const handleToggleExtra = (code: SpellLanguage) => {
    if (code === lang) return;
    const exists = extraLangs.includes(code);
    const next = exists ? extraLangs.filter((c) => c !== code) : [...extraLangs, code];
    onChangeExtraLangs(next);
    if (!exists && getDictionaryStatus(code) !== 'ready') {
      setStatusTick((tTick) => tTick + 1);
      void loadDictionary(code)
        .catch(() => undefined)
        .finally(() => setStatusTick((tTick) => tTick + 1));
    }
  };

  const handleImportDict = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      const incoming = content
        .split(/\r?\n|,|;/)
        .map((w) => w.trim())
        .filter((w) => w.length >= 2 && !w.startsWith('#'));
      if (incoming.length === 0) {
        setImportNotice(t.modals.spellcheck.importInvalid);
        return;
      }
      const merged = Array.from(new Set([...words, ...incoming])).sort((a, b) =>
        a.localeCompare(b, uiLang)
      );
      const addedCount = merged.length - words.length;
      setWords(merged);
      savePersonalDictionary(lang, merged);
      onDictionaryChanged();
      setImportNotice(t.modals.spellcheck.importAdded(addedCount));
    } catch {
      setImportNotice(t.modals.spellcheck.importError);
    }
  };

  const handleExportDict = () => {
    if (words.length === 0) return;
    triggerDownload(words.join('\n') + '\n', `diccionario_${lang}.txt`, 'text/plain;charset=utf-8');
  };

  const quickTestResult = useMemo(() => {
    void statusTick;
    const trimmed = testWord.trim();
    if (!trimmed || getDictionaryStatus(lang) !== 'ready') return null;
    const ctx = {
      primaryLang: lang,
      extraLangs,
      personalWords: new Set(words.map((w) => w.toLowerCase())),
      ignoredWords: new Set<string>(),
      characterTokens: new Set<string>(),
      ignoreCharacters: false,
    };
    const ok = isWordCorrect(trimmed, ctx);
    return {
      ok,
      suggestions: ok ? [] : getSuggestions(trimmed, ctx, 6),
    };
  }, [testWord, lang, extraLangs, words, statusTick]);

  return (
    <ModalFrame
      title={t.modals.spellcheck.title}
      subtitle={t.modals.spellcheck.subtitle}
      onClose={onClose}
      maxWidth="max-w-xl"
    >
      <div className="flex flex-col gap-4">
        {/* Full interface language selector */}
        <div className="rounded-xl border border-[var(--gs-border)] bg-black/[0.03] dark:bg-white/[0.04] p-3 flex flex-col gap-2">
          <div>
            <span className="text-xs font-semibold text-[var(--gs-text)] block">
              {t.modals.spellcheck.uiLangTitle}
            </span>
            <p className="text-[11px] text-[var(--gs-muted)] mt-0.5">
              {t.modals.spellcheck.uiLangHint}
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {UI_LANGUAGES.map((meta) => {
              const active = uiLang === meta.code;
              return (
                <button
                  key={meta.code}
                  type="button"
                  onClick={() => setUiLang(meta.code)}
                  className={`gs-press h-9 px-2.5 rounded-lg border text-xs font-medium flex items-center justify-between gap-1.5 cursor-pointer ${
                    active
                      ? 'border-neutral-800 dark:border-neutral-200 bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                      : 'border-[var(--gs-border)] bg-transparent text-[var(--gs-text)] hover:bg-black/6 dark:hover:bg-white/10'
                  }`}
                >
                  <span className="truncate">{meta.nativeLabel}</span>
                  {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2 py-2 border-b border-[var(--gs-border)]">
          <label className="flex items-center justify-between cursor-pointer select-none">
            <span className="text-sm font-medium text-[var(--gs-text)]">
              {t.modals.spellcheck.activeLabel}
            </span>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => onToggleEnabled(e.target.checked)}
              className="w-4 h-4 accent-neutral-800 dark:accent-neutral-200 cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer select-none">
            <span className="text-xs text-[var(--gs-muted)]">
              {t.modals.spellcheck.ignoreCharsLabel}
            </span>
            <input
              type="checkbox"
              checked={ignoreCharacters}
              onChange={(e) => onToggleIgnoreCharacters(e.target.checked)}
              className="w-4 h-4 accent-neutral-800 dark:accent-neutral-200 cursor-pointer"
            />
          </label>
        </div>

        {/* Primary language */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[var(--gs-text)]">
            {t.modals.spellcheck.primaryLang}
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {SPELL_LANGUAGES.map((meta) => {
              const active = lang === meta.code;
              const status = getDictionaryStatus(meta.code);
              void statusTick;
              return (
                <button
                  key={meta.code}
                  type="button"
                  onClick={() => onChangeLang(meta.code)}
                  className={`gs-press px-2.5 py-2 rounded-lg border text-left flex flex-col gap-0.5 cursor-pointer ${
                    active
                      ? 'border-neutral-800 dark:border-neutral-200 bg-black/8 dark:bg-white/14 text-[var(--gs-text)]'
                      : 'border-[var(--gs-border)] text-[var(--gs-muted)] hover:text-[var(--gs-text)] hover:bg-black/[0.03] dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-[var(--gs-text)]">
                      {meta.shortLabel}
                    </span>
                    {status === 'loading' ? (
                      <Loader2 className="w-3 h-3 animate-spin text-[var(--gs-muted)]" />
                    ) : status === 'ready' ? (
                      <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                    ) : null}
                  </div>
                  <span className="text-[11px] leading-tight truncate">
                    {t.spell.languages[meta.code].region}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Extra bilingual languages */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[var(--gs-text)]">
            {t.modals.spellcheck.extraLangsTitle}
          </span>
          <p className="text-[11px] text-[var(--gs-muted)]">
            {t.modals.spellcheck.extraLangsHint}
          </p>
          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {SPELL_LANGUAGES.filter((m) => m.code !== lang).map((meta) => {
              const selected = extraLangs.includes(meta.code);
              return (
                <button
                  key={meta.code}
                  type="button"
                  onClick={() => handleToggleExtra(meta.code)}
                  className={`gs-press h-7 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    selected
                      ? 'border-neutral-800 dark:border-neutral-200 bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
                      : 'border-[var(--gs-border)] text-[var(--gs-muted)] hover:text-[var(--gs-text)]'
                  }`}
                >
                  <span>{t.spell.languages[meta.code].label}</span>
                  {selected && <Check className="w-3 h-3" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Quick engine tester */}
        <div className="rounded-xl border border-[var(--gs-border)] bg-black/[0.025] dark:bg-white/[0.03] p-3 flex flex-col gap-2">
          <span className="text-xs font-semibold text-[var(--gs-text)]">
            {t.modals.spellcheck.testerTitle}
          </span>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={testWord}
              onChange={(e) => setTestWord(e.target.value)}
              placeholder={t.modals.spellcheck.testerPh}
              className={inputCls}
            />
            {quickTestResult && (
              <span
                className={`text-xs font-semibold whitespace-nowrap shrink-0 ${
                  quickTestResult.ok
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {quickTestResult.ok
                  ? t.modals.spellcheck.correct
                  : t.modals.spellcheck.notRecognized}
              </span>
            )}
          </div>
          {quickTestResult && !quickTestResult.ok && quickTestResult.suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-[var(--gs-muted)]">{t.modals.spellcheck.suggestionsLabel}</span>
              {quickTestResult.suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setTestWord(s)}
                  className="gs-press px-2 py-0.5 rounded bg-black/8 dark:bg-white/12 text-[var(--gs-text)] hover:bg-black/15 cursor-pointer"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Personal dictionary */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--gs-text)]">
              {t.modals.spellcheck.personalDict(
                SPELL_LANGUAGES.find((l) => l.code === lang)?.shortLabel ?? '',
                words.length
              )}
            </span>
            <div className="flex items-center gap-1.5">
              <input
                ref={fileRef}
                type="file"
                accept=".txt,.dic"
                onChange={handleImportDict}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="gs-press h-7 px-2 rounded-lg border border-[var(--gs-border)] text-[11px] text-[var(--gs-text)] hover:bg-black/6 dark:hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                <span>{t.common.import}</span>
              </button>
              <button
                type="button"
                disabled={words.length === 0}
                onClick={handleExportDict}
                className="gs-press h-7 px-2 rounded-lg border border-[var(--gs-border)] text-[11px] text-[var(--gs-text)] hover:bg-black/6 dark:hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer disabled:opacity-35 disabled:pointer-events-none"
              >
                <Download className="w-3 h-3" />
                <span>{t.common.export}</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleAdd} className="flex gap-2">
            <input
              type="text"
              value={newWord}
              onChange={(e) => setNewWord(e.target.value)}
              placeholder={t.modals.spellcheck.newWordPh}
              className={inputCls}
            />
            <button type="submit" className={btnSecondary}>
              <Plus className="w-3.5 h-3.5" />
              <span>{t.common.add}</span>
            </button>
          </form>

          {importNotice && (
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400">{importNotice}</p>
          )}

          {words.length === 0 ? (
            <p className="text-xs text-[var(--gs-muted)] py-1.5">
              {t.modals.spellcheck.emptyDict}
            </p>
          ) : (
            <div className="max-h-36 overflow-y-auto flex flex-col gap-1 pt-0.5">
              {words.map((word) => (
                <div
                  key={word}
                  className="px-3 py-1.5 rounded-lg bg-black/[0.03] dark:bg-white/[0.05] flex items-center justify-between text-xs text-[var(--gs-text)]"
                >
                  <span>{word}</span>
                  <button
                    type="button"
                    onClick={() => handleRemove(word)}
                    aria-label={t.modals.spellcheck.removeWordAria(word)}
                    className="gs-press text-[var(--gs-muted)] hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-[var(--gs-border)] flex justify-end">
          <button type="button" onClick={onClose} className={btnPrimary}>
            {t.common.done}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

// ────────────────────────── Keyboard Shortcuts ──────────────────────────

export function ShortcutsModal({
  shortcuts,
  onSave,
  onClose,
}: {
  shortcuts: Record<string, string>;
  onSave: (next: Record<string, string>) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [draft, setDraft] = useState<Record<string, string>>({ ...shortcuts });
  const [error, setError] = useState<string | null>(null);

  const handleRestoreDefaults = () => {
    const defaults = Object.fromEntries(SHORTCUT_ACTIONS.map((a) => [a.id, a.defaultAccel]));
    setDraft(defaults);
    setError(null);
  };

  const handleSave = () => {
    const seen = new Map<string, string>();
    for (const def of SHORTCUT_ACTIONS) {
      const accel = (draft[def.id] ?? '').trim().toLowerCase();
      if (!accel) continue;
      const label = t.modals.shortcuts.labels[def.id] ?? def.label;
      if (seen.has(accel)) {
        setError(t.modals.shortcuts.duplicateErr(seen.get(accel)!, label));
        return;
      }
      seen.set(accel, label);
    }
    onSave(draft);
    onClose();
  };

  return (
    <ModalFrame
      title={t.modals.shortcuts.title}
      subtitle={t.modals.shortcuts.subtitle}
      onClose={onClose}
      maxWidth="max-w-xl"
    >
      <div className="flex flex-col gap-3">
        <div className="max-h-[48vh] overflow-y-auto pr-1 flex flex-col gap-1.5">
          {SHORTCUT_ACTIONS.map((action) => (
            <div
              key={action.id}
              className="flex items-center justify-between gap-3 px-2.5 py-1.5 rounded-lg bg-black/[0.025] dark:bg-white/[0.03]"
            >
              <span className="text-xs text-[var(--gs-text)]">
                {t.modals.shortcuts.labels[action.id] ?? action.label}
              </span>
              <input
                type="text"
                value={draft[action.id] ?? ''}
                onChange={(e) => {
                  setError(null);
                  setDraft((prev) => ({ ...prev, [action.id]: e.target.value }));
                }}
                className="w-36 h-7 px-2 rounded-md bg-black/5 dark:bg-white/10 border border-[var(--gs-border)] text-xs text-right font-script text-[var(--gs-text)] focus:outline-none focus:ring-2 focus:ring-neutral-500/40"
              />
            </div>
          ))}
        </div>

        {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}

        <div className="pt-3 border-t border-[var(--gs-border)] flex items-center justify-between">
          <button type="button" onClick={handleRestoreDefaults} className={btnSecondary}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t.modals.shortcuts.restore}</span>
          </button>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={btnSecondary}>
              {t.common.cancel}
            </button>
            <button type="button" onClick={handleSave} className={btnPrimary}>
              {t.common.save}
            </button>
          </div>
        </div>
      </div>
    </ModalFrame>
  );
}

// ────────────────────────── Recovery ──────────────────────────

export function RecoveryModal({
  entries,
  onRecover,
  onDiscard,
  onClose,
}: {
  entries: RecoveryEntry[];
  onRecover: (entry: RecoveryEntry, sourceEl?: HTMLElement | null) => void;
  onDiscard: (id: string) => void;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  // Se mueve como la tarjeta de Inicio (imán y colores que siguen al ratón); en el móvil
  // y la tableta solo flota, sin seguir el dedo
  const heroRef = useRef<HTMLDivElement>(null);
  useHeroMotion(heroRef, !isPhone() && !isTablet());
  const formatTime = (ts: number) => {
    try {
      return new Intl.DateTimeFormat(lang, {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(ts));
    } catch {
      return '';
    }
  };

  // Con el aspecto de la tarjeta de Inicio: colores de GuionStudio, icono y botones claros
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div
      className="gs-modal-backdrop fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[3px]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.modals.recovery.title}
        className="gs-modal-panel relative w-full max-w-lg"
      >
        {/* La entrada del modal anima su propio transform; flotación e imán van en capas interiores */}
        <div className="gs-hero-float">
        <div
          ref={heroRef}
          className="gs-hero gs-hero-glass relative rounded-2xl p-6 sm:p-7 text-[#f7f7f4] flex flex-col gap-4 max-h-[88vh] overflow-hidden"
        >
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-2xl sm:text-[28px] font-bold leading-tight">{t.modals.recovery.title}</h2>
            <p className="text-sm text-white/85 mt-1.5 leading-relaxed">{t.modals.recovery.subtitle}</p>
          </div>
          <img src={appIcon} alt="" aria-hidden="true" className="gs-hero-icon w-14 h-14 sm:w-16 sm:h-16 shrink-0" />
        </div>
        <div className="flex flex-col gap-2.5 overflow-y-auto min-h-0 -mx-1 px-1">
          {entries.map((entry) => (
            <div
              key={entry.id}
              className="rounded-xl bg-white/12 border border-white/20 backdrop-blur-sm p-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <span className="truncate">{entry.title || t.common.untitled}</span>
                  <RoleTag onColor reviewing={entry.project.reviewing} />
                </div>
                <div className="text-xs text-white/75 tabular-nums truncate">
                  {entry.baseFile || t.modals.recovery.newDraft} · {formatTime(entry.savedAt)}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onDiscard(entry.id)}
                  className="gs-press h-9 px-3.5 rounded-lg border border-white/30 text-xs font-semibold text-white hover:bg-white/12 cursor-pointer"
                >
                  {t.common.discard}
                </button>
                <button
                  type="button"
                  onClick={(e) => onRecover(entry, e.currentTarget)}
                  className="gs-press h-9 px-3.5 rounded-lg bg-[#f0efe9] text-[#171b22] text-xs font-bold hover:bg-white shadow-sm cursor-pointer"
                >
                  {t.modals.recovery.recover}
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="gs-press h-9 px-4 rounded-lg border border-white/30 text-sm font-medium text-white hover:bg-white/12 cursor-pointer"
          >
            {t.modals.recovery.notNow}
          </button>
        </div>
        </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

// ────────────────────────── Unsaved Changes ──────────────────────────

export function UnsavedChangesModal({
  title,
  onSave,
  onDiscard,
  onCancel,
}: {
  title: string;
  onSave: () => void;
  onDiscard: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  return (
    <ModalFrame
      title={t.modals.unsaved.title}
      onClose={onCancel}
      maxWidth="max-w-sm"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <p className="text-sm text-[var(--gs-text)] leading-relaxed">
            {t.modals.unsaved.body(title)}
          </p>
        </div>
        <div className="pt-2 border-t border-[var(--gs-border)] flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onCancel} className={btnSecondary}>
            {t.common.cancel}
          </button>
          <button type="button" onClick={onDiscard} className={btnSecondary}>
            {t.modals.unsaved.discardChanges}
          </button>
          <button type="button" onClick={onSave} className={btnPrimary}>
            {t.common.save}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

// ────────────────────────── About ──────────────────────────

export function AboutModal({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  return (
    <ModalFrame title={t.modals.about.title} onClose={onClose} maxWidth="max-w-sm">
      <div className="flex flex-col items-center text-center gap-3 py-2">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#17263b] to-[#344b68] text-[#f7f7f4] flex items-center justify-center font-display text-2xl font-bold shadow-md">
          G
        </div>
        <div>
          <h3 className="font-display text-2xl font-bold text-[var(--gs-text)]">GuionStudio</h3>
          <p className="text-xs text-[var(--gs-muted)] mt-0.5">
            {t.modals.about.version} {APP_VERSION}
          </p>
        </div>
        <p className="text-sm text-[var(--gs-text)]/85 leading-relaxed">
          {t.modals.about.description}
        </p>
        <p className="text-xs text-[var(--gs-muted)] pt-2 border-t border-[var(--gs-border)] w-full">
          {t.modals.about.author}
        </p>
        <button type="button" onClick={onClose} className={`${btnPrimary} mt-1`}>
          {t.common.close}
        </button>
      </div>
    </ModalFrame>
  );
}

// ────────────────────────── Cerrar con cambios sin guardar ──────────────────────────

export function QuitUnsavedModal({
  titles,
  onSaveAll,
  onDiscard,
  onCancel,
}: {
  titles: string[];
  onSaveAll: () => Promise<void> | void;
  onDiscard: () => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [saving, setSaving] = useState(false);
  return (
    <ModalFrame title={t.quit.title} subtitle={t.quit.body} onClose={onCancel} maxWidth="max-w-md">
      <div className="flex flex-col gap-3">
        <ul className="flex flex-col gap-1.5 text-sm text-[var(--gs-text)]">
          {titles.map((title, i) => (
            <li key={`${title}-${i}`} className="rounded-lg border border-[var(--gs-border)] px-3 py-2 font-medium truncate">
              {title}
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <button type="button" className={btnSecondary} onClick={onCancel} disabled={saving}>
            {t.common.cancel}
          </button>
          <button type="button" className={btnSecondary} onClick={onDiscard} disabled={saving}>
            {t.quit.discard}
          </button>
          <button
            type="button"
            className={btnPrimary}
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSaveAll();
              } finally {
                setSaving(false);
              }
            }}
          >
            {t.quit.saveAll}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

// ────────────────────────── Actualizar programa ──────────────────────────

export function UpdateModal({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const mode = updateMode();
  const [status, setStatus] = useState<UpdateStatus>({ state: 'checking' });
  const [progress, setProgress] = useState(0);
  const [androidOpened, setAndroidOpened] = useState(false);

  const check = useCallback(async () => {
    setStatus({ state: 'checking' });
    setStatus(await checkForUpdate().catch((e) => ({ state: 'error' as const, error: String(e instanceof Error ? e.message : e) })));
  }, []);
  useEffect(() => {
    void check();
  }, [check]);

  // En el PC, el Mac y Windows el lanzador trabaja en segundo plano: se pregunta cómo va
  const busy = status.state === 'checking' || status.state === 'downloading' || status.state === 'installing';
  useEffect(() => {
    if (mode !== 'desktop' || !busy) return;
    const timer = window.setInterval(async () => {
      const next = await desktopStatus().catch(() => null);
      if (next) {
        setStatus(next);
        if (typeof next.progress === 'number') setProgress(next.progress);
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [mode, busy]);

  const update = async () => {
    setProgress(0);
    setStatus((s) => ({ ...s, state: 'downloading' }));
    try {
      const next = await applyUpdate(setProgress);
      if (mode === 'android') {
        setAndroidOpened(true);
        setStatus((s) => ({ ...s, state: 'done' }));
      } else setStatus(next);
    } catch (e) {
      setStatus({ state: 'error', error: String(e instanceof Error ? e.message : e) });
    }
  };

  const latest = status.latest ?? '';
  return (
    <ModalFrame title={t.update.title} subtitle={t.update.current(APP_VERSION)} onClose={onClose} maxWidth="max-w-md">
      <div className="flex flex-col gap-3 text-sm text-[var(--gs-text)]">
        {status.state === 'checking' && <p className="text-[var(--gs-muted)]">{t.update.checking}</p>}
        {status.state === 'uptodate' && <p>{t.update.upToDate(latest || APP_VERSION)}</p>}
        {status.state === 'error' && <p className="text-red-600 dark:text-red-400 break-words">{status.error}</p>}

        {(status.state === 'available' || status.state === 'downloading' || status.state === 'installing') && (
          <>
            <p className="font-semibold">{t.update.available(latest)}</p>
            {status.notes && (
              <details className="rounded-lg border border-[var(--gs-border)] px-3 py-2 text-xs text-[var(--gs-muted)]">
                <summary className="cursor-pointer font-medium text-[var(--gs-text)]">{t.update.notes}</summary>
                <p className="mt-2 whitespace-pre-wrap">{status.notes.replace(/\*\*/g, '')}</p>
              </details>
            )}
          </>
        )}

        {status.state === 'available' && mode === 'ios' && (
          <div className="rounded-lg bg-black/5 dark:bg-white/8 p-3 flex flex-col gap-2">
            <p className="font-medium">{t.update.iosAvailable}</p>
            <ol className="list-decimal pl-5 flex flex-col gap-1 text-[13px]">
              {t.update.iosSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>
        )}
        {status.state === 'available' && mode === 'web' && <p className="text-[var(--gs-muted)]">{t.update.webHint}</p>}
        {status.state === 'available' && mode === 'desktop' && (
          <p className="text-xs text-[var(--gs-muted)]">
            {t.update.saveFirst} {navigator.userAgent.includes('Linux') ? t.update.passwordHint : ''}
          </p>
        )}
        {status.state === 'available' && mode === 'android' && <p className="text-xs text-[var(--gs-muted)]">{t.update.androidUnknown}</p>}

        {(status.state === 'downloading' || status.state === 'installing') && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs text-[var(--gs-muted)]">
              {status.state === 'downloading' ? `${t.update.downloading} ${Math.round(progress * 100)} %` : t.update.installing}
            </span>
            <div className="h-1.5 rounded-full bg-black/8 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#015cab] transition-[width] duration-300"
                style={{ width: `${Math.round((status.state === 'installing' ? 1 : progress) * 100)}%` }}
              />
            </div>
          </div>
        )}

        {status.state === 'done' && (
          <p className="font-medium">
            {mode === 'android' && androidOpened ? t.update.androidDone : status.closing ? t.update.closing : t.update.doneRestart}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          {(mode === 'ios' || mode === 'web') && status.state === 'available' && (
            <a href={DOWNLOADS_PAGE} target="_blank" rel="noreferrer" className={btnSecondary}>
              {t.update.openPage}
            </a>
          )}
          {status.state === 'error' && (
            <button type="button" className={btnSecondary} onClick={() => void check()}>
              {t.update.retry}
            </button>
          )}
          {status.state === 'available' && (mode === 'desktop' || mode === 'android') && (
            <button type="button" className={btnPrimary} onClick={() => void update()}>
              {t.update.updateNow}
            </button>
          )}
          {status.state === 'done' && status.restart && (
            <button type="button" className={btnPrimary} onClick={() => void desktopRestart()}>
              {t.update.restartNow}
            </button>
          )}
          {!busy && (
            <button type="button" className={btnSecondary} onClick={onClose}>
              {t.common.close}
            </button>
          )}
        </div>
      </div>
    </ModalFrame>
  );
}

// ────────────────────────── Templates ──────────────────────────

const TEMPLATE_ICONS: Record<TemplateId, React.ComponentType<{ className?: string }>> = {
  'hero-journey': Compass,
  'heroine-journey': Sparkles,
  'three-acts': Layers,
  'save-the-cat': Clapperboard,
  'story-circle': RefreshCw,
  'five-acts': Crown,
  blank: FilePlus2,
};

export function TemplatesModal({
  onSelect,
  onClose,
}: {
  onSelect: (template: ScriptTemplate, sourceEl?: HTMLElement | null) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const [selectedId, setSelectedId] = useState<TemplateId>('hero-journey');
  const selectedTemplate = useMemo(
    () => SCRIPT_TEMPLATES.find((tpl) => tpl.id === selectedId) ?? SCRIPT_TEMPLATES[0],
    [selectedId]
  );

  return (
    <ModalFrame
      title={t.modals.templates.title}
      subtitle={t.modals.templates.subtitle}
      onClose={onClose}
      maxWidth="max-w-4xl"
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[52vh] overflow-y-auto pr-1">
          {SCRIPT_TEMPLATES.map((tpl) => {
            const Icon = TEMPLATE_ICONS[tpl.id];
            const copy = t.modals.templates.items[tpl.id];
            const isSelected = tpl.id === selectedId;
            return (
              <button
                key={tpl.id}
                type="button"
                onClick={() => setSelectedId(tpl.id)}
                onDoubleClick={(e) => {
                  onSelect(tpl, e.currentTarget);
                  onClose();
                }}
                className={`gs-press group text-left rounded-xl border p-3.5 transition-all cursor-pointer flex flex-col gap-2 bg-gradient-to-br ${
                  tpl.accentClass
                } ${
                  isSelected
                    ? 'ring-2 ring-neutral-800/80 dark:ring-neutral-200/80 shadow-md -translate-y-[1px]'
                    : 'hover:shadow-sm opacity-90 hover:opacity-100'
                }`}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-black/8 dark:bg-white/12 text-[var(--gs-text)] flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[var(--gs-text)] truncate">
                        {copy.name}
                      </div>
                      <div className="text-[11px] text-[var(--gs-muted)] truncate">
                        {copy.author}
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 px-2 py-0.5 rounded-md text-[10px] font-medium bg-black/8 dark:bg-white/12 text-[var(--gs-text)]/80 whitespace-nowrap tabular-nums">
                    {tpl.actsCount > 0
                      ? t.modals.templates.actsStages(tpl.actsCount, tpl.beatsCount)
                      : t.modals.templates.blankBadge}
                  </span>
                </div>

                <p className="text-xs text-[var(--gs-text)]/80 leading-relaxed">
                  {copy.description}
                </p>

                {tpl.storyExample && (
                  <div className="mt-auto pt-1 flex items-center gap-1.5 text-[11px] font-medium text-[var(--gs-text)]/75">
                    <BookOpen className="w-3.5 h-3.5 shrink-0 opacity-70" />
                    <span>
                      {t.modals.templates.exampleLabel}{' '}
                      <strong className="font-semibold text-[var(--gs-text)]">
                        {tpl.storyExample}
                      </strong>
                    </span>
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected template stages preview */}
        {selectedTemplate.beatsPreview.length > 0 && (
          <div className="rounded-xl border border-[var(--gs-border)] bg-black/[0.03] dark:bg-white/[0.04] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-[var(--gs-muted)] mb-1.5">
              {t.modals.templates.previewStages} · {t.modals.templates.items[selectedTemplate.id].name}
              {selectedTemplate.storyExample ? ` (${selectedTemplate.storyExample})` : ''}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {selectedTemplate.beatsPreview.map((beat, i) => (
                <span
                  key={beat}
                  className="px-2 py-0.5 rounded-md text-[11px] bg-black/[0.06] dark:bg-white/[0.08] text-[var(--gs-text)]/85 tabular-nums"
                >
                  {selectedTemplate.id === 'story-circle' || selectedTemplate.id === 'five-acts'
                    ? beat
                    : `${i + 1}. ${beat}`}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--gs-border)]">
          <button type="button" onClick={onClose} className={btnSecondary}>
            {t.common.cancel}
          </button>
          <button
            type="button"
            onClick={(e) => {
              onSelect(selectedTemplate, e.currentTarget);
              onClose();
            }}
            className={btnPrimary}
          >
            {t.modals.templates.useBtn}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
