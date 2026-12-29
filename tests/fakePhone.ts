// Un móvil de prueba con su carpeta de verdad en el disco, y un PC con el servidor real de Python.
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { createInterface, type Interface } from 'node:readline';
import { LAN_PORT, pairPc, type PcLink } from '../src/lib/lanSync';
import { saveIdentity } from '../src/lib/lanBase';

const walk = (root: string, at = root): string[] =>
  existsSync(at)
    ? readdirSync(at, { withFileTypes: true }).flatMap((e) =>
        e.name.startsWith('.') ? [] : e.isDirectory() ? walk(root, join(at, e.name)) : [relative(root, join(at, e.name))]
      )
    : [];

export class Device {
  constructor(readonly home: string) {}
  root = (project = 'La casa') => join(this.home, 'GuionStudio', project, 'Carpeta madre');
  read = (path: string, project?: string) => readFileSync(join(this.root(project), path), 'utf8');
  write(path: string, text: string, project?: string) {
    const target = join(this.root(project), path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  age(path: string, seconds: number) {
    utimesSync(join(this.root(), path), seconds, seconds);
  }
  files = (project?: string) => walk(this.root(project)).sort();
  backups = () => walk(join(this.root(), '..', 'Copias de seguridad')).sort();
}

export interface Pair {
  phone: Device;
  pc: Device;
  link: PcLink;
  /** Si devuelve verdadero, esa petición falla como si se cortara la wifi */
  cut: (method: string, url: string) => boolean;
  /** Se llama justo antes de cada petición */
  before: (method: string, url: string) => void;
  ask: (order?: { base?: string }) => Promise<{ incoming: string | null; events: { kind: string }[] }>;
  close: () => void;
}

export async function pairDevices(version?: number): Promise<Pair> {
  const home = mkdtempSync(join(tmpdir(), 'gs-lan-'));
  const phone = new Device(join(home, 'movil'));
  const pc = new Device(join(home, 'pc'));
  mkdirSync(phone.home, { recursive: true });
  mkdirSync(pc.home, { recursive: true });
  const server: ChildProcess = spawn('python3', ['tests/python/serve_lan.py', pc.home, ...(version ? [String(version)] : [])], {
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const lines: Interface = createInterface({ input: server.stdout! });
  const next = () => new Promise<string>((resolve) => lines.once('line', resolve));
  const { port, code } = JSON.parse(await next()) as { port: number; code: string };

  const pair = { phone, pc, cut: () => false, before: () => {} } as unknown as Pair;
  const at = (path: string) => join(phone.home, path);
  const send = async (method: string, url: string, headers: Record<string, string> = {}, body?: string | Buffer) => {
    pair.before(method, decodeURIComponent(url));
    if (pair.cut(method, decodeURIComponent(url))) throw new Error('Se ha cortado la conexión');
    return fetch(url.replace(`:${LAN_PORT}/`, `:${port}/`), { method, headers, body: body as BodyInit | undefined });
  };
  const Filesystem = {
    writeFile: async ({ path, data }: { path: string; data: string }) => {
      mkdirSync(dirname(at(path)), { recursive: true });
      writeFileSync(at(path), Buffer.from(data, 'base64'));
      return { uri: at(path) };
    },
    readFile: async ({ path }: { path: string }) => ({ data: readFileSync(at(path)).toString('base64') }),
    mkdir: async ({ path }: { path: string }) => void mkdirSync(at(path), { recursive: true }),
    rmdir: async ({ path }: { path: string }) => rmSync(at(path), { recursive: true }),
    deleteFile: async ({ path }: { path: string }) => rmSync(at(path)),
    rename: async ({ from, to }: { from: string; to: string }) => renameSync(at(from), at(to)),
    stat: async ({ path }: { path: string }) => {
      const s = statSync(at(path));
      return { type: s.isDirectory() ? 'directory' : 'file', size: s.size, uri: at(path), mtime: s.mtimeMs };
    },
    readdir: async ({ path }: { path: string }) => ({
      files: readdirSync(at(path)).map((name) => {
        const s = statSync(join(at(path), name));
        return { name, type: s.isDirectory() ? 'directory' : 'file', size: s.size, mtime: s.mtimeMs, uri: join(at(path), name) };
      }),
    }),
    getUri: async ({ path }: { path: string }) => ({ uri: `file://${encodeURI(at(path))}` }),
  };
  const GsLan = {
    request: async (o: { method: string; url: string; headers?: Record<string, string>; body?: string }) => {
      const r = await send(o.method, o.url, o.headers, o.body);
      return { status: r.status, body: await r.text() };
    },
    download: async (o: { url: string; headers?: Record<string, string>; path: string }) => {
      const r = await send('GET', o.url, o.headers);
      if (!r.ok) return { status: r.status, body: await r.text() };
      mkdirSync(dirname(o.path), { recursive: true });
      writeFileSync(o.path, Buffer.from(await r.arrayBuffer()));
      const mtime = Number(r.headers.get('X-GS-Mtime')) / 1000;
      utimesSync(o.path, mtime, mtime);
      return { status: r.status, body: '' };
    },
    upload: async (o: { url: string; headers?: Record<string, string>; path: string }) => {
      const headers = { ...o.headers, 'X-GS-Mtime': String(Math.round(statSync(o.path).mtimeMs)) };
      const r = await send('PUT', o.url, headers, readFileSync(o.path));
      return { status: r.status, body: await r.text() };
    },
    manifest: async ({ path }: { path: string }) => ({
      files: walk(path).map((p) => {
        const data = readFileSync(join(path, p));
        return { path: p, size: data.length, sha1: createHash('sha1').update(data).digest('hex'), mtime: Math.round(statSync(join(path, p)).mtimeMs) };
      }),
      dirs: [] as string[],
    }),
  };
  Object.assign(window, {
    dispatchEvent: () => true,
    Capacitor: { isNativePlatform: () => true, getPlatform: () => 'android', convertFileSrc: (u: string) => u, Plugins: { Filesystem, GsLan } },
  });
  saveIdentity({ device: 'Móvil de Ana', author: 'Ana' });
  pair.link = await pairPc({ ip: '127.0.0.1', id: '', name: '' }, code);
  pair.ask = async (order = {}) => {
    const reply = next();
    server.stdin!.write(`${JSON.stringify(order)}\n`);
    return JSON.parse(await reply);
  };
  pair.close = () => {
    server.stdin!.end();
    rmSync(home, { recursive: true, force: true });
  };
  return pair;
}
