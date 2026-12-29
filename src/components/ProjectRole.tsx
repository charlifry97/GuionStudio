// El icono de cada proyecto dice de quién es: tuyo, o de otra persona a la que ayudas.
import { FileText, GraduationCap, Users } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { REVIEW_DICT } from '../lib/i18nReview';
import { roleIn } from '../lib/review';

const ICON = { own: FileText, tutor: GraduationCap, collab: Users };
const TINT = {
  own: 'bg-black/8 dark:bg-white/10 text-[var(--gs-text)]',
  tutor: 'bg-amber-200 text-amber-950 dark:bg-amber-300/25 dark:text-amber-100',
  collab: 'bg-sky-200 text-sky-950 dark:bg-sky-400/25 dark:text-sky-100',
};

export function ProjectIcon({ reviewing }: { reviewing: unknown }) {
  const { kind } = roleIn(reviewing);
  const Icon = ICON[kind];
  return (
    <span aria-hidden className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-110 ${TINT[kind]}`}>
      <Icon className="w-4 h-4" />
    </span>
  );
}

/** `onColor`: sobre un fondo de color, como el de las sesiones recuperables */
export function RoleTag({ reviewing, onColor }: { reviewing: unknown; onColor?: boolean }) {
  const { lang } = useI18n();
  const { kind, from } = roleIn(reviewing);
  const { roles, someone } = REVIEW_DICT[lang];
  return (
    <span title={kind === 'own' ? roles.hint.own : roles.hint[kind](from || someone)} className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium leading-none ${onColor ? 'bg-white text-neutral-900' : TINT[kind]}`}>
      {roles[kind]}
    </span>
  );
}

/** En las pestañas, solo el icono y su explicación */
export function RoleMark({ reviewing }: { reviewing: unknown }) {
  const { lang } = useI18n();
  const { kind, from } = roleIn(reviewing);
  const { roles, someone } = REVIEW_DICT[lang];
  const text = kind === 'own' ? roles.hint.own : roles.hint[kind](from || someone);
  const Icon = ICON[kind];
  return (
    <span role="img" aria-label={text} title={text} className={`w-5 h-5 -ml-1 rounded inline-flex items-center justify-center shrink-0 ${kind === 'own' ? '' : TINT[kind]}`}>
      <Icon className="w-3.5 h-3.5" />
    </span>
  );
}
