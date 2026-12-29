// Puente de la Carpeta madre en memoria: responde como folders_request() del lanzador.
export interface FakeFolders {
  backups: Map<string, string>;
  files: Map<string, { data: string; mtime: number }>;
  /** Acciones recibidas, en orden */
  calls: string[];
  /** Acciones que fallan */
  fail: Set<string>;
}

export function fakeFolders(): FakeFolders {
  const disk: FakeFolders = { backups: new Map(), files: new Map(), calls: [], fail: new Set() };
  const answer = (r: Record<string, string>) => {
    disk.calls.push(r.action);
    if (disk.fail.has(r.action)) throw new Error('Disco lleno');
    if (!r.action.startsWith('backup-')) throw new Error('Acción desconocida');
    const extra: Record<string, unknown> = {};
    if (r.action !== 'backup-list') {
      if (!/^(?!\.)[\w .-]+\.gscopia$/.test(r.name)) throw new Error('Nombre de copia no válido');
      if (r.action === 'backup-save') disk.backups.set(r.name, r.data);
      else if (!disk.backups.has(r.name)) throw new Error('Esa copia ya no existe');
      else if (r.action === 'backup-read') extra.data = disk.backups.get(r.name);
      else disk.backups.delete(r.name);
    }
    const backups = [...disk.backups].map(([name, data]) => ({ name, size: atob(data).length, mtime: 1 }));
    return { root: '/x/Carpeta madre', entries: [], notice: '', ...extra, backups };
  };
  Object.assign(globalThis, {
    webkit: { messageHandlers: { folders: { postMessage: async (m: string) => JSON.stringify(answer(JSON.parse(m))) } } },
  });
  return disk;
}
