// El guion línea a línea para revisarlo. La misma vista para quien escribe (decide lo que le
// proponen) y para quien revisa el guion de otra persona (comenta y, si puede, propone cambios).
import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowLeft, Check, ChevronDown, ChevronUp, MessageSquare, PenLine, Plus, Redo2, Trash2, Undo2, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { ROLES, modelList } from '../lib/actants';
import { charactersOf } from '../lib/characters';
import { addComment, answer, commentAt, findSpot, putComments, readComments, removeComment, setDone, type ScriptComment } from '../lib/comments';
import { SCRIPT_COLORS, SCRIPT_COLORS_DARK_PAPER } from '../lib/constants';
import { REVIEW_DICT, type ReviewText } from '../lib/i18nReview';
import { SCRIPT_LOOK, TEXT_WIDTH } from '../lib/look';
import { classify } from '../lib/parser';
import {
  accept, addBelow, changeLine, keepChange, markChange, ownChanges, placeOf, readReviews, reject, revertChange, reviewingOf, type Change, type LiveChange,
} from '../lib/review';
import { redoScript, undoScript } from '../lib/scriptEdits';
import { scenesOf } from '../lib/sceneCards';
import { diffWords } from '../lib/textDiff';
import { A4 } from '../lib/editLayout';
import type { PaperPreset, ProjectDocument, ScriptElementType } from '../types/guion';
import { btnPrimary, btnSecondary } from './Modals';
import { WriterNumber } from './WriterNumber';

type Update = (change: (doc: ProjectDocument) => ProjectDocument) => void;
type Notify = (message: string, options?: { actionLabel?: string; onAction?: () => void; duration?: number }) => void;
type Form = { kind: 'comment' | 'change' | 'below' | 'reply'; at: number | null; id?: string };

const small = 'gs-press h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer hover:bg-black/8 dark:hover:bg-white/10 disabled:opacity-35 disabled:pointer-events-none';
const card = 'my-2 rounded-xl border border-[var(--gs-border)] bg-white dark:bg-[#26282d] text-[var(--gs-text)] font-sans text-sm shadow-sm';
const icon = 'w-3.5 h-3.5 shrink-0';

