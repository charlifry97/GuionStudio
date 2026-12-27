import { Save } from 'lucide-react';

/** Guarda lo escrito en la Carpeta madre: actualiza el archivo abierto si el cambio es pequeño (menos de un 5 %) o crea una versión nueva si no. */
export function SaveVersionButton({ fileName, onClick }: { fileName: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={
        fileName
          ? `Guardar ${fileName}: se actualiza si cambia un 5 % o menos (de una página en textos largos); si no, versión nueva`
          : 'Guardar en la Carpeta madre'
      }
      aria-label="Guardar cambios"
      className="gs-press h-8 px-2.5 ml-1 rounded-md border border-[var(--gs-border)] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 text-[var(--gs-text)] hover:bg-black/8 dark:hover:bg-white/10 cursor-pointer"
    >
      <Save className="w-3.5 h-3.5" />
      {/* En el móvil solo el icono, para que quepa en la barra */}
      <span className="gs-hide-phone">Guardar cambios</span>
      {fileName && <span className="gs-hide-phone max-w-[140px] truncate font-normal opacity-70">{fileName}</span>}
    </button>
  );
}
