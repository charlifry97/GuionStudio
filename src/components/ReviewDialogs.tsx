// Empaquetar, desempaquetar y devolver: el guion viaja en un archivo por el medio que cada uno use.
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { FileDown, Hash, Link2, Mail, MessageCircle, Share2, Wifi, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { androidLan, canMobileShare, isMobileApp, mobileShare } from '../lib/androidBridge';
import { contactLink, forgetCollaborator, loadCollaborators, loadMyName, rememberCollaborator, saveMyName } from '../lib/collaborators';
import { readComments } from '../lib/comments';
import { createDocFromProject } from '../lib/documents';
import { triggerDownload } from '../lib/exporters';
import { folderRequest, foldersBridge, toBase64, type FolderReply } from '../lib/folderBridge';
import { PROFILE_DICT } from '../lib/i18nProfile';
import { REVIEW_DICT } from '../lib/i18nReview';
import { sendToNumber } from '../lib/inbox';
import { signOwn, useMyself } from '../lib/profile';
import { withSender } from '../lib/received';
import { normalNumber, showNumber } from '../lib/writerId';
import { impostor, knownWriter, rememberWriter } from '../lib/writersBook';
import { safeFileStem } from '../lib/parser';
import {
  PACK_EXT, adoptReturn, importReturn, placesFor, makePack, makeReturn, ownChanges, readPack, reviewingOf, type Include, type Pack, type ReturnPack, type SendPack,
} from '../lib/review';
import { openWithPassword, sealWithPassword, type Sealed } from '../lib/seal';
import type { ProjectDocument } from '../types/guion';
import { createLink, mailbox, returnByLink, type OpenLink, type SentLink } from '../lib/mailbox';
import { LinkStep, useLinkErrors } from './LinkDialogs';
import type { ToSend } from './WifiDialog';
import { ModalFrame, btnPrimary, btnSecondary, inputCls } from './Modals';

const useReviewText = () => {
  const { t, lang } = useI18n();
  return { t, r: REVIEW_DICT[lang], p: PROFILE_DICT[lang] };
};

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="flex flex-col gap-1">
    <span className="text-xs font-medium">{label}</span>
    {children}
  </label>
);
const problem = 'text-xs font-medium text-red-700 dark:text-red-300';

/** Solo la aplicación instalada puede hablar con otro equipo */
export const canWifi = () => Boolean(isMobileApp() ? androidLan() : foldersBridge());
/** Qué botón de enviar se ha pulsado: '' es el archivo */
const wayOf = (e: FormEvent) => ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value ?? '';

interface Sent {
  file: string;
  raw: string;
  /** Se ha abierto la carpeta donde está */
  shown: boolean;
}

const lock = async (plain: string, password: string) => JSON.stringify({ application: 'GuionStudio', pack: 1, sealed: await sealWithPassword(plain, password) });
/** Guarda el paquete: en el ordenador, junto a la Carpeta madre; si no, como una descarga */
async function deliver(pack: Pack, project: string, stem: string, password: string): Promise<Sent> {
  const plain = JSON.stringify(await signOwn(pack));
  const raw = password ? await lock(plain, password) : plain;
  const name = `${safeFileStem(stem) || 'Guion'}.${PACK_EXT}`;
  if (foldersBridge() && !isMobileApp()) {
    const { saved } = await folderRequest(project, 'send-file', { name, data: toBase64(new TextEncoder().encode(raw)) });
    return { file: saved ?? name, raw, shown: true };
  }
  triggerDownload(raw, name, 'application/octet-stream');
  return { file: name, raw, shown: false };
}

function SentStep({ sent, contact, subject, onClose }: { sent: Sent; contact: string; subject: string; onClose: () => void }) {
  const { r } = useReviewText();
  const link = contactLink(contact, subject, r.mailBody(sent.file));
  const file = useMemo(() => new File([sent.raw], sent.file, { type: 'application/octet-stream' }), [sent]);
  const canShare = canMobileShare() || Boolean(navigator.canShare?.({ files: [file] }));
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p role="status" className="font-medium break-words">{r.saved(sent.file)}</p>
      <p>{sent.shown ? r.dragIt : r.attachIt}</p>
      <div className="flex flex-wrap justify-end gap-2">
        {canShare && (
          <button type="button" className={btnSecondary} onClick={() => void (canMobileShare() ? mobileShare(file, sent.file) : navigator.share({ files: [file] })).catch(() => undefined)}>
            <Share2 className="w-3.5 h-3.5" /> {r.share}
          </button>
        )}
        {link && (
          <a href={link.url} target="_blank" rel="noreferrer" className={btnSecondary}>
            {link.kind === 'mail' ? <Mail className="w-3.5 h-3.5" /> : <MessageCircle className="w-3.5 h-3.5" />} {link.kind === 'mail' ? r.mail : r.whatsapp}
          </a>
        )}
        <button type="button" className={btnPrimary} onClick={onClose}>{r.close}</button>
      </div>
    </div>
  );
}

