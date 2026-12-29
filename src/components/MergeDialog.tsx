// «Elegir versión»: lo que cambió en dos sitios a la vez, una decisión cada vez, con las dos
// versiones a la vista y de quién viene cada una.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { canKeepBoth, type Choice } from '../lib/decisions';
import { diffWords } from '../lib/textDiff';
import type { Decision, DecisionVersion } from '../types/guion';
import { when } from './BackupsDialog';
import { ModalFrame, btnPrimary, btnSecondary } from './Modals';

export function useMergeNames() {
  const { t } = useI18n();
  return (from: string) =>
    from === 'Carpeta madre' ? t.merge.folder : from === 'Este equipo' || !from ? t.merge.thisDevice : from === 'Otro programa' ? t.merge.otherProgram : from;
}

/** Marca con <mark> las palabras que solo están en esta versión */
function Text({ parts, empty }: { parts: { text: string; changed: boolean }[]; empty: string }) {
  if (!parts.some((p) => p.text.trim())) return <p className="italic text-[var(--gs-muted)]">{empty}</p>;
  return (
    <p className="whitespace-pre-wrap break-words">
      {parts.map((p, i) =>
        p.changed ? (
          <mark key={i} className="rounded-sm bg-amber-200 text-black dark:bg-amber-300">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        )
      )}
    </p>
  );
}

