// Lo mínimo del navegador que usa la lógica del programa: window y localStorage en memoria.
import { beforeEach } from 'vitest';

const store = new Map<string, string>();
const memory = {
  get length() {
    return store.size;
  },
  key: (i: number) => [...store.keys()][i] ?? null,
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
};
Object.defineProperty(globalThis, 'localStorage', { value: memory, configurable: true });
Object.defineProperty(globalThis, 'window', { value: globalThis, configurable: true });

beforeEach(() => {
  store.clear();
  delete (globalThis as { webkit?: unknown }).webkit;
});
