// El buzón del número de escritor: lo que ha llegado, con quién se trata y a quién no se quiere recibir.
import { useEffect, useState } from 'react';
import { useI18n } from '../contexts/I18nContext';
import { REVIEW_DICT } from '../lib/i18nReview';
import { PROFILE_DICT } from '../lib/i18nProfile';
import { checkInbox, describeLetter, finishLetter } from '../lib/inbox';
import type { Letter } from '../lib/post';
import { publishIfNeeded, useMyself } from '../lib/profile';
import { showNumber } from '../lib/writerId';
import { blockWriter, forgetWriter, impostor, loadWriters, rememberWriter } from '../lib/writersBook';
import { useLinkErrors } from './LinkDialogs';
import { ModalFrame, btnPrimary, btnSecondary } from './Modals';

const problem = 'text-xs font-medium text-red-700 dark:text-red-300';
const box = 'rounded-xl border border-[var(--gs-border)] p-3 flex flex-col gap-2';

export function InboxDialog({ onOpen, onProfile, onClose }: { onOpen: (letter: Letter) => void; onProfile: () => void; onClose: () => void }) {
  const { lang } = useI18n();
  const p = PROFILE_DICT[lang];
  const { someone } = REVIEW_DICT[lang];
  const own = useMyself();
  const explain = useLinkErrors();
  const [letters, setLetters] = useState<Letter[] | null>(null);
  const [writers, setWriters] = useState(loadWriters);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (what: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await what();
    } catch (e) {
      setError((e as Error)?.message === 'retired' ? p.ownRetired : explain(e));
    }
    setBusy(false);
  };
  const look = () =>
    run(async () => {
      await publishIfNeeded();
      setLetters(await checkInbox());
    });
  const online = Boolean(own?.data.online);
  useEffect(() => {
    if (online) void look();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ModalFrame title={p.inboxTitle} subtitle={p.inboxIntro} onClose={onClose}>
      <div className="flex flex-col gap-4 text-sm">
        {own ? <p className="font-mono text-xs select-all">{showNumber(own.me.number)}</p> : null}
        {!online && (
          <div className={box}>
            <p>{own ? p.offline : p.needProfile}</p>
            <button type="button" className={`${btnPrimary} self-start`} onClick={onProfile}>{p.title}</button>
          </div>
        )}
        {letters?.map((l) => {
          const about = describeLetter(l)!;
          const known = writers.find((w) => w.number === l.by.number);
          const fake = impostor(l.by);
          return (
            <div key={l.id} role="group" className={`${box} bg-sky-100 dark:bg-sky-950/60`}>
              <p className="font-medium break-words">{p.arrives(l.by.name || someone, about.title, about.kind === 'return')}</p>
              <p className="font-mono text-xs break-words">{showNumber(l.by.number)} <span className="font-sans">· {known?.confirmed ? p.confirmed : p.unconfirmed}</span></p>
              {fake ? <p className={problem}>{p.impostor(fake.name)}</p> : !known && <p className="text-xs">{p.newPerson}</p>}
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btnPrimary} disabled={busy} onClick={() => onOpen(l)}>{p.open}</button>
                <button type="button" className={btnSecondary} disabled={busy} onClick={() => void run(async () => { await finishLetter(l.id); setLetters((all) => all!.filter((x) => x.id !== l.id)); })}>{p.reject}</button>
                <button type="button" className={btnSecondary} disabled={busy} onClick={() => void run(async () => { setWriters(blockWriter(l.by)); setLetters(await checkInbox()); })}>{p.block}</button>
              </div>
            </div>
          );
        })}
        {letters && !letters.length && <p role="status" className="text-[var(--gs-muted)]">{p.empty}</p>}
        {error && <p role="alert" className={problem}>{error}</p>}
        {online && <button type="button" className={`${btnSecondary} self-start`} disabled={busy} onClick={() => void look()}>{busy ? p.checking : p.check}</button>}
        {writers.length > 0 && (
          <section className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold">{p.people}</h3>
            {writers.map((w) => (
              <div key={w.number} className={box}>
                <p className="font-semibold break-words">{w.name || someone} <span className="font-normal text-xs text-[var(--gs-muted)]">· {w.blocked ? p.blocked : w.confirmed ? p.confirmed : p.unconfirmed}</span></p>
                <p className="font-mono text-xs break-words select-all">{showNumber(w.number)}</p>
                <div className="flex flex-wrap gap-2">
                  {!w.confirmed && !w.blocked && <button type="button" className={btnSecondary} onClick={() => setWriters(rememberWriter({ ...w, confirmed: true }))}>{p.confirm}</button>}
                  <button type="button" className={btnSecondary} onClick={() => setWriters(blockWriter(w, !w.blocked))}>{w.blocked ? p.unblock : p.block}</button>
                  <button type="button" className={btnSecondary} onClick={() => setWriters(forgetWriter(w.number))}>{p.forget}</button>
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
    </ModalFrame>
  );
}
