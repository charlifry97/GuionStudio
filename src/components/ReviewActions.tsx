// Lo que se puede hacer con otras personas: enviar el guion, abrir lo recibido, wifi y enlaces.
// Son los botones del espacio «Colaboración»; en Inicio salen los que no necesitan un guion abierto.
import { Inbox, Link2, PackageOpen, Send, Wifi, type LucideIcon } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { PROFILE_DICT } from '../lib/i18nProfile';
import { REVIEW_DICT } from '../lib/i18nReview';
import { btnPrimary, btnSecondary } from './Modals';
import { canWifi } from './ReviewDialogs';

export function ReviewActions({ hasDoc, onAction }: { hasDoc: boolean; onAction: (id: string) => void }) {
  const { lang } = useI18n();
  const r = REVIEW_DICT[lang];
  const button = (id: string, label: string, Icon: LucideIcon, main = false) => (
    <button key={id} type="button" className={main ? btnPrimary : btnSecondary} onClick={() => onAction(id)}>
      <Icon className="w-3.5 h-3.5 shrink-0" /> {label}
    </button>
  );
  return (
    <div className="flex flex-wrap gap-2">
      {hasDoc && button('pack', r.menuPack, Send, true)}
      {button('unpack', r.menuUnpack, PackageOpen)}
      {button('inbox', `${PROFILE_DICT[lang].inbox}…`, Inbox)}
      {canWifi() && button('wifi', r.wifi.menu, Wifi)}
      {button('links', r.link.menu, Link2)}
    </div>
  );
}