const fold = 'cursor-pointer select-none w-fit text-xs font-semibold text-[var(--gs-muted)] hover:text-[var(--gs-text)]';

/** Un botón principal (el camino más directo que haya) y, plegadas, las demás formas de mandarlo */
function Buttons({ onClose, action, busy, disabled, wifi, link, number }: { onClose: () => void; action: string; busy?: boolean; disabled?: boolean; wifi?: boolean; link?: string; /** Enviar al número de escritor: lo más directo cuando se puede */ number?: string }) {
  const { t, r } = useReviewText();
  const ways = [
    ...(number ? [{ value: 'number', label: number, Icon: Hash }] : []),
    ...(link ? [{ value: 'link', label: link, Icon: Link2 }] : []),
    { value: '', label: action, Icon: FileDown },
    ...(wifi && canWifi() ? [{ value: 'wifi', label: r.wifi.send, Icon: Wifi }] : []),
  ];
  const way = ({ value, label, Icon }: (typeof ways)[number], main: boolean) => (
    <button key={value} type="submit" value={value} className={main ? btnPrimary : btnSecondary} disabled={busy || disabled}><Icon className="w-3.5 h-3.5" /> {label}</button>
  );
  return (
    <div className="mt-1 pt-3 border-t border-[var(--gs-border)] flex flex-col gap-3">
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onClose} className={btnSecondary}>{t.common.cancel}</button>
        {way(ways[0], true)}
      </div>
      {ways.length > 1 && (
        <details>
          <summary className={fold}>{r.otherWays}</summary>
          <div className="mt-2 flex flex-wrap gap-2">{ways.slice(1).map((w) => way(w, false))}</div>
          <p className="mt-2 text-xs text-[var(--gs-muted)]">{r.service}</p>
        </details>
      )}
    </div>
  );
}

function DirectStep({ to, onClose }: { to: string; onClose: () => void }) {
  const { r, p } = useReviewText();
  return (
    <div className="flex flex-col gap-3 text-sm">
      <p role="status" className="font-medium">{p.sent(to || r.someone)}</p>
      <p>{p.sentHint}</p>
      <button type="button" className={`${btnPrimary} self-end`} onClick={onClose}>{r.close}</button>
    </div>
  );
}
/** Quién firma el paquete que se va a abrir */
function SenderLine({ pack }: { pack: Pack }) {
  const { p } = useReviewText();
  if (pack.tampered) return <p role="alert" className={problem}>{p.tampered}</p>;
  if (!pack.by) return null;
  const fake = impostor(pack.by);
  return (
    <div className="text-xs">
      <p className="text-[var(--gs-muted)] break-words">{p.signedBy(pack.by.name, showNumber(pack.by.number))} · {knownWriter(pack.by.number)?.confirmed ? p.confirmed : p.unconfirmed}</p>
      {fake && <p role="alert" className={problem}>{p.impostor(fake.name)}</p>}
    </div>
  );
}

