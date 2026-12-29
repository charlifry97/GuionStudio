// «Copias de seguridad»: lo que se ha guardado aparte de este proyecto, para abrirlo o borrarlo.
import { useEffect, useState } from 'react';
import { useI18n } from '../contexts/I18nContext';
import { deleteBackup, listAllBackups, readBackup, type Backup, type BackupInfo } from '../lib/backups';
import { ModalFrame, btnSecondary } from './Modals';

export function when(at: number, lang: string): string {
  const date = new Date(at);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(date) - midnight(new Date())) / 86_400_000);
  const time = new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(date);
  const day =
    days === 0 || days === -1
      ? new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(days, 'day')
      : new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(date);
  return `${day}, ${time}`;
}

function weight(bytes: number, lang: string): string {
  const mb = bytes >= 1024 * 1024;
  return new Intl.NumberFormat(lang, {
    style: 'unit',
    unit: mb ? 'megabyte' : 'kilobyte',
    maximumFractionDigits: mb ? 1 : 0,
  }).format(mb ? bytes / 1024 / 1024 : Math.max(1, bytes / 1024));
}

export function BackupsDialog({
  titles,
  onOpen,
  onClose,
}: {
  /** El título actual y los anteriores: cada uno tiene su carpeta de copias */
  titles: string[];
  onOpen: (backup: Backup) => void;
  onClose: () => void;
}) {
  const { t, lang } = useI18n();
  const title = titles[0];
  const [list, setList] = useState<(BackupInfo & { title: string })[] | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  /** Ejecuta una acción y deja el fallo a la vista, dentro de la ventana */
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const refresh = async () => setList(await listAllBackups(titles));

  useEffect(() => {
    void run(refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title]);

  const total = list?.reduce((sum, b) => sum + b.size, 0) ?? 0;
  return (
    <ModalFrame
      title={t.backups.title}
      subtitle={[title || t.common.untitled, total ? t.backups.size(weight(total, lang)) : ''].filter(Boolean).join(' · ')}
      onClose={onClose}
    >
      {error && (
        <p role="alert" className="mb-3 text-xs text-red-700 dark:text-red-300">
          {error}
        </p>
      )}
      {list?.length === 0 && <p className="py-6 text-center text-sm text-[var(--gs-muted)]">{t.backups.empty}</p>}
      <ul className="flex flex-col divide-y divide-[var(--gs-border)]">
        {list?.map((b) => (
          <li key={b.name} className="py-3 first:pt-0 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[var(--gs-text)] break-words">
                {asking === b.name ? t.backups.confirm : t.backups.kinds[b.kind]}
              </p>
              <p className="text-xs text-[var(--gs-muted)] break-words">
                {[when(b.at, lang), b.from && t.backups.from(b.from), b.title !== title && `«${b.title}»`, weight(b.size, lang)].filter(Boolean).join(' · ')}
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              {asking === b.name ? (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    className={`${btnSecondary} !text-red-700 dark:!text-red-300`}
                    onClick={() =>
                      void run(async () => {
                        await deleteBackup(b.title, b.name);
                        setAsking(null);
                        await refresh();
                      })
                    }
                  >
                    {t.backups.remove}
                  </button>
                  {/* Queda donde estaba «Borrar»: un doble clic cancela, no borra */}
                  <button key="cancel" type="button" autoFocus className={btnSecondary} onClick={() => setAsking(null)}>
                    {t.common.cancel}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    className={btnSecondary}
                    onClick={() => void run(async () => onOpen(await readBackup(b.title, b.name)))}
                  >
                    {t.backups.open}
                  </button>
                  <button type="button" disabled={busy} className={btnSecondary} onClick={() => setAsking(b.name)}>
                    {t.backups.remove}
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {!!list?.length && (
        <p className="pt-3 border-t border-[var(--gs-border)] text-xs text-[var(--gs-muted)]">{t.backups.note}</p>
      )}
    </ModalFrame>
  );
}