export function ReviewView({
  doc,
  me,
  zoom = 100,
  paper,
  darkPaper = false,
  jump,
  onJumpConsumed,
  onUpdate,
  notify,
  actions,
  tools,
  onBack,
}: {
  doc: ProjectDocument;
  /** Con qué nombre se firma */
  me: string;
  zoom?: number;
  paper: PaperPreset;
  darkPaper?: boolean;
  jump?: { start: number; token: number } | null;
  onJumpConsumed?: () => void;
  onUpdate: Update;
  notify: Notify;
  /** Botones propios de cada sitio: empaquetar, devolver… */
  actions?: ReactNode;
  /** Enviar, recibir…: la cabecera del espacio «Colaboración» */
  tools?: ReactNode;
  onBack?: () => void;
}) {
  const { lang } = useI18n();
  const r = REVIEW_DICT[lang];
  const reviewing = useMemo(() => reviewingOf(doc), [doc.extra]); // eslint-disable-line react-hooks/exhaustive-deps
  const canEdit = !reviewing || reviewing.mode === 'edit';
  const [selected, setSelected] = useState<number | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const draft = useRef('');
  const [showAll, setShowAll] = useState(false);
  const [now, setNow] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => classify(doc.content).map((l) => ({ ...l, text: doc.content.slice(l.start, l.end) })), [doc.content]);

  // Dónde va cada cosa: detrás de qué línea, y qué líneas se tachan o se señalan
  const found = useMemo(() => {
    const at = new Map<number, ReactItem[]>();
    const struck = new Set<number>();
    const fresh = new Set<number>();
    const noted = new Set<number>();
    const lost: ReactItem[] = [];
    const general: ReactItem[] = [];
    const put = (line: number, item: ReactItem) => void (line < 0 ? general.push(item) : at.set(line, [...(at.get(line) ?? []), item]));
    /** Última línea con texto que empieza antes de `pos` */
    const before = (pos: number) => {
      let last = -1;
      for (const l of lines) {
        if (l.start >= pos) break;
        if (l.text.trim()) last = l.start;
      }
      return last;
    };
    const within = (from: number, to: number) => lines.filter((l) => l.text.trim() && l.start >= from && l.start < to).map((l) => l.start);

    const spot = findSpot(doc);
    if (reviewing) {
      for (const [i, c] of ownChanges(doc).entries()) {
        const item: ReactItem = { type: 'own', id: `own-${i}`, change: c, open: true };
        const mine = c.kind === 'edit' ? within(c.at, c.at + c.after.length) : [];
        mine.forEach((l) => fresh.add(l));
        if (c.kind === 'add') fresh.add(c.at);
        put(mine.length ? mine[mine.length - 1] : c.kind === 'add' || c.kind === 'move' ? c.at : before(c.at), item);
      }
    } else {
      const place = placeOf(doc);
      /** Lo que ya no se puede aplicar se enseña junto a lo más parecido de su escena */
      const nearest = (c: Change, start: number) => {
        for (const quote of [c.before.trim().split('\n')[0], c.prev]) {
          const s = quote ? spot({ scene: c.scene, quote }) : null;
          if (s && s.start !== start) return s.start;
        }
        return before(start + 1);
      };
      for (const [review, { by, changes }] of Object.entries(readReviews(doc)))
        for (const [id, change] of Object.entries(changes)) {
          if (change.state && !showAll) continue;
          const p = place(change);
          const item: ReactItem = { type: 'change', id: `${review}/${id}`, review, key: id, by, change, fits: p.fits, open: !change.state };
          if (p.gone) lost.push(item);
          else if (change.state || !p.fits) put(change.kind === 'edit' ? nearest(change, p.start) : before(p.start + 1), item);
          else if (change.kind === 'move') put(before(p.to ?? 0), item);
          else if (change.kind === 'add') put(before(p.start), item);
          else {
            const old = within(p.start, p.end);
            old.forEach((l) => struck.add(l));
            put(change.kind === 'remove' ? before(p.start + 1) : old.length ? old[old.length - 1] : before(p.start), item);
          }
        }
    }
    for (const [id, c] of Object.entries(readComments(doc)).sort((a, b) => a[1].at - b[1].at)) {
      if (c.done && !showAll) continue;
      const s = spot(c);
      const item: ReactItem = { type: 'comment', id, comment: c, moved: Boolean(s && !s.exact), open: !c.done };
      if (s) noted.add(s.start), put(s.start, item);
      else (c.quote ? lost : general).push(item);
    }
    const order = [...general, ...lost, ...lines.flatMap((l) => at.get(l.start) ?? [])];
    return { at, struck, fresh, noted, lost, general, order };
  }, [doc, lines, reviewing, showAll]);

  const waiting = found.order.filter((i) => i.open);
  const [comments, changes] = [waiting.filter((i) => i.type === 'comment').length, waiting.filter((i) => i.type !== 'comment').length];

  const scrollTo = (selector: string) => box.current?.querySelector(selector)?.scrollIntoView({ block: 'center' });
  const go = (step: number) => {
    if (!waiting.length) return;
    const i = waiting.findIndex((x) => x.id === now);
    const next = waiting[i < 0 ? (step > 0 ? 0 : waiting.length - 1) : (i + step + waiting.length) % waiting.length];
    setNow(next.id);
    scrollTo(`[data-item="${CSS.escape(next.id)}"]`);
  };

  /** Con algo a medio escribir no se cambia de línea: se vuelve a lo que se estaba escribiendo */
  const busy = useCallback(() => {
    if (!draft.current.trim()) return false;
    box.current?.querySelector<HTMLTextAreaElement>('textarea')?.focus();
    return true;
  }, []);
  const select = useCallback(
    (at: number) => {
      if (busy()) return;
      setForm(null);
      setSelected((s) => (s === at ? null : at));
    },
    [busy]
  );
  const open = (f: Form) => {
    if (busy()) return;
    draft.current = '';
    setForm(f);
  };
  const close = () => {
    draft.current = '';
    setForm(null);
  };

  useEffect(() => {
    if (!jump) return;
    const line = [...lines].reverse().find((l) => l.start <= jump.start && l.text.trim());
    if (line && !draft.current.trim()) {
      setSelected(line.start);
      requestAnimationFrame(() => scrollTo(`[data-line="${line.start}"]`));
    }
    onJumpConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump?.token]);

  const save = (text: string) => {
    if (!form) return;
    const { kind, at, id } = form;
    onUpdate((d) =>
      kind === 'reply' ? answer(d, id!, me, text)
      : kind === 'comment' ? addComment(d, commentAt(d, at), me, text)
      : kind === 'change' ? changeLine(d, at!, text)
      : addBelow(d, at!, text)
    );
    close();
    if (kind !== 'comment') setSelected(null);
  };

  const keys = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && ['z', 'y'].includes(e.key.toLowerCase())) {
      e.preventDefault();
      onUpdate(e.key.toLowerCase() === 'y' || e.shiftKey ? redoScript : undoScript);
      return;
    }
    if (!el.dataset.line || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    e.preventDefault();
    const all = [...box.current!.querySelectorAll<HTMLElement>('[data-line]')];
    all[all.indexOf(el) + (e.key === 'ArrowDown' ? 1 : -1)]?.focus();
  };

  const composer = (label: string, initial = '', hint?: string) => (
    <Composer key={`${form!.kind}-${form!.at}-${form!.id}`} r={r} label={label} initial={initial} hint={hint} allowEmpty={form!.kind === 'change'} onDraft={(d) => void (draft.current = d)} onSave={save} onCancel={close} />
  );

  const item = (i: ReactItem) => (
    <div key={i.id} data-item={i.id} className={`${card} ${now === i.id ? 'outline-2 outline-[var(--gs-text)]' : ''} ${i.open ? '' : 'opacity-75'}`}>
      {i.type === 'comment' ? (
        <Thread
          r={r}
          lang={lang}
          id={i.id}
          comment={i.comment}
          moved={i.moved || found.lost.includes(i)}
          canClose={!reviewing}
          canRemove={!reviewing || !reviewing.sent.includes(i.id)}
          onUpdate={onUpdate}
          notify={notify}
          onReply={() => open({ kind: 'reply', at: null, id: i.id })}
        >
          {form?.kind === 'reply' && form.id === i.id && composer(r.writeReply)}
        </Thread>
      ) : i.type === 'own' ? (
        <div className="px-3 py-2">
          <p className="text-xs font-semibold">{r.yourChange}</p>
          {i.change.before.trim() ? <p className="mt-1 text-xs text-[var(--gs-muted)] whitespace-pre-wrap break-words">{r.before} {i.change.before.trim()}</p> : null}
          {!i.change.after.trim() && <p className="mt-1 text-xs">{r.nowRemoved}</p>}
          {(i.change.kind === 'edit' || i.change.kind === 'add') && (
            <button type="button" className={`${small} -ml-2.5 mt-1`} onClick={() => onUpdate((d) => revertChange(d, i.change))}>
              <Undo2 className={icon} /> {r.revert}
            </button>
          )}
        </div>
      ) : (
        <Proposal r={r} item={i} onUpdate={onUpdate} notify={notify} />
      )}
    </div>
  );

  const reviews = reviewing ? [] : Object.entries(readReviews(doc)).map(([id, v]) => ({ id, by: v.by || r.someone, left: Object.entries(v.changes).filter(([, c]) => !c.state) }));
  const acceptAll = (id: string, left: [string, Change][]) => {
    const before = doc;
    let after = doc;
    let done = 0;
    for (const [key] of left) {
      const next = accept(after, id, key);
      if (next) after = next, done++;
    }
    onUpdate((d) => (d === before ? after : d));
    notify(r.acceptedAll(done, left.length - done), { actionLabel: r.undo, onAction: () => onUpdate((d) => (d === after ? before : d)), duration: 12000 });
  };

  const sheet: CSSProperties = { backgroundColor: paper.bg, color: paper.text, borderColor: paper.border, fontSize: `${(16 * zoom) / 100}px`, lineHeight: 1.35 };
  const colors = darkPaper ? SCRIPT_COLORS_DARK_PAPER : SCRIPT_COLORS;
  const first = lines.find((l) => l.text.trim())?.start;
  const nothing = !found.order.length;

  return (
    <div className="flex-1 min-w-0 flex flex-col" onKeyDown={keys}>
      <div className="gs-glass-toolbar shrink-0 border-b border-[var(--gs-border)] px-3 py-1.5 flex flex-wrap items-center gap-1 text-[var(--gs-text)]">
        {onBack && (
          <button type="button" className={small} onClick={() => !busy() && onBack()}>
            <ArrowLeft className={icon} /> {r.leave}
          </button>
        )}
        <span role="status" className="px-2 text-xs font-semibold">{reviewing ? r.mine(comments, changes) : r.counts(comments, changes)}</span>
        <button type="button" className={small} disabled={!waiting.length} onClick={() => go(-1)} aria-label={r.previous} title={r.previous}><ChevronUp className={icon} /></button>
        <button type="button" className={small} disabled={!waiting.length} onClick={() => go(1)} aria-label={r.next} title={r.next}><ChevronDown className={icon} /></button>
        <button type="button" className={small} disabled={!doc.undoStack.length} onClick={() => onUpdate(undoScript)} aria-label={r.undo} title={r.undo}><Undo2 className={icon} /></button>
        <button type="button" className={small} disabled={!doc.redoStack.length} onClick={() => onUpdate(redoScript)} aria-label={r.redo} title={r.redo}><Redo2 className={icon} /></button>
        <button
          type="button"
          className={small}
          onClick={() => {
            open({ kind: 'comment', at: null });
            if (!draft.current.trim()) box.current?.scrollTo({ top: 0 });
          }}
        >
          <MessageSquare className={icon} /> {r.general}
        </button>
        {!reviewing && (
          <label className={small}>
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> {r.showAll}
          </label>
        )}
        <span className="flex-1" />
        {actions}
      </div>

      <div ref={box} className="flex-1 min-h-0 overflow-y-auto px-2 sm:px-6 py-5">
        <div className="mx-auto w-full flex flex-col gap-3 text-[var(--gs-text)]" style={{ maxWidth: `max(46rem, ${(A4.width * zoom) / 100}px)` }}>
          {reviewing && (
            <section className={`${card} my-0 px-4 py-3`}>
              <h2 className="text-base font-semibold">{r.reviewingOf(reviewing.from)}</h2>
              {reviewing.message && <p className="mt-1 whitespace-pre-wrap break-words">«{reviewing.message}»</p>}
              <p className="mt-1 text-xs text-[var(--gs-muted)]">{canEdit ? r.canEdit : r.canComment}</p>
              <Material doc={doc} />
            </section>
          )}
          {tools && (
            <section aria-labelledby="gs-reviews" className="flex flex-col gap-3">
              <div>
                <h2 id="gs-reviews" className="text-lg font-semibold">{r.space}</h2>
                <p className="mt-0.5 text-sm text-[var(--gs-muted)]">{r.spaceHint}</p>
                <div className="mt-1.5"><WriterNumber /></div>
              </div>
              {tools}
            </section>
          )}
          {!reviewing && nothing && !form && <p className="px-1 text-sm">{r.empty}</p>}
          {reviews.filter((v) => v.left.length > 1).map((v) => (
            <button key={v.id} type="button" className={`${btnSecondary} self-start max-w-full`} onClick={() => acceptAll(v.id, v.left)}>
              <Check className={icon} /> <span className="truncate">{r.acceptAll(v.left.length, v.by)}</span>
            </button>
          ))}
          {(found.general.length > 0 || (form?.kind === 'comment' && form.at === null)) && (
            <section>
              <h3 className="text-xs font-semibold">{r.generalTitle}</h3>
              {form?.kind === 'comment' && form.at === null && <div className={card}>{composer(r.writeComment)}</div>}
              {found.general.map(item)}
            </section>
          )}
          {found.lost.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold">{r.noPlace}</h3>
              {found.lost.map(item)}
            </section>
          )}

          <div className="gs-paper-surface font-script rounded-sm px-4 sm:px-12 py-8 mb-24" style={sheet}>
            {lines.map((l) => {
              if (!l.text.trim()) return <div key={l.start} style={{ height: '1em' }} />;
              const on = selected === l.start;
              return (
                <div key={l.start}>
                  <Line
                    at={l.start}
                    text={l.text}
                    cls={l.cls}
                    color={colors[l.cls as keyof typeof colors] ?? paper.text}
                    label={r.pressLine}
                    first={selected === null ? l.start === first : on}
                    on={on}
                    struck={found.struck.has(l.start)}
                    fresh={found.fresh.has(l.start)}
                    noted={found.noted.has(l.start)}
                    onSelect={select}
                  />
                  {on && (
                    <div className={card}>
                      {form && form.kind !== 'reply' && form.at === l.start ? (
                        composer(
                          form.kind === 'comment' ? r.writeComment : form.kind === 'below' ? r.writeBelow : canEdit && reviewing ? r.proposeText : r.changeText,
                          form.kind === 'change' ? l.text : '',
                          form.kind === 'change' ? r.emptyRemoves : undefined
                        )
                      ) : (
                        <div role="group" aria-label={r.tools} className="p-1 flex flex-wrap gap-1">
                          <button type="button" className={small} onClick={() => open({ kind: 'comment', at: l.start })}><MessageSquare className={icon} /> {r.comment}</button>
                          {canEdit && (
                            <>
                              <button type="button" className={small} onClick={() => open({ kind: 'change', at: l.start })}><PenLine className={icon} /> {reviewing ? r.proposeText : r.changeText}</button>
                              <button type="button" className={small} onClick={() => open({ kind: 'below', at: l.start })}><Plus className={icon} /> {r.addBelow}</button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                  {found.at.get(l.start)?.map(item)}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

type ReactItem = { id: string; open: boolean } & (
  | { type: 'comment'; comment: ScriptComment; moved: boolean }
  | { type: 'own'; change: LiveChange }
  | { type: 'change'; review: string; key: string; by: string; change: Change; fits: boolean }
);

const Line = memo(function Line({
  at, text, cls, color, label, first, on, struck, fresh, noted, onSelect,
}: {
  at: number; text: string; cls: ScriptElementType; color: string; label: string; first: boolean; on: boolean; struck: boolean; fresh: boolean; noted: boolean;
  onSelect: (at: number) => void;
}) {
  const look = SCRIPT_LOOK[cls] ?? SCRIPT_LOOK.ACTION;
  const part = (inches: number) => `${(inches / TEXT_WIDTH) * 100}%`;
  return (
    <div
      role="button"
      tabIndex={first ? 0 : -1}
      data-line={at}
      title={label}
      aria-expanded={on}
      onClick={() => {
        // Seleccionar texto para copiarlo no abre nada
        if (!window.getSelection()?.toString()) onSelect(at);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        onSelect(at);
      }}
      className={`rounded-sm px-1 -mx-1 whitespace-pre-wrap break-words cursor-pointer hover:bg-black/6 ${on ? 'outline-2 outline-current' : ''}`}
      style={{
        color,
        marginLeft: look.indent ? part(look.indent) : undefined,
        marginRight: look.right ? part(look.right) : undefined,
        textAlign: look.align,
        fontWeight: look.bold ? 700 : 400,
        textDecoration: struck ? 'line-through' : undefined,
        backgroundColor: struck ? 'rgba(220,38,38,.14)' : fresh ? 'rgba(22,163,74,.18)' : noted ? 'rgba(245,212,9,.32)' : undefined,
      }}
    >
      {text}
    </div>
  );
});

function Composer({
  r, label, initial, hint, allowEmpty, onDraft, onSave, onCancel,
}: {
  r: ReviewText; label: string; initial: string; hint?: string; allowEmpty: boolean; onDraft: (text: string) => void; onSave: (text: string) => void; onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const ready = allowEmpty ? text !== initial : Boolean(text.trim());
  return (
    <form
      className="p-2 flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) onSave(text);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') e.stopPropagation(), onCancel();
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && ready) e.preventDefault(), onSave(text);
      }}
    >
      <textarea
        autoFocus
        value={text}
        aria-label={label}
        placeholder={label}
        rows={Math.min(8, Math.max(2, Math.ceil(text.length / 50), text.split('\n').length))}
        onChange={(e) => {
          setText(e.target.value);
          onDraft(e.target.value === initial ? '' : e.target.value || ' ');
        }}
        className="w-full p-2.5 rounded-lg bg-black/5 dark:bg-white/8 border border-[var(--gs-border)] text-sm leading-relaxed resize-y placeholder:text-[var(--gs-muted)] focus:outline-none focus:ring-2 focus:ring-neutral-500/40"
      />
      <div className="flex flex-wrap items-center gap-2">
        {hint && <span className="flex-1 min-w-40 text-xs text-[var(--gs-muted)]">{hint}</span>}
        <span className="ml-auto flex gap-2">
          <button type="button" className={btnSecondary} onClick={onCancel}>{r.cancel}</button>
          <button type="submit" className={btnPrimary} disabled={!ready}>{r.save}</button>
        </span>
      </div>
    </form>
  );
}

function Said({ by, at, text, lang, someone }: { by: string; at: number; text: string; lang: string; someone: string }) {
  return (
    <div>
      <p className="text-xs">
        <strong>{by || someone}</strong> <span className="text-[var(--gs-muted)]">{new Date(at).toLocaleDateString(lang, { day: 'numeric', month: 'short' })}</span>
      </p>
      <p className="whitespace-pre-wrap break-words leading-snug">{text}</p>
    </div>
  );
}

function Thread({
  r, lang, id, comment, moved, canClose, canRemove, onUpdate, notify, onReply, children,
}: {
  r: ReviewText; lang: string; id: string; comment: ScriptComment; moved: boolean; canClose: boolean; canRemove: boolean; onUpdate: Update; notify: Notify; onReply: () => void; children: ReactNode;
}) {
  const replies = Object.entries(comment.replies ?? {}).sort((a, b) => a[1].at - b[1].at);
  return (
    <div className="px-3 pt-2.5 pb-1.5 flex flex-col gap-2">
      {moved && comment.quote && <p className="text-xs text-[var(--gs-muted)] break-words">{r.about(comment.quote)}</p>}
      <Said {...comment} lang={lang} someone={r.someone} />
      {replies.map(([key, v]) => (
        <div key={key} className="ml-3 pl-3 border-l-2 border-[var(--gs-border)]"><Said {...v} lang={lang} someone={r.someone} /></div>
      ))}
      {children || (
        <div className="-ml-2.5 flex flex-wrap">
          <button type="button" className={small} onClick={onReply}>{r.reply}</button>
          {canClose && (
            <button type="button" className={small} onClick={() => onUpdate((d) => setDone(d, id, !comment.done))}>
              {!comment.done && <Check className={icon} />} {comment.done ? r.reopen : r.resolve}
            </button>
          )}
          {canRemove && (
            <button
              type="button"
              className={small}
              onClick={() => {
                onUpdate((d) => removeComment(d, id));
                notify(r.removed, { actionLabel: r.undo, onAction: () => onUpdate((d) => putComments(d, { ...readComments(d), [id]: comment })), duration: 9000 });
              }}
            >
              <Trash2 className={icon} /> {r.remove}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Proposal({ r, item, onUpdate, notify }: { r: ReviewText; item: Extract<ReactItem, { type: 'change' }>; onUpdate: Update; notify: Notify }) {
  const { change: c, review, key, by, fits } = item;
  const who = by || r.someone;
  const [, after] = useMemo(() => diffWords(c.before, c.after), [c]);
  const text = c.after.trim();
  return (
    <div className="px-3 pt-2.5 pb-2 flex flex-col gap-2">
      <p className="text-xs font-semibold">{r.proposes[c.kind](who)}</p>
      {(c.kind === 'move' || (c.kind === 'remove' && !fits)) && <p className="font-script font-bold break-words">{c.label}</p>}
      {!fits && !c.state && c.before.trim() && c.kind === 'edit' && <p className="text-xs text-[var(--gs-muted)] whitespace-pre-wrap break-words">{r.before} {c.before.trim()}</p>}
      {text && (
        <p className="font-script whitespace-pre-wrap break-words max-h-72 overflow-y-auto">
          {c.before.trim() ? after.map((s, i) => (s.changed ? <mark key={i} className="rounded-sm bg-emerald-200 text-black">{s.text}</mark> : <span key={i}>{s.text}</span>)) : text}
        </p>
      )}
      {!text && c.kind === 'edit' && <p className="text-xs">{r.nowRemoved}</p>}
      {c.state ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold">{r.decided[c.state]}</span>
          {c.state !== 'yes' && (
            <button type="button" className={small} onClick={() => onUpdate((d) => markChange(d, { review, change: key }))}>{r.again}</button>
          )}
        </div>
      ) : (
        <>
          {!fits && <p className="text-xs">{r.stale}</p>}
          <div className="flex flex-wrap gap-2">
            {fits && (
              <button type="button" className={btnPrimary} onClick={() => onUpdate((d) => accept(d, review, key) ?? d)}><Check className={icon} /> {r.accept}</button>
            )}
            <button type="button" className={btnSecondary} onClick={() => onUpdate((d) => reject(d, review, key))}><X className={icon} /> {r.reject}</button>
            {!fits && text && (
              <button
                type="button"
                className={btnSecondary}
                onClick={() => {
                  onUpdate((d) => keepChange(d, review, key));
                  notify(r.kept);
                }}
              >
                {r.keepAside}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Lo que acompaña al guion, si se ha enviado: solo para leer */
function Material({ doc }: { doc: ProjectDocument }) {
  const { t, lang } = useI18n();
  const r = REVIEW_DICT[lang];
  const people = charactersOf(doc);
  const name = (ref: string) => (ref.startsWith('c:') ? (people.find((p) => p.id === ref.slice(2))?.name ?? '') : ref.slice(2));
  const f = t.merge.fields;
  const part = (title: string, rows: [string, string][]) =>
    rows.some(([, text]) => text.trim()) && (
      <details className="border-t border-[var(--gs-border)]">
        <summary className="py-2 text-sm font-semibold cursor-pointer">{title}</summary>
        <dl className="pb-3 flex flex-col gap-3">
          {rows.filter(([, text]) => text.trim()).map(([head, text], i) => (
            <div key={i}>
              <dt className="text-xs font-semibold">{head}</dt>
              <dd className="whitespace-pre-wrap break-words leading-snug">{text}</dd>
            </div>
          ))}
        </dl>
      </details>
    );
  const said = (label: string, text?: string) => (text ? `${label}: ${text}` : '');
  const join = (...rows: string[]) => rows.filter(Boolean).join('\n');
  const has = Boolean(doc.extra.characters || doc.extra.models);
  return (
    <div className="mt-2">
      {part(r.material.story, Object.entries(doc.storySections).map(([k, v]) => [k, v]))}
      {has && part(r.material.people, people.map((p) => [p.name, join(said(f.wants, p.data.wants), said(f.needs, p.data.needs), p.data.notes ?? '')]))}
      {part(r.material.models, modelList(doc).map((m) => [m.name, join(...ROLES.map((role) => said(t.people.roles[role], m.roles[role].map(name).filter(Boolean).join(', '))))]))}
      {part(
        r.material.cards,
        scenesOf(doc.content).map((s, i) => {
          const data = doc.cards.data[doc.cards.placed.find((c) => c.offset === s.offset)?.id ?? ''] ?? {};
          return [`${i + 1}. ${s.text}`, join(data.summary ?? '', data.notes ?? '')];
        })
      )}
    </div>
  );
}
