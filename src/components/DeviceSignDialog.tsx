// Usar la misma firma en varios dispositivos propios. Solo por la red local, cifrada y con un código nuevo cada vez.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Laptop, Wifi } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { isMobileApp, type LanHost } from '../lib/androidBridge';
import { PROFILE_DICT } from '../lib/i18nProfile';
import { REVIEW_DICT } from '../lib/i18nReview';
import { loadIdentity } from '../lib/lanBase';
import { forDevice, fromDevice, publishIfNeeded, takeFromDevice, useMyself, type Offer } from '../lib/profile';
import { findHosts, guestSession, hostSession, netWire, pcWire, type WifiSession, type WifiState } from '../lib/wifi';
import { showNumber } from '../lib/writerId';
import { ModalFrame, btnPrimary, btnSecondary, inputCls } from './Modals';

/** Aviso para abrir esta ventana */
export const DEVICE_SIGN = 'gs-device-sign';
const EVERY = 1200;
/** Cierre pendiente de la ventana anterior: no debe apagar una nueva */
let closing = 0;
const problem = 'text-xs font-medium text-red-700 dark:text-red-300';
const box = 'rounded-xl border border-[var(--gs-border)] p-3 flex flex-col gap-2';
const hint = 'text-xs text-[var(--gs-muted)]';

