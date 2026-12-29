// El modelo actancial dibujado: seis papeles con sus flechas. Vale para la película y para una escena.
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { ROLES, addToRole, changesOf, removeFromRole, resetRole, rolesOf } from '../lib/actants';
import { cleanName, type CharacterInfo } from '../lib/characters';
import type { ProjectDocument, Role } from '../types/guion';
import type { Anchor } from './CharacterBox';

/** Lugar de cada papel en el esquema: columna y fila */
const SPOT: Record<Role, string> = {
  sender: 'col-start-1 row-start-2',
  object: 'col-start-3 row-start-2',
  receiver: 'col-start-5 row-start-2',
  helper: 'col-start-1 row-start-4',
  subject: 'col-start-3 row-start-4',
  opponent: 'col-start-5 row-start-4',
};
/** La lista para añadir se abre hacia dentro del esquema */
const PICKER: Record<Role, string> = {
  sender: 'left-0',
  helper: 'left-0',
  object: 'left-1/2 -translate-x-1/2',
  subject: 'left-1/2 -translate-x-1/2',
  receiver: 'right-0',
  opponent: 'right-0',
};

/** Flecha gruesa que se estira hasta llenar su hueco */
function Arrow({ to, className = '' }: { to: 'left' | 'right' | 'up'; className?: string }) {
  if (to === 'up')
    return (
      <span aria-hidden="true" className={`flex flex-col items-center ${className}`}>
        <svg viewBox="0 0 12 14" className="w-3 h-3.5 shrink-0" fill="currentColor"><path d="M6 0l6 14H0z" /></svg>
        <span className="w-0.5 flex-1 bg-current" />
      </span>
    );
  return (
    <span aria-hidden="true" className={`flex items-center h-5 ${to === 'left' ? 'flex-row-reverse' : ''} ${className}`}>
      <span className="h-0.5 flex-1 bg-current" />
      <svg viewBox="0 0 14 12" className={`w-2.5 @lg:w-3.5 h-3 shrink-0 ${to === 'left' ? 'rotate-180' : ''}`} fill="currentColor"><path d="M14 6L0 12V0z" /></svg>
    </span>
  );
}

export const rectOf = (el: Element): Anchor => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, bottom: r.bottom };
};

/** Cómo se lee quien ocupa un papel; null si su ficha ya no existe */
export const refName = (ref: string, people: CharacterInfo[]): string | null =>
  ref.startsWith('c:') ? (people.find((c) => c.id === ref.slice(2))?.name ?? null) : ref.slice(2);

