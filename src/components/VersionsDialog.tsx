// «Limpiar versiones»: la persona marca cuáles se quedan; el resto va a la papelera.
import { useState } from 'react';
import { useI18n } from '../contexts/I18nContext';
import type { VersionGroup } from '../lib/versionGroups';
import { when } from './BackupsDialog';
import { ModalFrame, btnSecondary } from './Modals';

export function VersionsDialog({
  groups,
  forever,
  onRemove,
  onClose,
}: {
  groups: VersionGroup[];
  /** En el móvil no hay papelera */
  forever: boolean;
  onRemove: (paths: string[]) => void;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const toggle = (path: string) =>
    setRemoved((prev) => {
      const next = new Set(prev);
      if (!next.delete(path)) next.add(path);
      return next;
    });
  return (
    <ModalFrame title={t.versions.title} subtitle={t.versions.subtitle} onClose={onClose}>
      <div className="flex flex-col gap-4">
        {groups.map((g) => (
          <fieldset key={g.files[0].path} className="flex flex-col gap-1">
            <legend className="text-sm font-semibold break-all pb-1">{[g.folder, g.name].filter(Boolean).join(' / ')}</legend>
            {g.files.map((f, i) => {
              const kept = !removed.has(f.path);
              // De cada documento se queda al menos una
              const last = kept && g.files.filter((x) => !removed.has(x.path)).length === 1;
              return (
                <label key={f.path} className={`flex items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm ${last ? '' : 'cursor-pointer hover:bg-black/5 dark:hover:bg-white/8'}`}>
                  <input type="checkbox" className="mt-1" checked={kept} disabled={last} onChange={() => toggle(f.path)} />
                  <span className="min-w-0 flex-1">
                    <span className={`break-all ${kept ? '' : 'line-through text-[var(--gs-muted)]'}`}>{f.path.split('/').pop()}</span>
                    <span className="block text-xs text-[var(--gs-muted)]">
                      {f.mtime ? `${when(f.mtime, lang)} · ` : ''}
                      {i ? t.versions.similar(Math.floor(f.similarity * 100)) : t.versions.newest}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        ))}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-[var(--gs-border)]">
          <button type="button" className={btnSecondary} onClick={onClose}>
            {t.common.cancel}
          </button>
          <button
            type="button"
            disabled={!removed.size}
            className="gs-press h-9 px-4 rounded-lg bg-red-600 text-white text-xs font-semibold cursor-pointer hover:bg-red-700 disabled:opacity-40 disabled:pointer-events-none"
            onClick={() => onRemove([...removed])}
          >
            {forever ? t.versions.removeForever(removed.size) : t.versions.remove(removed.size)}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