export function PackDialog({ doc, onWifi, onClose }: { doc: ProjectDocument; onWifi: (what: ToSend, me: string) => void; onClose: () => void }) {
  const { r, p } = useReviewText();
  const own = useMyself();
  const explain = useLinkErrors();
  const [direct, setDirect] = useState('');
  const [link, setLink] = useState<SentLink | null>(null);
  const [people, setPeople] = useState(loadCollaborators);
  const [to, setTo] = useState(people[0]?.name ?? '');
  const [role, setRole] = useState(people[0]?.role ?? '');
  const [contact, setContact] = useState(people[0]?.contact ?? '');
  const [typed, setTyped] = useState(people[0]?.number ? showNumber(people[0].number) : '');
  const number = normalNumber(typed);
  const wrong = !typed.trim() ? '' : !number ? p.badNumber : number === own?.me.number ? p.ownNumber : !own ? p.needProfile : '';
  const [from, setFrom] = useState(() => loadMyName() || doc.metadata.guionista || '');
  /** El nombre solo se pregunta si aún no se sabe */
  const [askName] = useState(!from.trim());
  const [mode, setMode] = useState<'comment' | 'edit'>('comment');
  const [include, setInclude] = useState<Include>({ story: true, people: true, cards: false, comments: false });
  const [message, setMessage] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState<Sent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const way = wayOf(e);
    setBusy(true);
    setError('');
    try {
      saveMyName(from);
      const pack = makePack(doc, { from: from.trim(), to: to.trim(), mode, message: message.trim(), include });
      const person = { name: to, role, contact, ...(number ? { number } : {}) };
      if (way === 'number') {
        await sendToNumber(number!, JSON.stringify(await signOwn(pack)));
        rememberWriter({ number: number!, name: knownWriter(number!)?.name || to.trim() });
        setDirect(to.trim());
      } else if (way === 'wifi') {
        rememberCollaborator(person);
        return onWifi({ raw: JSON.stringify(await signOwn(pack)), title: doc.projectTitle }, from.trim());
      }
      else if (way === 'link') {
        const raw = JSON.stringify(await signOwn(pack));
        setLink(await createLink({ raw: password ? await lock(raw, password) : raw, title: doc.projectTitle, to: to.trim() }));
      } else setSent(await deliver(pack, doc.projectTitle, [doc.projectTitle, to.trim()].filter(Boolean).join(' - '), password));
      rememberCollaborator(person);
    } catch (error) {
      setError(way === 'link' || way === 'number' ? explain(error) : `${r.failed} ${error instanceof Error ? error.message : ''}`);
    }
    setBusy(false);
  };

  return (
    <ModalFrame title={r.packTitle} subtitle={sent || link || direct ? undefined : r.packIntro} onClose={onClose}>
      {direct ? (
        <DirectStep to={direct} onClose={onClose} />
      ) : link ? (
        <LinkStep link={link} contact={contact} onClose={onClose} />
      ) : sent ? (
        <SentStep sent={sent} contact={contact} subject={r.mailSubject(doc.projectTitle)} onClose={onClose} />
      ) : (
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3.5 text-sm">
          {people.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {people.slice(0, 8).map((p) => (
                <li key={p.name} className={`inline-flex items-center rounded-lg border border-[var(--gs-border)] ${p.name === to ? 'bg-black/12 dark:bg-white/16 font-semibold' : ''}`}>
                  <button type="button" aria-pressed={p.name === to} className="h-8 pl-2.5 text-xs cursor-pointer max-w-48 truncate" onClick={() => { setTo(p.name); setRole(p.role ?? ''); setContact(p.contact ?? ''); setTyped(p.number ? showNumber(p.number) : ''); }}>
                    {p.name}{p.role ? ` · ${p.role}` : ''}
                  </button>
                  <button type="button" aria-label={r.forget(p.name)} title={r.forget(p.name)} className="w-7 h-8 inline-flex items-center justify-center cursor-pointer text-[var(--gs-muted)] hover:text-[var(--gs-text)]" onClick={() => setPeople(forgetCollaborator(p.name))}>
                    <X className="w-3 h-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={r.to}><input required maxLength={80} value={to} placeholder={r.toHint} onChange={(e) => setTo(e.target.value)} className={inputCls} /></Field>
            <Field label={`${p.toNumber} · ${r.optional}`}>
              <input inputMode="text" autoComplete="off" spellCheck={false} maxLength={40} placeholder={p.toNumberHint} value={typed} onChange={(e) => setTyped(e.target.value)} className={`${inputCls} font-mono`} />
              {wrong && <span className="text-xs text-[var(--gs-muted)]">{wrong}</span>}
            </Field>
            {askName && <Field label={r.yourName}><input required maxLength={80} value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></Field>}
          </div>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-xs font-medium mb-1">{r.may}</legend>
            {(['comment', 'edit'] as const).map((m) => (
              <label key={m} className="flex items-center gap-2 cursor-pointer">
                <input type="radio" name="gs-pack-mode" checked={mode === m} onChange={() => setMode(m)} /> {m === 'comment' ? r.mayComment : r.mayEdit}
              </label>
            ))}
          </fieldset>
          <details>
            <summary className={fold}>{r.more}</summary>
            <div className="mt-3 flex flex-col gap-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label={`${r.role} · ${r.optional}`}><input maxLength={80} value={role} onChange={(e) => setRole(e.target.value)} className={inputCls} /></Field>
            <Field label={`${r.contact} · ${r.optional}`}><input maxLength={120} value={contact} onChange={(e) => setContact(e.target.value)} className={inputCls} /></Field>
            {!askName && <Field label={r.yourName}><input maxLength={80} value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls} /></Field>}
          </div>
          <fieldset className="flex flex-col gap-1.5">
            <legend className="text-xs font-medium mb-1">{r.include}</legend>
            <div className="grid sm:grid-cols-2 gap-1.5">
              {(Object.keys(include) as (keyof Include)[]).map((k) => (
                <label key={k} className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={include[k]} onChange={(e) => setInclude({ ...include, [k]: e.target.checked })} /> {r.parts[k]}
                </label>
              ))}
            </div>
            <p className="text-xs text-[var(--gs-muted)]">{r.noMedia}</p>
          </fieldset>
          <Field label={`${r.message} · ${r.optional}`}>
            <textarea rows={2} maxLength={5000} value={message} onChange={(e) => setMessage(e.target.value)} className={`${inputCls} h-auto py-2 resize-y`} />
          </Field>
          <Field label={`${r.password} · ${r.optional}`}>
            <input type="text" autoComplete="off" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
          </Field>
          {password && <p className="text-xs text-[var(--gs-muted)]">{r.passwordHint}</p>}
            </div>
          </details>
          {error && <p role="alert" className={problem}>{error}</p>}
          <Buttons onClose={onClose} action={r.saveFile} wifi link={mailbox() ? r.link.create : undefined} number={number && !wrong && mailbox() ? p.send : undefined} busy={busy} disabled={!to.trim() || !from.trim()} />
        </form>
      )}
    </ModalFrame>
  );
}

export function ReturnDialog({ doc, onSign, onWifi, via, onClose }: { doc: ProjectDocument; /** Llegó por un enlace: se puede devolver por él */ via?: OpenLink | null; onWifi: (what: ToSend, me: string) => void; onSign: (name: string) => ProjectDocument; onClose: () => void }) {
  const { r, p } = useReviewText();
  const own = useMyself();
  const reviewing = reviewingOf(doc)!;
  /** Quien lo mandó tiene número: se le devuelve directamente */
  const by = own && mailbox() && reviewing.by?.number !== own.me.number ? reviewing.by : undefined;
  const [direct, setDirect] = useState('');
  const explain = useLinkErrors();
  const [back, setBack] = useState(false);
  /** Enlace nuevo con la revisión: el guion no llegó por uno, o ya no existe */
  const [made, setMade] = useState<SentLink | null>(null);
  const [me, setMe] = useState(reviewing.me);
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState<Sent | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [comments, changes] = useMemo(() => {
    const known = new Set(reviewing.sent);
    const own = Object.entries(readComments(doc)).reduce((n, [id, c]) => n + (known.has(id) ? Object.values(c.replies ?? {}).filter((x) => x.at > reviewing.at && x.by === reviewing.me).length : 1), 0);
    return [own, ownChanges(doc).length];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);
  const title = reviewing.base.title;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const way = wayOf(e);
    setBusy(true);
    setError('');
    try {
      saveMyName(me);
      const pack = makeReturn(onSign(me.trim()));
      if (way === 'number') {
        await sendToNumber(by!.number, JSON.stringify(await signOwn(pack)));
        setBusy(false);
        return setDirect(by!.name);
      }
      if (way === 'link') {
        const raw = JSON.stringify(await signOwn(pack));
        // Por el enlace original ya va cerrado con su llave: la contraseña solo hace falta en uno nuevo
        const link = await returnByLink(via ?? null, { raw: password ? await lock(raw, password) : raw, title, to: reviewing.from });
        setBusy(false);
        return link ? setMade(link) : setBack(true);
      }
      if (way === 'wifi') return onWifi({ raw: JSON.stringify(await signOwn(pack)), title }, me.trim());
      setSent(await deliver(pack, doc.projectTitle, r.backFile(title, me.trim()), password));
    } catch (error) {
      setError(way === 'link' || way === 'number' ? explain(error) : `${r.failed} ${error instanceof Error ? error.message : ''}`);
    }
    setBusy(false);
  };

  return (
    <ModalFrame title={r.returnTitle} subtitle={sent || back || made || direct ? undefined : via ? `${r.reviewingOf(reviewing.from)} · ${r.mine(comments, changes)}` : r.returnIntro(reviewing.from, comments, changes)} onClose={onClose}>
      {direct ? (
        <DirectStep to={direct} onClose={onClose} />
      ) : made ? (
        <LinkStep link={made} contact="" back onClose={onClose} />
      ) : back ? (
        <div className="flex flex-col gap-3 text-sm">
          <p role="status" className="font-medium">{r.link.sentBack(reviewing.from)}</p>
          <p>{r.link.sentBackHint}</p>
          <button type="button" className={`${btnPrimary} self-end`} onClick={onClose}>{r.close}</button>
        </div>
      ) : sent ? (
        <SentStep sent={sent} contact="" subject={r.backSubject(title)} onClose={onClose} />
      ) : !comments && !changes ? (
        <p className="text-sm">{r.nothingYet}</p>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3.5 text-sm">
          <Field label={r.yourName}><input required maxLength={80} value={me} onChange={(e) => setMe(e.target.value)} className={inputCls} /></Field>
          <Field label={`${r.password} · ${r.optional}`}>
            <input type="text" autoComplete="off" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
          </Field>
          {password && <p className="text-xs text-[var(--gs-muted)]">{r.passwordHint}</p>}
          {error && <p role="alert" className={problem}>{error}</p>}
          <Buttons onClose={onClose} action={r.saveFile} wifi link={via ? r.link.sendBack : mailbox() ? r.link.newBack : undefined} number={by ? p.giveBack(by.name || r.someone) : undefined} busy={busy} disabled={!me.trim()} />
        </form>
      )}
    </ModalFrame>
  );
}

/** En el ordenador, la carpeta de los guiones recibidos: se ve, se cambia y queda para la próxima vez */
export const canChoosePlace = () => Boolean(foldersBridge()) && !isMobileApp();
export function ReceivedPlace() {
  const { r } = useReviewText();
  const [place, setPlace] = useState<FolderReply | null>(null);
  const ask = (action: string) => folderRequest('', action).then(setPlace).catch(() => undefined);
  useEffect(() => {
    if (canChoosePlace()) void ask('received-place');
  }, []);
  if (!place) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-medium">{r.place.label}</span>
      <div className="flex items-center gap-2">
        <span className="flex-1 min-w-0 text-xs text-[var(--gs-muted)] break-all">{place.root}</span>
        <button type="button" className={`${btnSecondary} shrink-0`} onClick={() => void ask('received-choose')}>{r.place.choose}</button>
      </div>
      {place.notice && <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-300">{place.notice}</p>}
    </div>
  );
}

export const COPY = 'copy';
export function UnpackDialog({
  raw,
  find,
  onOpen,
  onImport,
  onClose,
}: {
  raw: string;
  /** Los proyectos de este equipo a los que puede pertenecer lo que vuelve */
  find: (pack: ReturnPack) => ReturnType<typeof placesFor> | null;
  onOpen: (pack: SendPack, me: string) => void;
  /** `place`: el proyecto elegido, o COPY para abrirlo como se envió */
  onImport: (pack: ReturnPack, place: string) => void;
  onClose: () => void;
}) {
  const { r } = useReviewText();
  const outer = useMemo(() => readPack(raw), [raw]);
  const [opened, setOpened] = useState<Pack | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [typed, setMe] = useState<string | null>(null);
  const locked = outer && 'locked' in outer ? outer.locked : null;
  const [checked, setChecked] = useState<Pack | null>(null);
  const plain = opened ?? (outer && !('locked' in outer) ? outer : null);
  const pack = checked ?? plain;
  useEffect(() => {
    if (outer && !('locked' in outer)) void withSender(outer as Pack, raw).then(setChecked);
  }, [outer, raw]);
  const me = typed ?? loadMyName(pack?.kind === 'send' ? pack.to : '');
  const found = useMemo(() => (pack?.kind === 'return' ? find(pack) : null), [pack]); // eslint-disable-line react-hooks/exhaustive-deps
  const [picked, setPicked] = useState<string | null>(null);
  const [listing, setListing] = useState(false);
  const place = picked ?? (found && !found.places.length ? COPY : found?.pick) ?? '';
  const brings = useMemo(() => {
    if (pack?.kind !== 'return') return null;
    // Sin elegir todavía se cuenta lo que trae respecto a lo que se envió
    const doc = found?.places.find((p) => p.key === place)?.doc ?? createDocFromProject(pack.base);
    return importReturn(adoptReturn(doc, pack), pack);
  }, [found, place, pack]);

  const unlock = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const text = await openWithPassword(locked as Sealed, password);
    const inside = text === null ? null : readPack(text);
    if (inside && !('locked' in inside)) setOpened(await withSender(inside as Pack, text!));
    else setError(text === null ? r.badPassword : r.notPack);
    setBusy(false);
  };

  let body: ReactNode;
  if (pack?.kind === 'send')
    body = (
      <form
        className="flex flex-col gap-3.5 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          saveMyName(me);
          onOpen(pack, me.trim());
        }}
      >
        <p>{r.sentBy(pack.from)}</p>
        <SenderLine pack={pack} />
        <p className="text-base font-semibold break-words">{pack.project.title}</p>
        {pack.message && <p className="whitespace-pre-wrap break-words">«{pack.message}»</p>}
        <p className="text-xs text-[var(--gs-muted)]">{pack.mode === 'edit' ? r.canEdit : r.canComment}</p>
        <Field label={r.yourName}><input required autoFocus maxLength={80} value={me} onChange={(e) => setMe(e.target.value)} className={inputCls} /></Field>
        <ReceivedPlace />
        <Buttons onClose={onClose} action={r.openReview} disabled={!me.trim()} />
      </form>
    );
  else if (pack && found) {
    const news = Boolean(brings && brings.comments + brings.changes);
    body = (
      <form
        className="flex flex-col gap-3 text-sm"
        onSubmit={(e) => {
          e.preventDefault();
          onImport(pack, place);
        }}
      >
        <p>{r.returnedBy(pack.me)}</p>
        <SenderLine pack={pack} />
        <p className="text-base font-semibold break-words">{pack.base.title}</p>
        <p className="font-medium">{news ? r.brings(brings!.comments, brings!.changes) : r.back.seen}</p>
        {!found.sure && found.twin && !listing && (
          <p className="text-xs text-[var(--gs-muted)]">
            {r.back.match} <button type="button" className="underline cursor-pointer" onClick={() => setListing(true)}>{r.back.other}</button>
          </p>
        )}
        {!found.sure && (!found.twin || listing) && (
          <fieldset className="flex flex-col gap-1">
            <legend className="text-xs font-semibold">{r.back.which}</legend>
            <p className="text-xs text-[var(--gs-muted)] mb-1">{r.back.whichHint}</p>
            <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
              {[...found.places.map((p) => ({ key: p.key, name: p.doc.projectTitle, detail: p.detail })), { key: COPY, name: r.back.copy, detail: r.back.copyHint }].map((p) => (
                <label key={p.key} className="flex items-start gap-2 rounded-lg border border-[var(--gs-border)] px-3 py-2 cursor-pointer">
                  <input type="radio" name="gs-return-place" className="mt-1" checked={place === p.key} onChange={() => setPicked(p.key)} />
                  <span className="min-w-0 break-words"><span className="font-medium">{p.name}</span> <span className="block text-xs text-[var(--gs-muted)]">{p.detail}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {news && (
          <section className="rounded-xl bg-black/5 dark:bg-white/8 p-3">
            <h3 className="text-xs font-semibold mb-1">{r.back.todo}</h3>
            <ol className="list-decimal pl-5 flex flex-col gap-0.5">{r.back.steps(brings!.changes > 0).map((x) => <li key={x}>{x}</li>)}</ol>
            <p className="mt-1.5 text-xs text-[var(--gs-muted)]">{r.back.safe}</p>
          </section>
        )}
        <Buttons onClose={onClose} action={news ? r.bringIn : r.back.go} disabled={!place} />
      </form>
    );
  } else if (pack) body = <p className="text-sm">{r.back.appOnly}</p>;
  else if (locked && locked !== 'newer')
    body = (
      <form onSubmit={(e) => void unlock(e)} className="flex flex-col gap-3.5 text-sm">
        <p>{r.askPassword}</p>
        <Field label={r.password}>
          <input required autoFocus type="text" autoComplete="off" spellCheck={false} value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} className={inputCls} />
        </Field>
        {error && <p role="alert" className={problem}>{error}</p>}
        <Buttons onClose={onClose} action={r.open} busy={busy} disabled={!password} />
      </form>
    );
  else body = <p className="text-sm">{locked === 'newer' ? r.newer : r.notPack}</p>;
  return <ModalFrame title={pack?.kind === 'return' ? r.back.title : r.openTitle} onClose={onClose}>{body}</ModalFrame>;
}
