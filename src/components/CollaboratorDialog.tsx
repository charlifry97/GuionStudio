// «Recibir» en Colaboración y «Colaborador» en Inicio: todo lo que llega de otra persona, por donde llegue.
import { useState, type FormEvent } from 'react';
import { FileUp, Inbox, Link2, Wifi } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { loadMyName, saveMyName } from '../lib/collaborators';
import { PROFILE_DICT } from '../lib/i18nProfile';
import { REVIEW_DICT } from '../lib/i18nReview';
import { fetchPack, parseLink, type OpenLink } from '../lib/mailbox';
import { unlockPack } from '../lib/received';
import type { SendPack } from '../lib/review';
import { useLinkErrors } from './LinkDialogs';
import { ModalFrame, btnPrimary, btnSecondary, inputCls } from './Modals';
import { ReceivedPlace, canWifi } from './ReviewDialogs';

export function CollaboratorDialog({ onOpen, onReturned, onWifi, onFile, onInbox, onLinks, onClose }: {
  onOpen: (pack: SendPack, me: string, link: OpenLink) => void;
  /** El enlace traía una revisión, no un guion */
  onReturned: (raw: string) => void;
  onWifi: (me: string) => void;
  onFile: () => void;
  onInbox: () => void;
  onLinks: () => void;
  onClose: () => void;
}) {
  const { lang } = useI18n();
  const r = REVIEW_DICT[lang];
  const c = r.collaborator;
  const explain = useLinkErrors();
  const [me, setMe] = useState(() => loadMyName());
  /** El nombre solo se pregunta si aún no se sabe; la contraseña, si el enlace la tiene */
  const [askName] = useState(!me.trim());
  const [locked, setLocked] = useState(false);
  const [url, setUrl] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Lo ya bajado: si falla la contraseña no se vuelve a pedir */
  const [got, setGot] = useState<{ url: string; raw: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const link = parseLink(url);
      if (!link) throw new Error('bad-link');
      const raw = got?.url === url ? got.raw : await fetchPack(link);
      setGot({ url, raw });
      const pack = await unlockPack(raw, password);
      saveMyName(me);
      if (pack.kind === 'send') return onOpen(pack, me.trim(), link);
      return onReturned(JSON.stringify(pack));
    } catch (error) {
      if ((error as Error)?.message === 'need-password') setLocked(true);
      const known: Record<string, string> = { 'need-password': r.askPassword, 'bad-password': r.badPassword, 'not-pack': r.notPack, newer: r.newer };
      setError(known[(error as Error)?.message] ?? explain(error));
    }
    setBusy(false);
  };
  const label = 'text-xs font-medium';

  return (
    <ModalFrame title={c.title} subtitle={c.intro} onClose={onClose}>
      <div className="flex flex-col gap-4 text-sm">
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className={label}>{c.link}</span>
            <input required autoFocus value={url} placeholder={r.link.paste} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => { setUrl(e.target.value); setError(''); }} className={inputCls} />
          </label>
          {locked && (
            <label className="flex flex-col gap-1">
              <span className={label}>{r.password}</span>
              <input autoFocus value={password} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => { setPassword(e.target.value); setError(''); }} className={inputCls} />
            </label>
          )}
          {askName && (
            <label className="flex flex-col gap-1">
              <span className={label}>{r.yourName}</span>
              <input required maxLength={80} value={me} onChange={(e) => setMe(e.target.value)} className={inputCls} />
            </label>
          )}
          <ReceivedPlace />
          {error && <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">{error}</p>}
          <button type="submit" disabled={busy || !url.trim() || !me.trim()} className={`${btnPrimary} self-end`}>{busy ? c.opening : c.open}</button>
        </form>
        <section className="pt-3 border-t border-[var(--gs-border)] flex flex-col gap-2">
          <h3 className={label}>{c.other}</h3>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btnSecondary} onClick={onFile}><FileUp className="w-3.5 h-3.5" /> {c.file}</button>
            <button type="button" className={btnSecondary} onClick={onInbox}><Inbox className="w-3.5 h-3.5" /> {PROFILE_DICT[lang].inbox}…</button>
            {canWifi() && (
              <button type="button" className={btnSecondary} onClick={() => { if (me.trim()) saveMyName(me); onWifi(me.trim()); }}>
                <Wifi className="w-3.5 h-3.5" /> {c.wifi}
              </button>
            )}
            <button type="button" className={btnSecondary} onClick={onLinks}><Link2 className="w-3.5 h-3.5" /> {r.sentLinks}</button>
          </div>
        </section>
      </div>
    </ModalFrame>
  );
}
