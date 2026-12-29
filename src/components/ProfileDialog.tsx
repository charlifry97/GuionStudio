// El perfil del escritor: crearlo la primera vez, cambiarlo, llevarlo a otro equipo o retirarlo.
import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Copy, Download } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { triggerDownload } from '../lib/exporters';
import { PROFILE_DICT } from '../lib/i18nProfile';
import { loadMyName } from '../lib/collaborators';
import { CONTACT, backupProfile, createProfile, penName, publishIfNeeded, restoreProfile, retireProfile, updateProfile, useMyself, useProfileState, type ProfileData } from '../lib/profile';
import { safeFileStem } from '../lib/parser';
import { showNumber } from '../lib/writerId';
import { useLinkErrors } from './LinkDialogs';
import { ModalFrame, btnPrimary, btnSecondary, inputCls } from './Modals';

const problem = 'text-xs font-medium text-red-700 dark:text-red-300';
const box = 'rounded-xl border border-[var(--gs-border)] p-3 flex flex-col gap-2';
const hint = 'text-xs text-[var(--gs-muted)]';
const TYPES: Partial<Record<keyof ProfileData, string>> = { email: 'email', phone: 'tel' };

const Tick = ({ on, set, label, note }: { on: boolean; set: (v: boolean) => void; label: string; note: string }) => (
  <label className="flex items-start gap-2 cursor-pointer">
    <input type="checkbox" className="mt-0.5" checked={on} onChange={(e) => set(e.target.checked)} />
    <span><span className="font-medium">{label}</span><span className={`block ${hint}`}>{note}</span></span>
  </label>
);

