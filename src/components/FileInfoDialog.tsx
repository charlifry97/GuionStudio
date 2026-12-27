import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { folderRequest, fromBase64, toBase64 } from '../lib/folderBridge';
import { READABLE_EXTS, marksToHighlights, readDocument, type ReadResult } from '../lib/importers';
import { buildWorkspaceFile, sectionForPath } from '../lib/exporters';
import type { ExportFormat, ProjectMetadata } from '../types/guion';

const FIELDS: Array<[keyof ProjectMetadata, string]> = [
  ['guionista', 'Guionista'],
  ['version', 'Versión del documento'],
  ['fecha', 'Fecha'],
  ['productora', 'Productora'],
  ['tipo de metraje', 'Tipo de metraje'],
];

/** Corrige a mano nombre, número de versión y datos de un archivo de la Carpeta madre. */
export function FileInfoDialog({
  project,
  path,
  projectMetadata,
  onApplyToProject,
  onSaved,
  onClose,
}: {
  project: string;
  path: string;
  projectMetadata: ProjectMetadata;
  onApplyToProject: (metadata: ProjectMetadata) => void;
  onSaved: (oldPath: string, reply: Awaited<ReturnType<typeof folderRequest>>) => void;
  onClose: () => void;
}) {
  const file = path.split('/').pop() ?? '';
  const ext = file.includes('.') ? file.split('.').pop()!.toLowerCase() : '';
  const stem = ext ? file.slice(0, -(ext.length + 1)) : file;
  const match = /^(.+?)(?:[ _-]+v(\d+)| \(v(\d+)\))$/i.exec(stem);
  const section = sectionForPath(path);

  const [title, setTitle] = useState(match?.[1] ?? stem);
  const [version, setVersion] = useState(match?.[2] ?? match?.[3] ?? '');
  const [meta, setMeta] = useState<ProjectMetadata>(projectMetadata);
  const [source, setSource] = useState<ReadResult | null>(null);
  const [applyProject, setApplyProject] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(READABLE_EXTS.includes(ext));

  useEffect(() => {
    if (!READABLE_EXTS.includes(ext)) return;
    folderRequest(project, 'read', { path })
      .then((r) =>
        readDocument(fromBase64(r.data ?? ''), file, section === 'Guion' ? 'script' : 'story', r.text)
      )
      .then((result) => {
        setSource(result);
        setMeta((prev) => ({ ...prev, ...result.metadata }));
      })
      .catch((e) => setError(String(e.message ?? e)))
      .finally(() => setLoading(false));
  }, [project, path, file, ext, section]);

  // Solo se reescribe el contenido de lo que creó GuionStudio; lo demás conserva su formato
  const canRewrite = Boolean(source?.own && section && ext !== 'pdf');

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const extra: Record<string, string> = { path, title, version };
      if (canRewrite) {
        const bytes = await buildWorkspaceFile(
          section!,
          source!.text,
          project,
          { ...meta, titulo: undefined },
          ext as ExportFormat,
          // Se conservan los resaltados que ya tenía el archivo
          marksToHighlights(source!.marks, {})
        );
        extra.data = toBase64(bytes);
      }
      const reply = await folderRequest(project, 'info', extra);
      if (applyProject) onApplyToProject(meta);
      onSaved(path, reply);
      onClose();
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
      setBusy(false);
    }
  };

  const input = 'h-8 px-2 rounded-lg border border-[var(--gs-border)] bg-transparent text-sm w-full select-text';
  const button = 'h-8 px-4 rounded-lg border border-[var(--gs-border)] text-xs font-medium cursor-pointer disabled:opacity-40';

  return createPortal(
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/35 p-4 text-[var(--gs-text)]"
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
    >
      <div
        role="dialog"
        aria-label="Información del archivo"
        className="gs-glass-popover rounded-xl w-full max-w-[420px] max-h-full overflow-y-auto p-5 flex flex-col gap-3"
      >
        <h2 className="text-base font-bold">Información del archivo</h2>
        <p className="text-xs text-[var(--gs-muted)] break-all">{path}</p>
        <label className="text-xs flex flex-col gap-1">
          Título (nombre del archivo)
          <input autoFocus className={input} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="text-xs flex flex-col gap-1">
          Número de versión (vacío = sin número)
          <input className={input} inputMode="numeric" value={version} onChange={(e) => setVersion(e.target.value.replace(/\D/g, ''))} />
        </label>
        {canRewrite &&
          FIELDS.map(([key, label]) => (
            <label key={key} className="text-xs flex flex-col gap-1">
              {label}
              <input className={input} value={meta[key] ?? ''} onChange={(e) => setMeta({ ...meta, [key]: e.target.value })} />
            </label>
          ))}
        {canRewrite && (
          <label className="text-xs flex items-center gap-2">
            <input type="checkbox" checked={applyProject} onChange={(e) => setApplyProject(e.target.checked)} />
            Usar estos datos también en el proyecto
          </label>
        )}
        {!loading && !canRewrite && (
          <p className="text-xs text-[var(--gs-muted)]">
            En este archivo solo se cambia el nombre y la versión; su contenido no se toca.
          </p>
        )}
        {error && <p className="text-xs text-red-600">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className={button} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className={`${button} font-bold`} disabled={busy || loading || !title.trim()} onClick={() => void save()}>
            Guardar
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