export function MergeDialog({
  pending,
  canUndo,
  onDecide,
  onDecideAll,
  onUndo,
  onClose,
}: {
  pending: Decision[];
  canUndo: boolean;
  onDecide: (id: string, choice: Choice) => void;
  onDecideAll: (from: string) => void;
  onUndo: () => void;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const name = useMergeNames();
  const [at, setAt] = useState(0);
  const [asking, setAsking] = useState<string | null>(null);
  const top = useRef<HTMLParagraphElement>(null);
  const i = Math.min(at, Math.max(0, pending.length - 1));
  const d = pending[i];
  useEffect(() => {
    setAsking(null);
    top.current?.scrollIntoView({ block: 'nearest' });
  }, [d?.id]);
  const [a, b] = useMemo(() => (d ? diffWords(d.a.text, d.b.text) : [[], []]), [d]);
  const people = [...new Set(pending.flatMap((p) => [p.a.from, p.b.from]))];

  const heading = (x: Decision) => {
    if (x.kind === 'order') return t.merge.order;
    if (x.kind === 'story') return x.label;
    if (x.kind === 'file') return t.merge.fileChanged(x.label);
    if (x.kind === 'scene') return x.label || t.merge.other;
    const path = JSON.parse(x.key) as string[];
    if (path[0] === 'title') return t.merge.projectTitle;
    if (path[0] === 'categories') return `${t.merge.category} · ${path[1]}`;
    const last = path[path.length - 1].replace('tipo de metraje', 'metraje');
    return [x.label, t.merge.fields[last] ?? t.merge.other].filter(Boolean).join(' · ');
  };

  const card = (v: DecisionVersion, parts: typeof a, choice: 'a' | 'b') => {
    const count = v.text.trim() ? v.text.trim().split(/\s+/).length : 0;
    return (
      <section className="min-w-0 flex flex-col rounded-xl border border-[var(--gs-border)] overflow-hidden" aria-label={name(v.from)}>
        <header className="px-3.5 py-2.5 border-b border-[var(--gs-border)] bg-black/3 dark:bg-white/4">
          <p className="text-sm font-semibold break-words">{name(v.from)}</p>
          <p className="text-xs text-[var(--gs-muted)]">
            {[v.at ? when(v.at, lang) : '', v.gone ? '' : t.merge.words(count)].filter(Boolean).join(' · ')}
          </p>
        </header>
        <div className="p-3.5 text-sm leading-relaxed overflow-y-auto max-h-[22vh] sm:max-h-[38vh] flex-1 select-text">
          {d.kind === 'order' ? (
            <ol className="list-decimal pl-6">
              {v.order!.map((o, n) => (
                <li key={o.key} className={d[choice === 'a' ? 'b' : 'a'].order![n]?.key === o.key ? '' : 'font-semibold'}>
                  {o.label}
                </li>
              ))}
            </ol>
          ) : (
            <Text parts={parts} empty={v.gone ? t.merge.gone : t.merge.empty} />
          )}
        </div>
        <div className="p-3 pt-0">
          <button type="button" className={`${btnPrimary} w-full`} onClick={() => onDecide(d.id, choice)}>
            {v.gone ? t.merge.accept : t.merge.keep}
          </button>
        </div>
      </section>
    );
  };

  return (
    <ModalFrame title={t.merge.title} subtitle={d ? t.merge.progress(i + 1, pending.length) : undefined} onClose={onClose} maxWidth="max-w-4xl">
      {!d ? (
        <div className="py-8 flex flex-col items-center gap-4">
          <p className="text-sm">{t.merge.done}</p>
          <div className="flex gap-2">
            {canUndo && (
              <button type="button" className={btnSecondary} onClick={onUndo}>
                {t.merge.undo}
              </button>
            )}
            <button type="button" autoFocus className={btnPrimary} onClick={onClose}>
              {t.common.close}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <p ref={top} className="flex-1 min-w-0 text-sm font-semibold break-words">
              {heading(d)}
            </p>
            {pending.length > 1 && (
              <>
                <button type="button" aria-label={t.merge.progress(Math.max(1, i), pending.length)} disabled={!i} className={`${btnSecondary} !px-2`} onClick={() => setAt(i - 1)}>
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label={t.merge.progress(Math.min(pending.length, i + 2), pending.length)}
                  disabled={i === pending.length - 1}
                  className={`${btnSecondary} !px-2`}
                  onClick={() => setAt(i + 1)}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {card(d.a, a, 'a')}
            {card(d.b, b, 'b')}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canKeepBoth(d) && (
              <button type="button" className={btnSecondary} onClick={() => onDecide(d.id, 'both')}>
                {t.merge.both}
              </button>
            )}
            <button type="button" className={btnSecondary} onClick={() => (i < pending.length - 1 ? setAt(i + 1) : onClose())}>
              {t.merge.later}
            </button>
            {canUndo && (
              <button type="button" className={btnSecondary} onClick={onUndo}>
                {t.merge.undo}
              </button>
            )}
            {canKeepBoth(d) && (d.kind === 'scene' || d.kind === 'file') && (
              <span className="text-xs text-[var(--gs-muted)]">{d.kind === 'scene' ? t.merge.bothScene : t.merge.bothFile}</span>
            )}
          </div>
          {pending.length > 1 && (
            <div className="pt-3 border-t border-[var(--gs-border)] flex flex-wrap items-center gap-2 text-xs">
              {asking === null ? (
                <>
                  <span className="text-[var(--gs-muted)]">{t.merge.forRest}</span>
                  {people.map((p) => (
                    <button key={p} type="button" className={btnSecondary} onClick={() => setAsking(p)}>
                      {t.merge.always(name(p))}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  <span role="alert">
                    {t.merge.confirmAlways(
                      name(asking),
                      pending.filter((p) => p.a.from === asking || p.b.from === asking).length,
                      pending.filter((p) => p.b.from === asking).length
                    )}
                  </span>
                  <button type="button" className={btnPrimary} onClick={() => onDecideAll(asking)}>
                    {t.merge.always(name(asking))}
                  </button>
                  <button type="button" className={btnSecondary} onClick={() => setAsking(null)}>
                    {t.common.cancel}
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </ModalFrame>
  );
}

/** Aviso fijo mientras quede algo por decidir en el proyecto que se ve */
export function PendingBanner({ count, onDecide, onHide }: { count: number; onDecide: () => void; onHide: () => void }) {
  const { t } = useI18n();
  return (
    <div role="status" className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2 text-xs border-b border-[var(--gs-border)] bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100">
      <span className="flex-1 min-w-[12rem]">{t.merge.banner(count)}</span>
      <button type="button" className="gs-press h-7 px-3 rounded-md font-semibold bg-amber-950 text-amber-50 dark:bg-amber-100 dark:text-amber-950 cursor-pointer" onClick={onDecide}>
        {t.merge.decide}
      </button>
      <button type="button" className="gs-press h-7 px-2 rounded-md underline underline-offset-2 cursor-pointer" onClick={onHide}>
        {t.merge.hide}
      </button>
    </div>
  );
}
