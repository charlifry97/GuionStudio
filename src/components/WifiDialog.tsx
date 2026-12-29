// Colaborar por wifi: un equipo de escritorio espera con un código y el otro se conecta.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Check, Laptop, Wifi, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { isMobileApp, type LanHost } from '../lib/androidBridge';
import { REVIEW_DICT } from '../lib/i18nReview';
import { dropReceived, findHosts, forgetPartner, guestSession, hostSession, keepReceived, loadPartners, loadReceived, netWire, pcWire, type WifiSession, type WifiState } from '../lib/wifi';
import { ModalFrame, btnPrimary, btnSecondary, inputCls } from './Modals';

export interface ToSend {
  raw: string;
  title: string;
}
const EVERY = 1200;
/** Cierre pendiente de la ventana anterior: no debe apagar una nueva */
let closing = 0;
const problem = 'text-xs font-medium text-red-700 dark:text-red-300';
const box = 'rounded-xl border border-[var(--gs-border)] p-3 flex flex-col gap-2';

export function WifiDialog({ me, sending, join: joining, onReceive, onClose }: { me: string; sending: ToSend | null; /** Va directo a buscar el equipo de la otra persona */ join?: boolean; onReceive: (raw: string, received?: string) => void; onClose: () => void }) {
  const { lang } = useI18n();
  const w = REVIEW_DICT[lang].wifi;
  const phone = isMobileApp();
  const [side, setSide] = useState<'ask' | 'host' | 'guest'>(phone || joining ? 'guest' : 'ask');
  const [session, setSession] = useState<WifiSession | null>(null);
  const [state, setState] = useState<WifiState | null>(null);
  const [error, setError] = useState('');
  const [hosts, setHosts] = useState<LanHost[] | null>(null);
  const [picked, setPicked] = useState<LanHost | null>(null);
  const [code, setCode] = useState('');
  const [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false);
  /** A quién se ha enviado y con qué identificador, para decir cómo va */
  const [sent, setSent] = useState<Record<string, string>>({});
  const alive = useRef(true);
  const current = useRef<WifiSession | null>(null);

  const why = (e: unknown) => {
    const m = e instanceof Error ? e.message : '';
    return m === 'bad-code' ? w.badCode : m === 'old-launcher' ? w.oldLauncher : phone || side === 'guest' ? w.noAnswer : m || w.noAnswer;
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
      void current.current?.close();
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

  const host = async () => {
    window.clearTimeout(closing);
    setSide('host');
    setError('');
    try {
      adopt(await hostSession(pcWire, me));
    } catch (e) {
      setError(why(e));
    }
  };
  const search = async () => {
    setHosts(null);
    setPicked(null);
    setError('');
    try {
      const list = await findHosts();
      if (alive.current) setHosts(list);
    } catch {
      if (alive.current) setHosts([]);
    }
  };
  useEffect(() => {
    if (side === 'guest') void search();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [side]);

  const join = async (to: LanHost, how: Parameters<typeof guestSession>[3]) => {
    setBusy(true);
    setError('');
    try {
      adopt(await guestSession(netWire, to, me, how));
    } catch (e) {
      setError(why(e));
      // Ya no le conoce: hace falta un código nuevo
      if (e instanceof Error && e.message === 'bad-code') setPicked(to);
    }
    if (alive.current) setBusy(false);
  };
  const choose = (h: LanHost) => {
    const partner = loadPartners().find((p) => p.host === h.id);
    if (partner) void join(h, { partner });
    else setPicked(h);
  };
  const act = async (what: () => Promise<unknown>) => {
    try {
      await what();
      if (session) setState(session.state());
    } catch (e) {
      setError(why(e));
    }
  };
  const [waiting, setWaiting] = useState(loadReceived);
  const open = async (id: string, raw: string, from: string, title: string) => {
    if (!session) return;
    // Antes de responder que ha llegado: si luego se cancela, sigue en esta ventana
    const received = keepReceived({ raw, from, title }) ?? undefined;
    await act(() => session.answer(id, true));
    if (side === 'host') {
      // Se espera a que la otra persona sepa que se ha abierto, antes de cerrar la puerta
      current.current = null;
      closing = window.setTimeout(() => void session.close(), 4000);
    }
    onReceive(raw, received);
  };

  let body: ReactNode;
  if (state && session)
    body = (
      <>
        {side === 'host' && (
          <div className={box}>
            <p className="text-xs font-medium">{w.codeFor}</p>
            <p className="font-mono text-2xl font-semibold tracking-wider select-all" data-wifi-code>{state.code}</p>
            <p className="text-xs text-[var(--gs-muted)]">{w.codeHint}</p>
            <p className="text-xs text-[var(--gs-muted)]">{state.addresses.length ? w.address(state.addresses.join(' · ')) : w.noNetwork}</p>
          </div>
        )}
        {state.incoming.map((i) => (
          <div key={i.id} role="status" className={`${box} bg-sky-100 dark:bg-sky-950/60`}>
            <p className="font-medium break-words">{w.arrives(i.from, i.title)}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnPrimary} onClick={() => void open(i.id, i.raw, i.from, i.title)}><Check className="w-3.5 h-3.5" /> {w.open}</button>
              <button type="button" className={btnSecondary} onClick={() => void act(() => session.answer(i.id, false))}>{w.refuse}</button>
            </div>
          </div>
        ))}
        {state.people.length > 0 && (
          <ul className="flex flex-col gap-2" aria-label={w.people}>
            {state.people.map((p) => {
              const id = sent[p.token];
              const answer = id ? state.sent[id] : undefined;
              return (
                <li key={p.token} className={box}>
                  <div className="flex items-center gap-2">
                    <span aria-hidden className={`w-2.5 h-2.5 rounded-full shrink-0 ${p.here ? 'bg-emerald-600' : 'border border-[var(--gs-muted)]'}`} />
                    <span className="font-semibold break-words min-w-0">{p.name}</span>
                    <span className="text-xs text-[var(--gs-muted)]">{p.here ? w.here : w.away}</span>
                    {side === 'host' && (
                      <button type="button" aria-label={w.forget(p.name)} title={w.forget(p.name)} className="ml-auto w-8 h-8 inline-flex items-center justify-center cursor-pointer text-[var(--gs-muted)] hover:text-[var(--gs-text)]" onClick={() => { forgetPartner(p.token); void act(session.refresh); }}>
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  {answer ? (
                    <p role="status" className="text-sm">{w[answer](p.name)}</p>
                  ) : (
                    sending && p.here && (
                      <button type="button" className={`${btnPrimary} self-start h-auto min-h-9 py-1.5 whitespace-normal text-left`} onClick={() => void act(async () => { const n = await session.send(p.token, sending.raw, sending.title); setSent((s) => ({ ...s, [p.token]: n })); })}>
                        {w.sendTo(sending.title, p.name)}
                      </button>
                    )
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {!sending && !state.incoming.length && <p className="text-xs text-[var(--gs-muted)]">{w.nothing}</p>}
        <p className="text-xs text-[var(--gs-muted)]">{w.keepOpen}</p>
      </>
    );
  else if (side === 'ask')
    body = (
      <div className="grid sm:grid-cols-2 gap-2">
        {([['host', w.wait, w.waitHint, Wifi], ['guest', w.join, w.joinHint, Laptop]] as const).map(([to, name, hint, Icon]) => (
          <button key={to} type="button" className={`${box} text-left cursor-pointer hover:bg-black/5 dark:hover:bg-white/8`} onClick={() => (to === 'host' ? void host() : setSide('guest'))}>
            <span className="flex items-center gap-2 font-semibold"><Icon className="w-4 h-4 shrink-0" /> {name}</span>
            <span className="text-xs text-[var(--gs-muted)]">{hint}</span>
          </button>
        ))}
      </div>
    );
  else if (side === 'guest')
    body = picked ? (
      <form className="flex flex-col gap-3" onSubmit={(e: FormEvent) => { e.preventDefault(); void join(picked, { code }); }}>
        <p className="font-semibold break-words">{picked.name}</p>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium">{w.code}</span>
          <input required autoFocus autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} placeholder="XXXX-XXXX-XXXX" value={code} onChange={(e) => { setCode(e.target.value); setError(''); }} className={`${inputCls} font-mono uppercase tracking-wider`} />
        </label>
        <p className="text-xs text-[var(--gs-muted)]">{w.joinHint}</p>
        <div className="flex justify-end gap-2">
          <button type="button" className={btnSecondary} onClick={() => { setPicked(null); setError(''); }}>{w.back}</button>
          <button type="submit" className={btnPrimary} disabled={busy || !code.trim()}>{busy ? w.connecting : w.connect}</button>
        </div>
      </form>
    ) : (
      <>
        {hosts === null ? (
          <p role="status">{w.searching}</p>
        ) : hosts.length ? (
          <ul className="flex flex-col gap-2" aria-label={w.found}>
            {hosts.map((h) => (
              <li key={h.ip} className={`${box} flex-row items-center`}>
                <span className="font-semibold min-w-0 break-words">{h.name}</span>
                <span className="text-xs text-[var(--gs-muted)]">{h.ip}</span>
                <button type="button" className={`${btnPrimary} ml-auto`} disabled={busy} onClick={() => choose(h)}>{busy ? w.connecting : w.connect}</button>
              </li>
            ))}
          </ul>
        ) : (
          <p>{w.none}</p>
        )}
        {hosts !== null && (
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); const ip = address.trim(); setPicked({ ip, id: ip, name: ip }); }}>
            <label className="flex flex-col gap-1 grow">
              <span className="text-xs font-medium">{w.manual}</span>
              <input inputMode="decimal" autoComplete="off" pattern="\s*\d{1,3}(\.\d{1,3}){3}\s*" placeholder="192.168.1.20" value={address} onChange={(e) => setAddress(e.target.value)} className={inputCls} />
            </label>
            <button type="submit" className={btnSecondary} disabled={!address.trim()}>{w.connect}</button>
            <button type="button" className={btnSecondary} onClick={() => void search()}>{w.again}</button>
          </form>
        )}
      </>
    );
  return (
    <ModalFrame title={w.title} subtitle={w.intro} onClose={onClose}>
      <div className="flex flex-col gap-3 text-sm">
        {waiting.length > 0 && (
          <section className="flex flex-col gap-2" aria-label={w.received}>
            <h3 className="text-xs font-medium">{w.received}</h3>
            {waiting.map((r) => (
              <div key={r.id} className={`${box} flex-row flex-wrap items-center`}>
                <span className="min-w-0 grow break-words">{w.arrived(r.from, r.title)}</span>
                <button type="button" className={btnPrimary} onClick={() => onReceive(r.raw, r.id)}>{w.open}</button>
                <button type="button" className={btnSecondary} onClick={() => { dropReceived(r.id); setWaiting(loadReceived()); }}>{w.discard}</button>
              </div>
            ))}
          </section>
        )}
        {body}
        {error && <p role="alert" className={problem}>{error}</p>}
      </div>
    </ModalFrame>
  );
}
