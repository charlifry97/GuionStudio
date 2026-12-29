// El cuadro de un personaje: qué quiere, qué necesita, sus notas y su función.
// Se abre junto a su nombre; en el móvil sube desde abajo.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { ROLES, modelList, rolesOf } from '../lib/actants';
import {
  applyRename,
  charactersOf,
  cleanName,
  editCharacter,
  joinCharacters,
  nameHits,
  nameTaken,
  removeCharacter,
  restorePeople,
  separateAlias,
  type CharacterInfo,
} from '../lib/characters';
import { isPhone } from '../lib/device';
import type { ProjectDocument, ToastMessage } from '../types/guion';
import { ModalFrame, btnPrimary, btnSecondary } from './Modals';

export interface Anchor {
  left: number;
  top: number;
  bottom: number;
}
export type Notify = (message: string, opts?: Omit<ToastMessage, 'id' | 'message'>) => void;

export const peopleField =
  'w-full px-3 py-2 rounded-lg bg-black/5 dark:bg-white/8 border border-[var(--gs-border)] text-sm text-[var(--gs-text)] placeholder:text-[var(--gs-muted)] focus:outline-none focus:ring-2 focus:ring-neutral-500/40';
const linkBtn = 'gs-press text-xs font-medium underline underline-offset-3 decoration-[var(--gs-muted)] py-1.5 cursor-pointer';