export function RolesEditor({
  doc,
  people,
  model,
  scene,
  onUpdate,
  onOpenPerson,
}: {
  doc: ProjectDocument;
  people: CharacterInfo[];
  model: string;
  scene?: string;
  onUpdate: (change: (doc: ProjectDocument) => ProjectDocument) => void;
  onOpenPerson: (id: string, anchor: Anchor) => void;
}) {
  const { t } = useI18n();
  const p = t.people;
  const [adding, setAdding] = useState<Role | null>(null);
  const [text, setText] = useState('');
  const roles = rolesOf(doc, model, scene);
  const changed = scene ? changesOf(doc, model, scene) : [];
  const stop = () => {
    setAdding(null);
    setText('');
  };

  const add = (role: Role, who: { character: string } | { text: string }) => {
    onUpdate((d) => addToRole(d, model, role, who, scene));
    stop();
  };

  const card = (role: Role) => {
    const list = roles[role].filter((ref) => refName(ref, people) !== null);
    const here = changed.includes(role);
    const typed = cleanName(text);
    const options = people.filter((c) => !roles[role].includes(`c:${c.id}`) && (!typed || [c.name, ...c.aliases].some((n) => n.includes(typed))));
    const exact = people.find((c) => c.name === typed || c.aliases.includes(typed));
    return (
      <section
        key={role}
        aria-label={p.roles[role]}
        className={`${SPOT[role]} relative min-w-0 rounded-lg px-1 pb-1.5 flex flex-col items-center text-center ${here ? 'bg-[rgb(245,212,9)]/25 outline-2 outline-[rgb(245,212,9)]' : ''}`}
      >
        <h3 title={p.help[role]} className="text-[10.5px] @md:text-xs @2xl:text-base leading-5 font-bold uppercase tracking-tight @md:tracking-normal">
          {p.roles[role]}
        </h3>
        <p className="hidden @2xl:block text-xs leading-snug text-[var(--gs-muted)]">{p.help[role]}</p>
        {list.length > 0 && (
          <ul className="mt-1.5 w-full flex flex-col items-center gap-1">
            {list.map((ref) => {
              const name = refName(ref, people)!;
              return (
                <li key={ref} className="max-w-full inline-flex items-center rounded-lg bg-white dark:bg-white/12 shadow-sm text-xs @2xl:text-sm">
                  {ref.startsWith('c:') ? (
                    <button type="button" className="min-w-0 pl-2 @2xl:pl-3 py-1.5 font-semibold break-words cursor-pointer hover:underline" onClick={(e) => onOpenPerson(ref.slice(2), rectOf(e.currentTarget))}>
                      {name}
                    </button>
                  ) : (
                    <span className="min-w-0 pl-2 @2xl:pl-3 py-1.5 break-words">{name}</span>
                  )}
                  <button
                    type="button"
                    aria-label={p.takeOff(name)}
                    title={p.takeOff(name)}
                    onClick={() => onUpdate((d) => removeFromRole(d, model, role, ref, scene))}
                    className="gs-press shrink-0 w-6 @2xl:w-8 h-8 inline-flex items-center justify-center rounded-lg text-[var(--gs-muted)] hover:text-[var(--gs-text)] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <button
          type="button"
          aria-label={`${p.addTo}: ${p.roles[role]}`}
          aria-expanded={adding === role}
          onClick={() => { setText(''); setAdding(role); }}
          className="gs-press mt-1 h-8 px-2 rounded-lg inline-flex items-center gap-1 text-xs font-medium text-[var(--gs-muted)] hover:text-[var(--gs-text)] hover:bg-black/6 dark:hover:bg-white/8 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5 shrink-0" /> {p.addTo}
        </button>
        {here && scene && (
          <p className="flex flex-wrap items-center justify-center gap-x-2 text-xs">
            <span className="font-semibold">{p.changed}</span>
            <button type="button" className="gs-press underline underline-offset-3 py-1 cursor-pointer" onClick={() => onUpdate((d) => resetRole(d, model, scene, role))}>
              {p.asFilm}
            </button>
          </p>
        )}
        {adding === role && (
          <form
            className={`gs-glass-popover absolute top-6 z-20 w-60 max-w-[80vw] rounded-xl p-2 flex flex-col gap-1 text-left ${PICKER[role]}`}
            onSubmit={(e) => {
              e.preventDefault();
              if (!typed) return stop();
              add(role, exact ? { character: exact.id } : { text });
            }}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) stop();
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Escape') return;
              e.stopPropagation();
              stop();
            }}
          >
            <p className="px-1 text-xs leading-snug">
              <strong>{p.roles[role]}.</strong> {p.help[role]}
            </p>
            <input
              autoFocus
              value={text}
              maxLength={80}
              placeholder={p.pick}
              aria-label={p.pick}
              onChange={(e) => setText(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg bg-black/5 dark:bg-white/8 border border-[var(--gs-border)] text-sm placeholder:text-[var(--gs-muted)] focus:outline-none focus:ring-2 focus:ring-neutral-500/40"
            />
            {/* Sin quitar el foco al campo: si no, la lista se cerraría antes del clic */}
            <div className="max-h-48 overflow-y-auto overflow-x-hidden flex flex-col" onMouseDown={(e) => e.preventDefault()}>
              {typed && !exact && (
                <button type="submit" className="gs-menu-item text-left rounded-lg px-2.5 py-2 text-xs hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer">
                  {p.addIdea(text.trim())}
                </button>
              )}
              {options.map((c) => (
                <button key={c.id} type="button" onClick={() => add(role, { character: c.id })} className="gs-menu-item text-left rounded-lg px-2.5 py-2 text-xs font-semibold hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer">
                  {c.name}
                </button>
              ))}
            </div>
          </form>
        )}
      </section>
    );
  };

  const axis = 'text-xs @2xl:text-sm text-[var(--gs-muted)]';
  return (
    <div className="@container pb-24">
      <div className="grid grid-cols-[minmax(0,1fr)_1.1rem_minmax(0,1fr)_1.1rem_minmax(0,1fr)] @lg:grid-cols-[minmax(0,1fr)_4rem_minmax(0,1fr)_4rem_minmax(0,1fr)]">
        <p className={`${axis} col-span-5 row-start-1 justify-self-center w-2/3 text-center border-b-2 border-current pb-1 mb-3`}>
          <span>{p.axes[0]}</span>
        </p>
        {ROLES.map(card)}
        <Arrow to="right" className="col-start-2 row-start-2" />
        <Arrow to="right" className="col-start-4 row-start-2" />
        <Arrow to="up" className="col-start-3 row-start-3 h-24 my-2 justify-self-center" />
        <p className={`${axis} col-start-4 col-span-2 row-start-3 self-center`}>{p.axes[1]}</p>
        <Arrow to="right" className="col-start-2 row-start-4" />
        <Arrow to="left" className="col-start-4 row-start-4" />
        <p className={`${axis} col-span-5 row-start-5 justify-self-center w-2/3 text-center border-t-2 border-current pt-1 mt-3`}>{p.axes[2]}</p>
      </div>
    </div>
  );
}
