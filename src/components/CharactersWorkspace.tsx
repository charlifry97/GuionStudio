// Personajes, dentro de Historia: la lista, los modelos actanciales y el recorrido.
import { useMemo, useState } from 'react';
import { FileDown, Pencil, Plus, Trash2 } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { ROLES, changesOf, createModel, isBlank, journeyOf, modelList, removeModel, renameModel, resetRole, rolesOf, startBlank } from '../lib/actants';
import { boardOf } from '../lib/board';
import { charactersOf, createCharacter, restorePeople } from '../lib/characters';
import { getExportMime, triggerDownload } from '../lib/exporters';
import { safeFileStem } from '../lib/parser';
import { newId } from '../lib/sceneCards';
import { journeyPdf, modelPdf } from '../lib/writers';
import type { ProjectDocument } from '../types/guion';
import { peopleField, type Anchor, type Notify } from './CharacterBox';
import { ModalFrame, btnPrimary, btnSecondary } from './Modals';
import { RolesEditor, rectOf, refName } from './RolesEditor';

export type PeopleTab = 'list' | 'models' | 'journey';
export interface PeopleView {
  tab: PeopleTab;
  model?: string;
  /** Sin escena: toda la película */
  scene?: string;
  /** A quién proponer como sujeto de un modelo nuevo */
  subject?: string;
}

