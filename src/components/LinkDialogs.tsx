// Enlaces: el que se acaba de crear, los enviados, los recibidos y las revisiones que vuelven.
import { useState, type FormEvent } from 'react';
import { Copy, Mail, MessageCircle } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { anyoneLinks, contactLink } from '../lib/collaborators';
import { PROFILE_DICT } from '../lib/i18nProfile';
import { REVIEW_DICT } from '../lib/i18nReview';
import { LINK_DAYS, cancelLink, cleanBox, collectReturns, fetchPack, loadLinks, mailbox, parseLink, saveMailbox, type OpenLink, type Returned, type SentLink } from '../lib/mailbox';
import { readPack } from '../lib/review';
import { ModalFrame, btnPrimary, btnSecondary, inputCls } from './Modals';

const problem = 'text-xs font-medium text-red-700 dark:text-red-300';
const box = 'rounded-xl border border-[var(--gs-border)] p-3 flex flex-col gap-2';

/** El texto de un fallo del buzón en el idioma de la persona */
export const useLinkErrors = () => {
  const { lang } = useI18n();
  const errors = { ...PROFILE_DICT[lang].errors, ...REVIEW_DICT[lang].link.errors };
  return (e: unknown): string => errors[(e as Error)?.message as keyof typeof errors] ?? errors.failed;
};
const Copier = ({ text, main }: { text: string; main?: boolean }) => {
  const { lang } = useI18n();
  const l = REVIEW_DICT[lang].link;
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={main ? btnPrimary : btnSecondary} onClick={() => void navigator.clipboard.writeText(text).then(() => setDone(true), () => undefined)}>
      <Copy className="w-3.5 h-3.5" /> <span aria-live="polite">{done ? l.copied : l.copy}</span>
    </button>
  );
};

export function LinkStep({ link, contact, back, onClose }: { link: SentLink; contact: string; /** Lleva una revisión de vuelta, no un guion para revisar */ back?: boolean; onClose: () => void }) {
  const { lang } = useI18n();
  const r = REVIEW_DICT[lang];
  const [subject, body] = [back ? r.backSubject(link.title) : r.mailSubject(link.title), (back ? r.link.backBody : r.link.body)(link.title, link.url)];
  const known = contactLink(contact, subject, body);
  // Sin correo ni teléfono, se elige a quién en el propio correo o en WhatsApp
  const ways = known ? [known] : anyoneLinks(subject, body);
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p role="status" className="font-medium">{r.link.ready}</p>
      <input readOnly aria-label={r.link.ready} value={link.url} onFocus={(e) => e.target.select()} className={`${inputCls} font-mono text-xs`} />
      <p>{back ? r.link.backWarn(link.to) : r.link.warn}</p>
      <p className="text-xs text-[var(--gs-muted)]">{r.link.expires(new Date(link.at + LINK_DAYS * 86_400_000).toLocaleDateString(lang))}</p>
      <div className="flex flex-wrap justify-end gap-2">
        {ways.map((to) => (
          <a key={to.kind} href={to.url} target="_blank" rel="noreferrer" className={btnSecondary}>
            {to.kind === 'mail' ? <Mail className="w-3.5 h-3.5" /> : <MessageCircle className="w-3.5 h-3.5" />} {to.kind === 'mail' ? r.mail : r.whatsapp}
          </a>
        ))}
        <Copier main text={link.url} />
        <button type="button" className={btnSecondary} onClick={onClose}>{r.close}</button>
      </div>
    </div>
  );
}

export function LinksDialog({ onOpen, onReturned, onClose }: { onOpen: (raw: string, link: OpenLink) => void; onReturned: (r: Returned) => void; onClose: () => void }) {
  const { lang } = useI18n();
  const r = REVIEW_DICT[lang];
  const l = r.link;
  const explain = useLinkErrors();
  const [links, setLinks] = useState(loadLinks);
  const [found, setFound] = useState<Returned[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState('');
  const [sure, setSure] = useState('');
  const [other, setOther] = useState(() => mailbox());

  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      await what();
    } catch (e) {
      setError(explain(e));
    }
    setBusy(false);
  };
  const search = () =>
    run(async () => {
      const got = await collectReturns();
      setFound(got.found);
      setNote(got.failed ? l.someFailed : got.found.length ? '' : l.noneFound);
    });
  const open = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const link = parseLink(paste);
      if (!link) throw new Error('bad-link');
      onOpen(await fetchPack(link), link);
    });
  };
  const describe = (x: Returned) => {
    const p = readPack(x.raw);
    const sent = links.find((k) => k.id === x.link);
    return l.found((p && 'me' in p && p.me) || sent?.to || r.someone, sent?.title ?? '');
  };
  return (
    <ModalFrame title={l.title} subtitle={l.intro} onClose={onClose}>
      <div className="flex flex-col gap-4 text-sm">
        {!mailbox() && <p className={box}>{l.noBox}</p>}
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold">{l.sent}</h3>
          {!links.length && <p className="text-[var(--gs-muted)]">{l.none}</p>}
          {found.map((x) => (
            <div key={x.id} role="status" className={`${box} bg-sky-100 dark:bg-sky-950/60`}>
              <p className="font-medium break-words">{describe(x)}</p>
              <button type="button" className={`${btnPrimary} self-start`} onClick={() => onReturned(x)}>{l.open}</button>
            </div>
          ))}
          {links.map((k) => (
            <div key={k.id} className={box}>
              <p className="font-semibold break-words">{k.title}{k.to ? ` · ${k.to}` : ''}</p>
              <p className="text-xs text-[var(--gs-muted)]">{l.expires(new Date(k.at + LINK_DAYS * 86_400_000).toLocaleDateString(lang))}</p>
              {sure === k.id && <p>{l.sure}</p>}
              <div className="flex flex-wrap gap-2">
                <Copier text={k.url} />
                <button type="button" disabled={busy} className={btnSecondary} onClick={() => (sure === k.id ? void run(async () => { await cancelLink(k); setLinks(loadLinks()); setSure(''); setNote(l.cancelled); }) : setSure(k.id))}>{l.cancel}</button>
              </div>
            </div>
          ))}
          {links.length > 0 && <button type="button" className={`${btnPrimary} self-start`} disabled={busy} onClick={() => void search()}>{busy ? l.searching : l.search}</button>}
        </section>
        <form onSubmit={open} className="flex flex-col gap-1">
          <label className="flex flex-col gap-1">
            <span className="text-xs font-semibold">{l.received}</span>
            <input value={paste} placeholder={l.paste} autoComplete="off" spellCheck={false} onChange={(e) => { setPaste(e.target.value); setError(''); }} className={inputCls} />
          </label>
          <button type="submit" disabled={busy || !paste.trim()} className={`${btnSecondary} self-start mt-1`}>{busy ? l.searching : l.open}</button>
        </form>
        <details>
          <summary className="cursor-pointer text-xs font-semibold">{l.box}</summary>
          <label className="flex flex-col gap-1 mt-2">
            <span className="text-xs text-[var(--gs-muted)]">{l.boxHint}</span>
            <input type="url" value={other} placeholder="https://" autoComplete="off" spellCheck={false} onChange={(e) => { setOther(e.target.value); const clean = e.target.value.trim() ? cleanBox(e.target.value) : ''; if (clean !== null) saveMailbox(clean); }} className={inputCls} />
          </label>
        </details>
        {note && <p role="status">{note}</p>}
        {error && <p role="alert" className={problem}>{error}</p>}
      </div>
    </ModalFrame>
  );
}
