// El modelo actancial dibujado: seis papeles con sus flechas. Vale para la película y para una escena.
import { useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUp, Plus, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { ROLES, addToRole, changesOf, removeFromRole, resetRole, rolesOf } from '../lib/actants';
import { cleanName, type CharacterInfo } from '../lib/characters';
import type { ProjectDocument, Role } from '../types/guion';
import type { Anchor } from './CharacterBox';

/** Lugar de cada papel en el dibujo (columna y fila de la cuadrícula ancha) */
const SPOT: Record<Role, string> = {
  sender: '@xl:col-start-1 @xl:row-start-1',
  object: '@xl:col-start-3 @xl:row-start-1',
  receiver: '@xl:col-start-5 @xl:row-start-1',
  helper: '@xl:col-start-1 @xl:row-start-3',
  subject: '@xl:col-start-3 @xl:row-start-3',
  opponent: '@xl:col-start-5 @xl:row-start-3',
};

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
        className={`${SPOT[role]} min-w-0 rounded-xl border p-3 flex flex-col gap-2 ${
          here ? 'border-[rgb(245,212,9)] bg-[rgb(245,212,9)]/12' : 'border-[var(--gs-border)] bg-white dark:bg-white/6'
        }`}
      >
        <header>
          <h3 className="text-sm font-bold">{p.roles[role]}</h3>
          <p className="text-xs leading-snug text-[var(--gs-muted)]">{p.help[role]}</p>
        </header>
        {list.length > 0 && (
          <ul className="flex flex-col gap-1">
            {list.map((ref) => {
              const name = refName(ref, people)!;
              return (
                <li key={ref} className="flex items-center rounded-lg bg-black/6 dark:bg-white/10 text-sm">
                  {ref.startsWith('c:') ? (
                    <button type="button" className="flex-1 min-w-0 text-left px-2.5 py-1.5 font-semibold break-words cursor-pointer hover:underline" onClick={(e) => onOpenPerson(ref.slice(2), rectOf(e.currentTarget))}>
                      {name}
                    </button>
                  ) : (
                    <span className="flex-1 min-w-0 px-2.5 py-1.5 break-words">{name}</span>
                  )}
                  <button
                    type="button"
                    aria-label={p.takeOff(name)}
                    title={p.takeOff(name)}
                    onClick={() => onUpdate((d) => removeFromRole(d, model, role, ref, scene))}
                    className="gs-press shrink-0 w-8 h-8 inline-flex items-center justify-center rounded-lg text-[var(--gs-muted)] hover:text-[var(--gs-text)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {adding === role ? (
          <form
            className="flex flex-col gap-1"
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
            <input
              autoFocus
              value={text}
              maxLength={80}
              placeholder={p.pick}
              aria-label={p.pick}
              onChange={(e) => setText(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg bg-transparent border border-[var(--gs-muted)] text-sm placeholder:text-[var(--gs-muted)] focus:outline-none focus:ring-2 focus:ring-neutral-500/40"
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
        ) : (
          <button type="button" aria-label={`${p.addTo}: ${p.roles[role]}`} onClick={() => { setText(''); setAdding(role); }} className="gs-press self-start h-8 px-2 -ml-1 rounded-lg inline-flex items-center gap-1 text-xs font-medium text-[var(--gs-muted)] hover:text-[var(--gs-text)] hover:bg-black/6 dark:hover:bg-white/8 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> {p.addTo}
          </button>
        )}
        {here && scene && (
          <p className="mt-auto flex flex-wrap items-center gap-x-2 text-xs">
            <span className="font-semibold">{p.changed}</span>
            <button type="button" className="gs-press underline underline-offset-3 py-1 cursor-pointer" onClick={() => onUpdate((d) => resetRole(d, model, scene, role))}>
              {p.asFilm}
            </button>
          </p>
        )}
      </section>
    );
  };

  const arrow = 'hidden @xl:block w-5 h-5 text-[var(--gs-muted)] self-center justify-self-center';
  return (
    <div className="@container">
      <div className="grid grid-cols-1 @xs:grid-cols-2 @xl:grid-cols-[1fr_2.25rem_1fr_2.25rem_1fr] gap-2 @xl:gap-0">
        {ROLES.map(card)}
        <ArrowRight aria-hidden="true" className={`${arrow} col-start-2 row-start-1`} />
        <ArrowRight aria-hidden="true" className={`${arrow} col-start-4 row-start-1`} />
        <ArrowUp aria-hidden="true" className={`${arrow} col-start-3 row-start-2 my-2`} />
        <ArrowRight aria-hidden="true" className={`${arrow} col-start-2 row-start-3`} />
        <ArrowLeft aria-hidden="true" className={`${arrow} col-start-4 row-start-3`} />
      </div>
    </div>
  );
}