export function CharacterBox({
  doc,
  id,
  scene,
  anchor,
  onUpdate,
  onUndoScript,
  onShowScenes,
  onOpenModel,
  notify,
  onClose,
}: {
  doc: ProjectDocument;
  id: string;
  /** La escena desde la que se abrió */
  scene?: string;
  anchor: Anchor | null;
  onUpdate: (change: (doc: ProjectDocument) => ProjectDocument) => void;
  onUndoScript: () => void;
  onShowScenes: () => void;
  onOpenModel: () => void;
  notify: Notify;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const p = t.people;
  const box = useRef<HTMLDivElement>(null);
  const [dialog, setDialog] = useState<'rename' | 'join' | null>(null);
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null);
  const phone = isPhone();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const people = useMemo(() => charactersOf(doc), [doc.content, doc.cards, doc.extra]);
  const me = people.find((c) => c.id === id);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!me) close.current();
  }, [me]);

  // Junto al nombre, sin salirse de la ventana
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || phone) return;
    const [w, h] = [el.offsetWidth, el.offsetHeight];
    const at = anchor ?? { left: (window.innerWidth - w) / 2, top: 0, bottom: (window.innerHeight - h) / 2 };
    const below = at.bottom + 6;
    const top = below + h <= window.innerHeight - 8 ? below : at.top - h - 6 >= 8 ? at.top - h - 6 : Math.max(8, window.innerHeight - h - 8);
    setSpot({ left: Math.max(8, Math.min(at.left, window.innerWidth - w - 8)), top });
  }, [anchor, phone, dialog]);

  useEffect(() => {
    if (dialog) return;
    const away = (e: PointerEvent) => {
      const el = e.target as HTMLElement;
      if (!box.current?.contains(el) && !el.closest?.('[data-gs-toast]')) close.current();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      close.current();
    };
    window.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', key, true);
    };
  }, [dialog]);

  if (!me) return null;

  const undoable = (message: string, change: (d: ProjectDocument) => ProjectDocument) => {
    const before = doc;
    onUpdate(change);
    notify(message, { actionLabel: t.common.undo, onAction: () => onUpdate((d) => restorePeople(d, before)) });
  };
  const models = modelList(doc);
  const rolesIn = (where?: string) =>
    models
      .flatMap((m) => {
        const roles = rolesOf(doc, m.id, where);
        const mine = ROLES.filter((r) => roles[r].includes(`c:${id}`)).map((r) => p.roles[r]);
        return mine.length ? [mine.join(', ') + (models.length > 1 ? ` (${m.name})` : '')] : [];
      })
      .join(' · ');

  if (dialog === 'rename')
    return (
      <RenameDialog
        doc={doc}
        me={me}
        onClose={() => setDialog(null)}
        onRename={(name, hits) => {
          const before = doc;
          const script = applyRename(doc, id, name, hits).content !== doc.content;
          onUpdate((d) => (d.content === before.content ? applyRename(d, id, name, hits) : d));
          setDialog(null);
          notify(p.renamed(cleanName(name)), {
            actionLabel: t.common.undo,
            onAction: script ? onUndoScript : () => onUpdate((d) => restorePeople(d, before)),
          });
        }}
      />
    );
  if (dialog === 'join')
    return (
      <JoinDialog
        me={me}
        others={people.filter((c) => c.id !== id)}
        onClose={() => setDialog(null)}
        onJoin={(other) => {
          undoable(p.joined(me.name, other.name), (d) => joinCharacters(d, other.id, id));
          setDialog(null);
        }}
      />
    );

  const area = (key: 'wants' | 'needs' | 'notes', hint: string, rows: number) => (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-semibold">{p[key]}</span>
      <textarea
        rows={rows}
        className={`${peopleField} [field-sizing:content] max-h-40`}
        value={typeof me.data[key] === 'string' ? me.data[key] : ''}
        placeholder={hint}
        onChange={(e) => onUpdate((d) => editCharacter(d, id, { [key]: e.target.value }))}
      />
    </label>
  );

  return createPortal(
    <>
      {phone && <div aria-hidden="true" className="fixed inset-0 z-[69] bg-black/40" />}
      <div
        ref={box}
        role="dialog"
        aria-label={me.name}
        style={phone ? undefined : { left: spot?.left ?? 0, top: spot?.top ?? 0, visibility: spot ? 'visible' : 'hidden' }}
        className={`gs-glass-popover fixed z-[70] flex flex-col text-[var(--gs-text)] ${
          phone ? 'gs-sheet-up inset-x-0 bottom-0 max-h-[86dvh] rounded-t-2xl pb-[env(safe-area-inset-bottom)]' : 'gs-pop w-[23rem] max-h-[calc(100vh-16px)] rounded-xl'
        }`}
      >
        <header className="shrink-0 pl-4 pr-2 pt-2.5 pb-2 flex items-start gap-2 border-b border-[var(--gs-border)]">
          <div className="flex-1 min-w-0 pt-1">
            <h2 className="text-base font-bold leading-snug break-words">{me.name}</h2>
            <p className="text-xs text-[var(--gs-muted)] tabular-nums">
              {me.lines || me.present.length ? p.appears(me.speaks.length, me.lines, me.present.length) : p.notYet}
            </p>
          </div>
          <button type="button" aria-label={t.common.close} onClick={onClose} className="gs-press w-9 h-9 rounded-lg inline-flex items-center justify-center hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </header>
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 flex flex-col gap-3">
          {area('wants', p.wantsHint, 1)}
          {area('needs', p.needsHint, 1)}
          {area('notes', p.notesHint, 2)}
          {models.length > 0 && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="text-xs text-[var(--gs-muted)] pt-0.5">{p.inFilm}</dt>
              <dd className="font-semibold">{rolesIn() || <span className="font-normal text-[var(--gs-muted)]">{p.noRole}</span>}</dd>
              {scene && (
                <>
                  <dt className="text-xs text-[var(--gs-muted)] pt-0.5">{p.inScene}</dt>
                  <dd className="font-semibold">{rolesIn(scene) || <span className="font-normal text-[var(--gs-muted)]">{p.noRole}</span>}</dd>
                </>
              )}
            </dl>
          )}
          {me.aliases.length > 0 && (
            <ul className="flex flex-col gap-1 text-sm">
              {me.aliases.map((a) => (
                <li key={a} className="flex items-center gap-2">
                  <span className="flex-1 min-w-0 break-words">
                    <span className="text-xs text-[var(--gs-muted)]">{p.also}: </span>
                    {a}
                  </span>
                  <button type="button" className={linkBtn} onClick={() => onUpdate((d) => separateAlias(d, id, a))}>
                    {p.separate}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnSecondary} disabled={!me.speaks.length && !me.present.length} onClick={onShowScenes}>
              {p.seeScenes}
            </button>
            <button type="button" className={btnSecondary} onClick={onOpenModel}>
              {p.model}
            </button>
          </div>
          <div className="flex flex-wrap gap-x-4">
            <button type="button" className={linkBtn} onClick={() => setDialog('rename')}>
              {p.rename}
            </button>
            {people.length > 1 && (
              <button type="button" className={linkBtn} onClick={() => setDialog('join')}>
                {p.join}
              </button>
            )}
            {!me.lines && (
              <button type="button" className={`${linkBtn} text-red-700 dark:text-red-300`} onClick={() => undoable(p.removed(me.name), (d) => removeCharacter(d, id))}>
                {p.remove}
              </button>
            )}
          </div>
        </div>
      </div>
    </>,
    document.body
  );
}

function RenameDialog({
  doc,
  me,
  onRename,
  onClose,
}: {
  doc: ProjectDocument;
  me: CharacterInfo;
  onRename: (name: string, hits: { start: number; end: number }[]) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const p = t.people;
  const [name, setName] = useState(me.name);
  const hits = useMemo(() => nameHits(doc, me.id), [doc, me.id]);
  // En minúsculas suele ser otra palabra («rosa»): empieza sin marcar
  const [off, setOff] = useState(() => new Set(hits.filter((h) => /^\p{Ll}/u.test(doc.content.slice(h.start, h.end))).map((h) => h.start)));
  const taken = nameTaken(doc, me.id, name);
  const same = cleanName(name) === me.name;
  return (
    <ModalFrame title={p.rename} subtitle={me.name} onClose={onClose}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (cleanName(name) && !same && !taken) onRename(name, hits.filter((h) => !off.has(h.start)));
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold">{p.newName}</span>
          <input autoFocus value={name} maxLength={60} onFocus={(e) => e.target.select()} onChange={(e) => setName(e.target.value)} className={`${peopleField} h-10 uppercase`} />
        </label>
        {taken && !same && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">
            {p.taken(taken.name)}
          </p>
        )}
        <div className="text-sm">
          {me.lines > 0 && <p>{p.renameLines(me.lines)}</p>}
          <p className="mt-1">{hits.length ? p.renameHits : p.renameNone}</p>
          {hits.length > 0 && (
            <>
              <div className="flex gap-4">
                <button type="button" className={linkBtn} onClick={() => setOff(new Set())}>{p.all}</button>
                <button type="button" className={linkBtn} onClick={() => setOff(new Set(hits.map((h) => h.start)))}>{p.none}</button>
              </div>
              <ul className="max-h-64 overflow-y-auto rounded-lg border border-[var(--gs-border)] divide-y divide-[var(--gs-border)]">
                {hits.map((h) => (
                  <li key={h.start}>
                    <label className="flex items-start gap-2.5 px-3 py-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        className="mt-0.5 w-4 h-4 shrink-0"
                        checked={!off.has(h.start)}
                        onChange={(e) => {
                          const next = new Set(off);
                          if (e.target.checked) next.delete(h.start);
                          else next.add(h.start);
                          setOff(next);
                        }}
                      />
                      <span className="min-w-0 break-words text-xs leading-relaxed">
                        {h.before}
                        <strong>{doc.content.slice(h.start, h.end)}</strong>
                        {h.after}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnSecondary} onClick={onClose}>{t.common.cancel}</button>
          <button type="submit" className={btnPrimary} disabled={!cleanName(name) || same || Boolean(taken)}>{p.rename}</button>
        </div>
      </form>
    </ModalFrame>
  );
}

function JoinDialog({ me, others, onJoin, onClose }: { me: CharacterInfo; others: CharacterInfo[]; onJoin: (other: CharacterInfo) => void; onClose: () => void }) {
  const { t } = useI18n();
  const p = t.people;
  const [pick, setPick] = useState('');
  const other = others.find((c) => c.id === pick);
  return (
    <ModalFrame title={p.join} subtitle={me.name} onClose={onClose} maxWidth="max-w-md">
      <div className="flex flex-col gap-4">
        <p className="text-sm leading-relaxed">{p.joinNote(me.name)}</p>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold">{p.joinPick}</span>
          <select autoFocus className={`${peopleField} h-10`} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="" />
            {others.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnSecondary} onClick={onClose}>{t.common.cancel}</button>
          <button type="button" className={btnPrimary} disabled={!other} onClick={() => other && onJoin(other)}>{p.join}</button>
        </div>
      </div>
    </ModalFrame>
  );
}
