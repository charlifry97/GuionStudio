// Puente de la Carpeta madre en memoria: responde como folders_request() del lanzador.
export interface FakeFolders {
  backups: Map<string, string>;
  files: Map<string, { data: string; mtime: number }>;
  /** Acciones recibidas, en orden */
  calls: string[];
  /** Acciones que fallan */
  fail: Set<string>;
  /** perfil.json */
  profile?: string;
}

let clock = 1000;

export function fakeFolders(): FakeFolders {
  const disk: FakeFolders = { backups: new Map(), files: new Map(), calls: [], fail: new Set() };
  const answer = (r: Record<string, string>) => {
    disk.calls.push(r.action);
    if (disk.fail.has(r.action)) throw new Error('Disco lleno');
    const extra: Record<string, unknown> = {};
    if (r.action.startsWith('profile-')) {
      if (r.action === 'profile-write') disk.profile = r.text;
      return { root: '', entries: [], notice: '', text: disk.profile ?? '' };
    }
    if (r.action === 'read' || r.action === 'overwrite') {
      const file = disk.files.get(r.path);
      if (r.action === 'overwrite') {
        if (r.create ? file : file && Number(r.mtime) && file.mtime !== Number(r.mtime)) throw new Error('changed: el archivo ha cambiado desde que se abrió');
        if (!r.create && !file) throw new Error('El archivo ya no existe');
        disk.files.set(r.path, { data: r.data, mtime: ++clock });
      } else if (!file) throw new Error('El archivo ya no existe');
      else extra.data = file.data;
      return { root: '/x/Carpeta madre', entries: [], notice: '', saved: r.path, mtime: disk.files.get(r.path)!.mtime, ...extra };
    }
    if (!r.action.startsWith('backup-')) throw new Error('Acción desconocida');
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
