// Página de revisión: para quien recibe un guion y no tiene GuionStudio. Todo se lee en su navegador.
import { StrictMode, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import '../mobile.css';
import { useLinkErrors } from '../components/LinkDialogs';
import { btnPrimary, btnSecondary } from '../components/Modals';
import { ReturnDialog, UnpackDialog } from '../components/ReviewDialogs';
import { ReviewView } from '../components/ReviewView';
import { ToastHost } from '../components/ToastHost';
import type { Notify } from '../components/CharacterBox';
import { I18nProvider, useI18n } from '../contexts/I18nContext';
import { PAPER_PRESETS } from '../lib/constants';
import { installDeviceClass } from '../lib/device';
import { createDocFromProject } from '../lib/documents';
import { REVIEW_DICT } from '../lib/i18nReview';
import { fetchPack, openedLink, parseLink, rememberOpened, type OpenLink } from '../lib/mailbox';
import { openPack, reviewingOf, signReview, type SendPack } from '../lib/review';
import { loadUILanguage, serializeProject } from '../lib/storage';
import type { GuionProjectFile, ProjectDocument, ToastMessage, UILanguage } from '../types/guion';

const KEEP = 'guionstudio.review.';
const LAST = 'guionstudio.review.last';
function saved(id: string): ProjectDocument | null {
  try {
    const raw = localStorage.getItem(KEEP + id);
    const doc = raw ? createDocFromProject(JSON.parse(raw) as GuionProjectFile) : null;
    return doc && reviewingOf(doc) ? doc : null;
  } catch {
    return null;
  }
}
const last = () => {
  try {
    return saved(localStorage.getItem(LAST) ?? '');
  } catch {
    return null;
  }
};

function Page() {
  const { lang } = useI18n();
  const r = REVIEW_DICT[lang];
  const p = r.page;
  const explain = useLinkErrors();
  const [doc, setDoc] = useState<ProjectDocument | null>(null);
  const [incoming, setIncoming] = useState<{ raw: string; link?: OpenLink } | null>(null);
  const [state, setState] = useState<'idle' | 'opening'>('idle');
  const [error, setError] = useState('');
  const [giving, setGiving] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [kept, setKept] = useState(true);
  const [before] = useState(last);
  const picker = useRef<HTMLInputElement>(null);

  const notify: Notify = useCallback((message, opts) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((all) => [...all.slice(-2), { id, message, duration: 3800, ...opts }]);
    window.setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), opts?.duration ?? 3800);
  }, []);

  const follow = useCallback(async () => {
    if (!window.location.hash) return;
    const link = parseLink(window.location.hash);
    setError('');
    setState('opening');
    try {
      if (!link) throw new Error('bad-link');
      setIncoming({ raw: await fetchPack(link), link });
    } catch (e) {
      setError(explain(e));
    }
    setState('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    void follow();
    const again = () => void follow();
    window.addEventListener('hashchange', again);
    return () => window.removeEventListener('hashchange', again);
  }, [follow]);

  // Se guarda enseguida: en el móvil, el navegador puede cerrar la página sin avisar
  useEffect(() => {
    const id = doc && reviewingOf(doc)?.id;
    if (!doc || !id) return;
    try {
      localStorage.setItem(KEEP + id, JSON.stringify(serializeProject(doc)));
      localStorage.setItem(LAST, id);
      setKept(true);
    } catch {
      setKept(false);
    }
  }, [doc]);
  useEffect(() => {
    if (kept) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [kept]);

  const start = (pack: SendPack, me: string) => {
    try {
      if (incoming?.link) rememberOpened(pack.id, incoming.link);
    } catch {
      // Sin sitio: se podrá devolver como archivo
    }
    setIncoming(null);
    setDoc(saved(pack.id) ?? openPack(pack, me));
  };
  const reviewing = doc && reviewingOf(doc);

  return (
    <div className="gs-ambient-bg h-dvh flex flex-col text-[var(--gs-text)]">
      {doc && reviewing ? (
        <>
          <header className="px-4 py-2.5 border-b border-[var(--gs-border)] flex flex-wrap items-baseline gap-x-3">
            <h1 className="font-semibold break-words min-w-0">{reviewing.base.title}</h1>
            <p className={`text-xs ${kept ? 'text-[var(--gs-muted)]' : 'font-medium text-red-700 dark:text-red-300'}`} role={kept ? undefined : 'alert'}>{kept ? p.kept : p.notKept}</p>
          </header>
          <div className="flex-1 min-h-0 flex flex-col">
            <ReviewView
              doc={doc}
              me={reviewing.me}
              paper={PAPER_PRESETS.Marfil}
              onUpdate={(change) => setDoc((d) => (d ? change(d) : d))}
              notify={notify}
              actions={<button type="button" className={btnPrimary} onClick={() => setGiving(true)}>{r.giveBack}</button>}
            />
          </div>
        </>
      ) : (
        <main className="m-auto max-w-md p-6 flex flex-col gap-4 text-sm">
          <h1 className="text-xl font-semibold">{p.title}</h1>
          {state === 'opening' ? (
            <div role="status">
              <p className="font-medium">{p.opening}</p>
              <p className="text-[var(--gs-muted)] mt-1">{p.wait}</p>
            </div>
          ) : (
            <>
              {error ? <p role="alert" className="font-medium text-red-700 dark:text-red-300">{error}</p> : <p>{p.intro}</p>}
              {before && (
                <button type="button" className={`${btnPrimary} self-start h-auto min-h-9 py-2 whitespace-normal text-left`} onClick={() => setDoc(before)}>
                  {p.resume}: {reviewingOf(before)!.base.title}
                </button>
              )}
              <button type="button" className={`${before ? btnSecondary : btnPrimary} self-start`} onClick={() => picker.current?.click()}>{p.choose}</button>
              {/* Sin filtro de tipo: algunos móviles no dejarían elegir el archivo recibido por WhatsApp */}
              <input
                ref={picker}
                type="file"
                hidden
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void file.text().then((raw) => setIncoming({ raw }));
                }}
              />
            </>
          )}
        </main>
      )}
      {incoming && <UnpackDialog raw={incoming.raw} find={() => null} onOpen={start} onImport={() => undefined} onClose={() => setIncoming(null)} />}
      {giving && doc && reviewing && (
        <ReturnDialog
          doc={doc}
          via={openedLink(reviewing.id)}
          onSign={(name) => {
            setDoc((d) => (d ? signReview(d, name) : d));
            return signReview(doc, name);
          }}
          onWifi={() => undefined}
          onClose={() => setGiving(false)}
        />
      )}
      <ToastHost toasts={toasts} onDismiss={(id) => setToasts((all) => all.filter((t) => t.id !== id))} />
    </div>
  );
}

function Root() {
  const [lang, setLang] = useState<UILanguage>(() => loadUILanguage());
  return (
    <I18nProvider lang={lang} setLang={setLang}>
      <Page />
    </I18nProvider>
  );
}

installDeviceClass();
const night = window.matchMedia('(prefers-color-scheme: dark)');
const dress = () => document.documentElement.classList.toggle('dark', night.matches);
dress();
night.addEventListener('change', dress);
createRoot(document.getElementById('root')!).render(<StrictMode><Root /></StrictMode>);
