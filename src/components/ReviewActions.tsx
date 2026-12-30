// Lo que se puede hacer con otras personas: enviar el guion y recibir lo que mandan. Dentro de cada
// uno está el resto (enlace, archivo, buzón, wifi). En Inicio no hay un guion abierto que enviar.
import { Inbox, Send } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { REVIEW_DICT } from '../lib/i18nReview';
import { btnPrimary, btnSecondary } from './Modals';

export function ReviewActions({ hasDoc, onAction }: { hasDoc: boolean; onAction: (id: string) => void }) {
  const { lang } = useI18n();
  const r = REVIEW_DICT[lang];
  return (
    <div className="flex flex-wrap gap-2">
      {hasDoc && (
        <button type="button" className={btnPrimary} onClick={() => onAction('pack')}>
          <Send className="w-3.5 h-3.5 shrink-0" /> {r.send}
        </button>
      )}
      <button type="button" className={btnSecondary} onClick={() => onAction('receive')}>
        <Inbox className="w-3.5 h-3.5 shrink-0" /> {r.receive}
      </button>
    </div>
  );
}