export function DeviceSignDialog({ onClose }: { onClose: () => void }) {
  const { lang } = useI18n();
  const d = PROFILE_DICT[lang].device;
  const w = REVIEW_DICT[lang].wifi;
  const own = useMyself();
  const phone = isMobileApp();
  const [side, setSide] = useState<'ask' | 'host' | 'guest'>(phone ? 'guest' : 'ask');
  const [state, setState] = useState<WifiState | null>(null);
  const [session, setSession] = useState<WifiSession | null>(null);
  const [hosts, setHosts] = useState<LanHost[] | null>(null);
  const [address, setAddress] = useState('');
  const [picked, setPicked] = useState<LanHost | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState<{ id: string; to: string } | null>(null);
  const [offer, setOffer] = useState<{ id: string; from: string; offer: Offer } | null>(null);
  const [done, setDone] = useState(false);
  const current = useRef<WifiSession | null>(null);
  const alive = useRef(true);

  const why = (e: unknown) => {
    const m = e instanceof Error ? e.message : '';
    return m === 'bad-code' ? w.badCode : m === 'other-door' ? d.otherDoor : m === 'old-launcher' ? w.oldLauncher : side === 'guest' ? w.noAnswer : m || w.noAnswer;
  };
  const adopt = (s: WifiSession) => {
    if (!alive.current) return void s.close();
    current.current = s;
    setSession(s);
    setState(s.state());
  };
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      const s = current.current;
      // Se da tiempo a que el otro dispositivo sepa la respuesta
      if (s) closing = window.setTimeout(() => void s.close(), 3000);
      current.current = null;
    };
  }, []);
  useEffect(() => {
    if (!session) return;
    let stop = false;
    let timer = 0;
    const turn = async () => {
      try {
        await session.poll();
        if (!stop) setState(session.state());
      } catch (e) {
        if (!stop) setError(why(e));
      }
      if (!stop) timer = window.setTimeout(() => void turn(), EVERY);
    };
    timer = window.setTimeout(() => void turn(), EVERY);
    return () => {
      stop = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);
  // Lo que llega se comprueba antes de ofrecerlo
  const next = state?.incoming[0];
  useEffect(() => {
    if (!next || !session || offer?.id === next.id) return;
    void fromDevice(next.raw).then((o) => {
      if (o) return setOffer({ id: next.id, from: next.from, offer: o });
      setError(d.notValid);
      return session.answer(next.id, false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next?.id, session]);

  const me = loadIdentity().device || (phone ? d.phone : d.computer);
  const run = async (what: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await what();
    } catch (e) {
      if (alive.current) setError(why(e));
    }
    if (alive.current) setBusy(false);
  };
  const host = () => {
    window.clearTimeout(closing);
    setSide('host');
    void run(async () => adopt(await hostSession(pcWire, me, { own: true })));
  };
  const search = () => {
    setHosts(null);
    void findHosts().then((l) => alive.current && setHosts(l), () => alive.current && setHosts([]));
  };
  useEffect(() => {
    if (side === 'guest') search();
  }, [side]);
  const join = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => adopt(await guestSession(netWire, picked!, me, { code }, { own: true })));
  };
  const send = (token: string, to: string) => void run(async () => setSent({ id: await session!.send(token, forDevice(), ''), to }));
  const accept = () =>
    void run(async () => {
      await takeFromDevice(offer!.offer);
      await session!.answer(offer!.id, true);
      setDone(true);
      void publishIfNeeded().catch((e) => console.info('Número aún sin publicar:', e));
    });
  const refuse = () =>
    void run(async () => {
      await session!.answer(offer!.id, false);
      setOffer(null);
      setState(session!.state());
    });

  const there = state?.people.find((p) => p.here);
  const answer = sent && state?.sent[sent.id];
  let body: ReactNode;
  if (done || answer === 'yes')
    body = (
      <>
        <p role="status" className="font-medium">{done ? d.received : d.delivered(sent!.to)}</p>
        {own && <p className="font-mono text-xs break-words select-all">{showNumber(own.me.number)}</p>}
        <p className={hint}>{d.shared}</p>
        <button type="button" className={`${btnPrimary} self-end`} onClick={onClose}>{PROFILE_DICT[lang].close}</button>
      </>
    );
  else if (offer) {
    const other = own && own.me.number !== offer.offer.number;
    body = (
      <div className={`${box} bg-sky-100 dark:bg-sky-950/60`}>
        <p className="font-medium break-words">{d.arrives(offer.from, offer.offer.name)}</p>
        <p className="font-mono text-xs break-words">{showNumber(offer.offer.number)}</p>
        {other && <p role="alert" className={problem}>{d.replaces(showNumber(own.me.number))}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btnPrimary} disabled={busy} onClick={accept}>{other ? d.replace : d.accept}</button>
          <button type="button" className={btnSecondary} disabled={busy} onClick={refuse}>{w.refuse}</button>
        </div>
      </div>
    );
  } else if (state && session)
    body = (
      <>
        {side === 'host' && !there && (
          <div className={box}>
            <p className="text-xs font-medium">{d.codeFor}</p>
            <p className="font-mono text-2xl font-semibold tracking-wider select-all" data-wifi-code>{state.code}</p>
            <p className={hint}>{d.codeHint}</p>
            <p className={hint}>{state.addresses.length ? w.address(state.addresses.join(' · ')) : w.noNetwork}</p>
          </div>
        )}
        {there && (
          <div className={box}>
            <p className="font-semibold break-words">{there.name} <span className={`font-normal ${hint}`}>· {w.here}</span></p>
            {answer ? (
              <p role="status">{answer === 'no' ? d.refused : d.waiting}</p>
            ) : own ? (
              <>
                <p className="text-xs">{d.sendWarn}</p>
                <button type="button" className={`${btnPrimary} self-start h-auto min-h-9 py-1.5 whitespace-normal text-left`} disabled={busy} onClick={() => send(there.token, there.name)}>{d.send(there.name)}</button>
              </>
            ) : null}
            {!answer && <p className={hint}>{d.orReceive}</p>}
          </div>
        )}
        <p className={hint}>{w.keepOpen}</p>
      </>
    );
  else if (side === 'ask')
    body = (
      <div className="grid sm:grid-cols-2 gap-2">
        {([[host, w.wait, d.waitHint, Wifi], [() => setSide('guest'), w.join, d.joinHint, Laptop]] as const).map(([go, name, about, Icon]) => (
          <button key={name} type="button" className={`${box} text-left cursor-pointer hover:bg-black/5 dark:hover:bg-white/8`} onClick={go}>
            <span className="flex items-center gap-2 font-semibold"><Icon className="w-4 h-4 shrink-0" /> {name}</span>
            <span className={hint}>{about}</span>
          </button>
        ))}
      </div>
    );
  else if (side === 'guest')
    body = picked ? (
      <form className="flex flex-col gap-3" onSubmit={join}>
        <p className="font-semibold break-words">{picked.name}</p>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium">{w.code}</span>
          <input required autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} placeholder="XXXX-XXXX-XXXX" value={code} onChange={(e) => { setCode(e.target.value); setError(''); }} className={`${inputCls} font-mono uppercase`} />
        </label>
        <p className={hint}>{d.joinHint}</p>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnSecondary} onClick={() => { setPicked(null); setError(''); }}>{w.back}</button>
          <button type="submit" className={btnPrimary} disabled={busy || !code.trim()}>{busy ? w.connecting : w.connect}</button>
        </div>
      </form>
    ) : (
      <>
        <p>{d.guestHow}</p>
        {hosts === null ? (
          <p role="status">{w.searching}</p>
        ) : hosts.length ? (
          <ul className="flex flex-col gap-2" aria-label={w.found}>
            {hosts.map((h) => (
              <li key={h.ip} className={`${box} flex-row items-center`}>
                <span className="font-semibold min-w-0 break-words">{h.name}</span>
                <span className={hint}>{h.ip}</span>
                <button type="button" className={`${btnPrimary} ml-auto`} onClick={() => setPicked(h)}>{w.connect}</button>
              </li>
            ))}
          </ul>
        ) : (
          <p>{d.none}</p>
        )}
        {hosts !== null && (
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); const ip = address.trim(); setPicked({ ip, id: ip, name: ip }); }}>
            <label className="flex flex-col gap-1 grow">
              <span className="text-xs font-medium">{w.manual}</span>
              <input inputMode="decimal" autoComplete="off" pattern="\s*\d{1,3}(\.\d{1,3}){3}\s*" placeholder="192.168.1.20" value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
            </label>
            <button type="submit" className={btnSecondary} disabled={!address.trim()}>{w.connect}</button>
            <button type="button" className={btnSecondary} onClick={search}>{w.again}</button>
          </form>
        )}
      </>
    );
  return (
    <ModalFrame title={d.title} subtitle={d.intro} onClose={onClose}>
      <div className="flex flex-col gap-3 text-sm">
        {body}
        {error && <p role="alert" className={problem}>{error}</p>}
      </div>
    </ModalFrame>
  );
}