export function CharactersWorkspace({
  doc,
  view,
  onView,
  onUpdate,
  onOpenPerson,
  onOpenScene,
  notify,
}: {
  doc: ProjectDocument;
  view: PeopleView;
  onView: (view: PeopleView) => void;
  onUpdate: (change: (doc: ProjectDocument) => ProjectDocument) => void;
  onOpenPerson: (id: string, anchor: Anchor, scene?: string) => void;
  onOpenScene: (offset: number) => void;
  notify: Notify;
}) {
  const { t } = useI18n();
  const p = t.people;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const people = useMemo(() => charactersOf(doc), [doc.content, doc.cards, doc.extra]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const cards = useMemo(() => boardOf(doc), [doc.content, doc.cards]);
  const models = modelList(doc);
  const model = models.find((m) => m.id === view.model) ?? models[0];
  const scenes = doc.cards.placed.map((c, i) => ({ id: c.id, offset: c.offset, number: i + 1, heading: cards.get(c.id)?.heading ?? '' }));
  const scene = scenes.find((s) => s.id === view.scene);
  const [dialog, setDialog] = useState<'person' | 'model' | 'rename' | null>(null);
  const [text, setText] = useState('');
  const open = (what: typeof dialog, value: string) => {
    setText(value);
    setDialog(what);
  };

  const journey = useMemo(
    () => (view.tab === 'journey' && model ? journeyOf(doc, model.id) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [view.tab, model?.id, doc.content, doc.cards, doc.extra]
  );
  const save = (bytes: Uint8Array, name: string) => {
    const file = `${safeFileStem(doc.projectTitle || 'Proyecto')} - ${safeFileStem(name)}.pdf`;
    triggerDownload(bytes, file, getExportMime('pdf'));
    notify(t.toasts.sectionExported(file));
  };
  const saveModel = () => {
    if (!model) return;
    const roles = rolesOf(doc, model.id, scene?.id);
    const boxes = ROLES.map((r) => ({ label: p.roles[r], help: p.help[r], names: roles[r].flatMap((ref) => refName(ref, people) ?? []) }));
    const where = scene ? `${p.scene} ${scene.number} · ${scene.heading}` : p.film;
    save(modelPdf(doc.projectTitle, `${p.model}: ${model.name}`, where, boxes, p.axes), `${p.model} ${model.name}${scene ? ` ${p.scene} ${scene.number}` : ''}`);
  };
  const saveJourney = () => {
    if (!model) return;
    const rows = journey.map((r) => ({
      name: refName(r.ref, people) ?? '',
      cells: r.cells.map((c) => ({ number: c.number, text: c.present ? c.roles.map((x) => p.short[x]).join('/') || '–' : '', turn: c.turn })),
    }));
    save(journeyPdf(doc.projectTitle, `${p.journey}: ${model.name}`, p.scene, rows, ROLES.map((r) => [p.short[r], p.roles[r]])), `${p.journey} ${model.name}`);
  };

  const tabs: [PeopleTab, string][] = [['list', p.list], ['models', p.models], ['journey', p.journey]];
  const modelBar = model && (
    <div className="flex flex-wrap items-center gap-2">
      <select aria-label={p.model} value={model.id} onChange={(e) => onView({ ...view, model: e.target.value })} className={`${peopleField} !w-auto max-w-[16rem] h-9 !py-0 font-semibold cursor-pointer`}>
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
      {view.tab === 'models' && (
        <>
          <button type="button" className={`${btnSecondary} !px-0 w-9`} aria-label={p.modelRename} title={p.modelRename} onClick={() => open('rename', model.name)}>
            <Pencil className="w-4 h-4" />
          </button>
          <button
            type="button"
            className={`${btnSecondary} !px-0 w-9`}
            aria-label={p.modelDelete}
            title={p.modelDelete}
            onClick={() => {
              const before = doc;
              onUpdate((d) => removeModel(d, model.id));
              notify(p.modelDeleted(model.name), { actionLabel: t.common.undo, onAction: () => onUpdate((d) => restorePeople(d, before)) });
            }}
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button type="button" className={btnSecondary} onClick={() => open('model', '')}>
            <Plus className="w-4 h-4" /> {p.modelNew}
          </button>
        </>
      )}
      <button type="button" className={`${btnSecondary} ml-auto`} disabled={view.tab === 'journey' && !journey.length} onClick={view.tab === 'journey' ? saveJourney : saveModel}>
        <FileDown className="w-4 h-4" /> {p.pdf}
      </button>
    </div>
  );
  const emptyModels = (
    <div className="max-w-md py-6 flex flex-col items-start gap-4">
      <p className="text-sm leading-relaxed">{p.modelEmpty}</p>
      <button type="button" className={btnPrimary} onClick={() => open('model', view.subject ?? '')}>
        <Plus className="w-4 h-4" /> {p.modelNew}
      </button>
    </div>
  );

  return (
    <section className="flex-1 min-w-0 flex flex-col h-full min-h-0 text-[var(--gs-text)]" aria-label={p.title}>
      <div className="gs-glass-toolbar border-b px-3 py-1.5 flex items-center gap-2 shrink-0">
        <div role="tablist" className="flex gap-1">
          {tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={view.tab === key}
              onClick={() => onView({ ...view, tab: key })}
              className={`gs-press h-8 px-3 rounded-md text-xs font-medium whitespace-nowrap cursor-pointer ${view.tab === key ? 'bg-black/10 dark:bg-white/14 font-semibold' : 'hover:bg-black/6 dark:hover:bg-white/8'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-[max(1.35rem,3%)] py-5">
        {view.tab === 'list' && (
          <button type="button" className={`${btnSecondary} mb-3`} onClick={() => open('person', '')}>
            <Plus className="w-4 h-4" /> {p.add}
          </button>
        )}
        {view.tab === 'list' &&
          (people.length ? (
            <ul className="max-w-3xl flex flex-col -mx-3 divide-y divide-[var(--gs-border)]">
              {[...people].sort((a, b) => b.lines - a.lines).map((c) => {
                const roles = models.flatMap((m) => {
                  const r = rolesOf(doc, m.id);
                  return ROLES.filter((x) => r[x].includes(`c:${c.id}`)).map((x) => p.roles[x] + (models.length > 1 ? ` (${m.name})` : ''));
                });
                return (
                  <li key={c.id}>
                    <button type="button" data-person={c.id} onClick={(e) => onOpenPerson(c.id, rectOf(e.currentTarget))} className="w-full text-left px-3 py-3 rounded-lg hover:bg-black/5 dark:hover:bg-white/6 cursor-pointer">
                      <span className="flex flex-wrap items-baseline gap-x-3">
                        <span className="text-sm font-bold break-words">{c.name}</span>
                        <span className="text-xs">{roles.join(', ')}</span>
                        <span className="ml-auto text-xs text-[var(--gs-muted)] tabular-nums">
                          {c.lines || c.present.length ? p.appears(c.speaks.length, c.lines, c.present.length) : p.notYet}
                        </span>
                      </span>
                      {c.data.wants && (
                        <span className="block mt-0.5 text-xs leading-relaxed line-clamp-2">
                          <span className="text-[var(--gs-muted)]">{p.wants}: </span>
                          {c.data.wants}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="max-w-md py-6 text-sm leading-relaxed">{p.empty}</p>
          ))}

        {view.tab === 'models' &&
          (model ? (
            <div className="max-w-5xl flex flex-col gap-4">
              {modelBar}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <select
                  aria-label={p.where}
                  value={scene?.id ?? ''}
                  onChange={(e) => onView({ ...view, model: model.id, scene: e.target.value || undefined })}
                  className={`${peopleField} !w-auto max-w-full @md:max-w-[26rem] h-9 !py-0 cursor-pointer`}
                >
                  <option value="">{p.film}</option>
                  {scenes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {`${changesOf(doc, model.id, s.id).length || isBlank(doc, model.id, s.id) ? '● ' : ''}${s.number} · ${s.heading}`}
                    </option>
                  ))}
                </select>
                {scene && (
                  <>
                    <p className="text-xs text-[var(--gs-muted)]">{isBlank(doc, model.id, scene.id) ? p.blankOn : p.follows}</p>
                    {isBlank(doc, model.id, scene.id) || changesOf(doc, model.id, scene.id).length > 0 ? (
                      <button type="button" className={btnSecondary} onClick={() => onUpdate((d) => resetRole(d, model.id, scene.id))}>
                        {p.allAsFilm}
                      </button>
                    ) : (
                      <button type="button" className={btnSecondary} onClick={() => onUpdate((d) => startBlank(d, model.id, scene.id))}>
                        {p.blank}
                      </button>
                    )}
                  </>
                )}
              </div>
              <RolesEditor
                key={`${model.id}:${scene?.id ?? ''}`}
                doc={doc}
                people={people}
                model={model.id}
                scene={scene?.id}
                onUpdate={onUpdate}
                onOpenPerson={(id, anchor) => onOpenPerson(id, anchor, scene?.id)}
              />
            </div>
          ) : (
            emptyModels
          ))}

        {view.tab === 'journey' &&
          (model ? (
            <div className="flex flex-col gap-4">
              {modelBar}
              {journey.length && scenes.length ? (
                <>
                  <p className="text-xs leading-relaxed text-[var(--gs-muted)]">{p.journeyNote}</p>
                  <div className="gs-own-swipe overflow-x-auto pb-2">
                    <table className="border-separate border-spacing-0 text-xs tabular-nums">
                      <thead>
                        <tr>
                          <th scope="col" className="sticky left-0 z-10 bg-[var(--gs-sticky)] text-left font-semibold pr-4 py-1.5">{p.scene}</th>
                          {scenes.map((s) => (
                            <th key={s.id} scope="col" title={s.heading} className="min-w-9 px-1 font-medium text-[var(--gs-muted)]">{s.number}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {journey.map((r) => (
                          <tr key={r.ref}>
                            <th scope="row" className="sticky left-0 z-10 bg-[var(--gs-sticky)] text-left font-semibold pr-4 py-1 max-w-[10rem] break-words border-t border-[var(--gs-border)]">{refName(r.ref, people)}</th>
                            {r.cells.map((c, i) => (
                              <td key={c.scene} className="p-0.5 text-center border-t border-[var(--gs-border)]">
                                {c.present && (
                                  <button
                                    type="button"
                                    title={`${p.goScene(c.number)} · ${c.roles.map((x) => p.roles[x]).join(', ') || p.noRole}`}
                                    aria-label={`${p.goScene(c.number)} · ${c.roles.map((x) => p.roles[x]).join(', ') || p.noRole}`}
                                    onClick={() => onOpenScene(scenes[i].offset)}
                                    className={`gs-press min-w-8 h-8 px-1.5 rounded-md font-semibold cursor-pointer ${c.turn ? 'bg-[rgb(245,212,9)] text-neutral-900' : 'bg-black/6 dark:bg-white/10 hover:bg-black/12 dark:hover:bg-white/18'}`}
                                  >
                                    {c.roles.map((x) => p.short[x]).join('/') || '–'}
                                  </button>
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="text-xs text-[var(--gs-muted)]">{ROLES.map((r) => `${p.short[r]}: ${p.roles[r]}`).join(' · ')}</p>
                </>
              ) : (
                <p className="max-w-md py-4 text-sm leading-relaxed">{p.journeyEmpty}</p>
              )}
            </div>
          ) : (
            emptyModels
          ))}
      </div>

      {dialog && (
        <ModalFrame
          title={dialog === 'person' ? p.add : dialog === 'model' ? p.modelNew : p.modelRename}
          subtitle={dialog === 'person' ? p.addHint : dialog === 'model' ? p.modelSubjectNote : undefined}
          onClose={() => setDialog(null)}
          maxWidth="max-w-sm"
        >
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              const clean = text.trim();
              if (!clean) return;
              if (dialog === 'person') onUpdate((d) => createCharacter(d, clean)[0]);
              else if (dialog === 'rename' && model) onUpdate((d) => renameModel(d, model.id, clean));
              else {
                const id = newId();
                onUpdate((d) => createModel(d, people.find((c) => c.id === clean)?.name ?? clean, clean, id)[0]);
                onView({ tab: 'models', model: id });
              }
              setDialog(null);
            }}
          >
            {dialog === 'model' ? (
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold">{p.modelSubject}</span>
                <select autoFocus className={`${peopleField} h-10`} value={text} onChange={(e) => setText(e.target.value)}>
                  <option value="" />
                  {[...people].sort((a, b) => b.lines - a.lines).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-semibold">{dialog === 'person' ? p.name : p.modelName}</span>
                <input autoFocus value={text} maxLength={60} onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} className={`${peopleField} h-10 ${dialog === 'person' ? 'uppercase' : ''}`} />
              </label>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className={btnSecondary} onClick={() => setDialog(null)}>{t.common.cancel}</button>
              <button type="submit" className={btnPrimary} disabled={!text.trim()}>{dialog === 'rename' ? p.modelRename : p.create}</button>
            </div>
          </form>
        </ModalFrame>
      )}
    </section>
  );
}
