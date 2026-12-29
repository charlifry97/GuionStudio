// El número de quien escribe, a mano: al pulsarlo se copia. Sin perfil, no se ve nada.
import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { PROFILE_DICT } from '../lib/i18nProfile';
import { penName, useMyself } from '../lib/profile';
import { showNumber } from '../lib/writerId';

export function WriterNumber({ name = false }: { /** Con el nombre artístico en lugar del rótulo */ name?: boolean }) {
  const { lang } = useI18n();
  const p = PROFILE_DICT[lang];
  const own = useMyself();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);
  if (!own) return null;
  const number = showNumber(own.me.number);
  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      title={p.copy}
      className="inline-flex flex-wrap items-center gap-x-2 max-w-full rounded-md text-left text-sm cursor-pointer hover:underline focus-visible:outline-2"
      onClick={() => void navigator.clipboard.writeText(number).then(() => setCopied(true), () => undefined)}
    >
      <span className={name ? 'font-semibold break-words min-w-0' : 'text-[var(--gs-muted)]'}>{name ? penName(own.data) : `${p.number}:`}</span>
      <span className="inline-flex items-center gap-1.5">
        <span className="font-mono font-semibold">{number}</span>
        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      </span>
      <span role="status" className="sr-only">{copied ? p.copied : ''}</span>
    </button>
  );
}