export function ProfileDialog({ first, onDevice, onClose }: { /** Pasar la firma entre dispositivos por la red local */ onDevice: () => void; /** Se ofrece sola al abrir el programa */ first?: boolean; onClose: () => void }) {
  const { t, lang } = useI18n();
  const p = PROFILE_DICT[lang];
  const own = useMyself();
  const state = useProfileState();
  const explain = useLinkErrors();
  const [data, setData] = useState<ProfileData>(() => own?.data ?? { name: loadMyName(), share: false, online: true });
  const [restoring, setRestoring] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [password, setPassword] = useState('');
  const [sure, setSure] = useState(false);
  const [file, setFile] = useState<{ name: string; raw: string } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const run = async (what: () => Promise<void>, why = (e: unknown) => p.failed(e instanceof Error ? e.message : '')) => {
    setBusy(true);
    setError('');
    setNote('');
    try {
      await what();
    } catch (e) {
      setError(why(e));
    }
    setBusy(false);
  };
  // Sin internet se puede crear igual: las llaves públicas se dejan en el buzón la próxima vez
  const publish = () => void publishIfNeeded().catch((e) => console.info('Número aún sin publicar:', e));
  const save = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const next = own ? await updateProfile(data) : await createProfile(data);
      setData(next.data);
      setNote(own ? p.saved : p.created);
      publish();
    });
  };
  const restore = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (!(await restoreProfile(file!.raw, password))) return setError(p.badBackup);
      setRestoring(false);
      setPassword('');
      setNote(p.restored);
      publish();
    });
  };

  const field = (key: keyof typeof p.fields, extra?: ReactNode) => (
    <label key={key} className="flex flex-col gap-1">
      <span className="text-xs font-medium">{p.fields[key]}{key === 'name' ? '' : ` · ${p.optional}`}</span>
      <input
        required={key === 'name'} type={TYPES[key] ?? 'text'} maxLength={key === 'name' || key === 'artistic' ? 80 : 200} autoFocus={key === 'name' && !own}
        value={data[key] ?? ''} onChange={(e) => setData({ ...data, [key]: e.target.value })} className={inputCls}
      />
      {extra}
    </label>
  );
  const passwordField = (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium">{p.password}</span>
      <input type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} className={inputCls} />
    </label>
  );
  const status = (
    <>
      {note && <p role="status" className="font-medium">{note}</p>}
      {error && <p role="alert" className={problem}>{error}</p>}
    </>
  );

  if (restoring)
    return (
      <ModalFrame title={p.restore} subtitle={p.restoreHint} onClose={onClose}>
        <form onSubmit={restore} className="flex flex-col gap-3.5 text-sm">
          {own && <p className={problem}>{p.restoreWarn}</p>}
          <div className="flex items-center gap-2">
            <button type="button" className={`${btnSecondary} shrink-0`} onClick={() => picker.current?.click()}>{p.chooseFile}</button>
            <span className={`${hint} min-w-0 break-all`}>{file?.name}</span>
            <input ref={picker} type="file" className="hidden" aria-label={p.chooseFile} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f && f.size < 1_000_000) void f.text().then((raw) => setFile({ name: f.name, raw })); }} />
          </div>
          {passwordField}
          {status}
          <div className="flex justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={() => { setRestoring(false); setError(''); }}>{p.back}</button>
            <button type="submit" className={btnPrimary} disabled={busy || !file || !password}>{p.doRestore}</button>
          </div>
        </form>
      </ModalFrame>
    );

  return (
    <ModalFrame title={p.title} subtitle={own ? undefined : p.intro} onClose={onClose}>
      <div className="flex flex-col gap-4 text-sm">
        {state === 'damaged' && <p role="alert" className={problem}>{p.damaged}</p>}
        {own && (
          <section className={box}>
            <h3 className="text-xs font-semibold">{p.number}</h3>
            <p className="font-mono text-base sm:text-lg font-semibold tracking-wide select-all break-words" data-writer-number>{showNumber(own.me.number)}</p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={btnSecondary} onClick={() => void navigator.clipboard.writeText(showNumber(own.me.number)).then(() => setCopied(true), () => undefined)}>
                <Copy className="w-3.5 h-3.5" /> <span aria-live="polite">{copied ? p.copied : p.copy}</span>
              </button>
              <span className={`${hint} flex-1 min-w-40`}>{p.numberHint}</span>
            </div>
          </section>
        )}
        {status}
        <form onSubmit={save} className="flex flex-col gap-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            {field('name')}
            {field('artistic', <span className={hint}>{p.artisticHint}</span>)}
            {CONTACT.map((k) => field(k))}
          </div>
          <Tick on={data.online} set={(online) => setData({ ...data, online })} label={p.online} note={p.onlineHint} />
          <Tick on={data.share} set={(share) => setData({ ...data, share })} label={p.share} note={p.shareHint} />
          <p className={hint}>{p.private}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={btnSecondary} onClick={onClose}>{own ? p.close : first ? p.later : t.common.cancel}</button>
            <button type="submit" className={btnPrimary} disabled={busy || !data.name.trim()}>{own ? p.save : busy ? p.creating : p.create}</button>
          </div>
        </form>
        {!own && (
          <div className="flex flex-wrap gap-2 pt-3 border-t border-[var(--gs-border)]">
            <button type="button" className={btnSecondary} onClick={onDevice}>{p.have}</button>
            <button type="button" className={btnSecondary} onClick={() => setRestoring(true)}>{p.restore}</button>
          </div>
        )}
        {own && (
          <section className={box}>
            <h3 className="text-xs font-semibold">{p.device.title}</h3>
            <p className={hint}>{p.device.lanHint}</p>
            <button type="button" className={`${btnSecondary} self-start`} onClick={onDevice}>{p.device.menu}</button>
          </section>
        )}
        {own && (
          <section className={box}>
            <h3 className="text-xs font-semibold">{p.backup}</h3>
            <p className={hint}>{p.backupHint}</p>
            {passwordField}
            <p className={hint}>{p.passwordRule}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnPrimary} disabled={busy || password.trim().length < 10} onClick={() => void run(async () => triggerDownload(await backupProfile(password), `${safeFileStem(p.backupFile(penName(own.data)))}.guionperfil`, 'application/octet-stream'))}>
                <Download className="w-3.5 h-3.5" /> {p.makeBackup}
              </button>
              <button type="button" className={btnSecondary} onClick={() => { setRestoring(true); setPassword(''); setNote(''); }}>{p.restore}</button>
            </div>
          </section>
        )}
        {own && (
          <details>
            <summary className="cursor-pointer text-xs font-semibold">{p.retire}</summary>
            <div className="flex flex-col items-start gap-2 mt-2">
              <p className={hint}>{p.retireHint}</p>
              {sure && <p className={problem}>{p.retireSure}</p>}
              <button type="button" className={btnSecondary} disabled={busy} onClick={() => (sure ? void run(async () => { await retireProfile(); setSure(false); setNote(p.retired); }, explain) : setSure(true))}>{sure ? p.doRetire : p.retire}</button>
            </div>
          </details>
        )}
      </div>
    </ModalFrame>
  );
}
