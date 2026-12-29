// La ficha de una escena o de una idea: lo que se sabe del guion y lo que apunta la persona.
import { useI18n } from '../contexts/I18nContext';
import type { BoardCard, BoardColumn } from '../lib/board';
import type { SceneData, SceneStatus } from '../types/guion';
import { ModalFrame, btnPrimary, btnSecondary } from './Modals';

export const CARD_COLORS = ['#CB0F10', '#E8811A', '#F5D409', '#3E9B4F', '#015CAB', '#8A4FB0', '#7A756C'];
export const STATUSES: SceneStatus[] = ['idea', 'draft', 'done'];

const field =
  'w-full px-3 py-2 rounded-lg bg-black/5 dark:bg-white/8 border border-[var(--gs-border)] text-sm text-[var(--gs-text)] placeholder:text-[var(--gs-muted)] focus:outline-none focus:ring-2 focus:ring-neutral-500/40';
const label = 'text-xs font-semibold text-[var(--gs-text)]';

export function SceneCardDialog({
  card,
  columns,
  place,
  onData,
  onText,
  onMove,
  onOpenScene,
  onDelete,
  onClose,
}: {
  card: BoardCard;
  columns: BoardColumn[];
  /** Dónde está ahora: la clave del acto o secuencia, o «loose» */
  place: string;
  onData: (patch: Partial<SceneData>) => void;
  /** Solo las ideas: su texto */
  onText?: (text: string) => void;
  /** Lleva la tarjeta al final de ese acto o secuencia, o a «Sin colocar» */
  onMove: (place: string) => void;
  onOpenScene?: () => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const b = t.board;
  const facts = [card.number ? b.scene(card.number) : '', b.pages(card.pages), card.characters.join(', ')].filter(Boolean).join(' · ');
  return (
    <ModalFrame title={card.heading || b.idea} subtitle={facts} onClose={onClose}>
      <div className="flex flex-col gap-4">
        {onText ? (
          <label className="flex flex-col gap-1.5">
            <span className={label}>{b.ideaText}</span>
            <textarea autoFocus={!card.loose?.text} rows={4} className={field} value={card.loose?.text ?? ''} placeholder={b.ideaPlaceholder} onChange={(e) => onText(e.target.value)} />
          </label>
        ) : (
          <label className="flex flex-col gap-1.5">
            <span className={label}>{b.summary}</span>
            <textarea
              rows={3}
              className={field}
              value={card.ownSummary ? card.summary : typeof card.data.summary === 'string' ? card.data.summary : ''}
              placeholder={card.ownSummary ? b.summaryEmpty : card.summary || b.summaryEmpty}
              onChange={(e) => onData({ summary: e.target.value })}
            />
          </label>
        )}
        <label className="flex flex-col gap-1.5">
          <span className={label}>{b.notes}</span>
          <textarea rows={4} className={field} value={card.data.notes ?? ''} placeholder={b.notesPlaceholder} onChange={(e) => onData({ notes: e.target.value })} />
        </label>
        <div className="flex flex-wrap gap-x-8 gap-y-4">
          <fieldset>
            <legend className={`${label} mb-1.5`}>{b.color}</legend>
            <div className="flex gap-1.5">
              <button
                type="button"
                aria-label={b.noColor}
                title={b.noColor}
                aria-pressed={!card.data.color}
                onClick={() => onData({ color: undefined })}
                className={`w-8 h-8 rounded-full border border-dashed border-[var(--gs-muted)] cursor-pointer ${card.data.color ? '' : 'ring-2 ring-offset-2 ring-neutral-500 ring-offset-[var(--gs-solid,transparent)]'}`}
              />
              {CARD_COLORS.map((c, i) => (
                <button
                  key={c}
                  type="button"
                  aria-label={b.colorNames[i]}
                  title={b.colorNames[i]}
                  aria-pressed={card.data.color === c}
                  onClick={() => onData({ color: c })}
                  style={{ backgroundColor: c }}
                  className={`w-8 h-8 rounded-full cursor-pointer ${card.data.color === c ? 'ring-2 ring-offset-2 ring-neutral-500 ring-offset-transparent' : ''}`}
                />
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend className={`${label} mb-1.5`}>{b.status}</legend>
            <div className="flex gap-1.5">
              {STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={card.data.status === s}
                  onClick={() => onData({ status: card.data.status === s ? undefined : s })}
                  className={card.data.status === s ? btnPrimary : btnSecondary}
                >
                  {b.statuses[s]}
                </button>
              ))}
            </div>
          </fieldset>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className={label}>{b.moveTo}</span>
          <select className={`${field} h-10`} value={place} onChange={(e) => onMove(e.target.value)}>
            {columns.flatMap((c) => {
              const act = c.label || b.noAct;
              return c.groups.map((g) => (
                <option key={g.key ?? c.key ?? ''} value={g.key ?? c.key ?? ''}>
                  {g.key ? `${act} · ${g.label}` : act}
                </option>
              ));
            })}
            <option value="loose">{b.loose}</option>
          </select>
        </label>
        {card.loose && !onText && card.loose.text.trim() !== '' && (
          <details className="text-sm">
            <summary className="cursor-pointer text-xs font-semibold">{b.keptText}</summary>
            <pre className="font-script whitespace-pre-wrap break-words text-xs leading-relaxed mt-2 max-h-56 overflow-y-auto select-text">{card.loose.text}</pre>
          </details>
        )}
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          {onDelete && (
            <button type="button" className={`${btnSecondary} mr-auto text-red-700 dark:text-red-300`} onClick={onDelete}>
              {b.remove}
            </button>
          )}
          {onOpenScene && (
            <button type="button" className={btnSecondary} onClick={onOpenScene}>
              {b.goToScene}
            </button>
          )}
          <button type="button" className={btnPrimary} onClick={onClose}>
            {t.common.close}
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
