/** KV de mentira, con caducidad y metadatos */
export function fakeKV() {
  const all = new Map<string, { value: Uint8Array; metadata: unknown; ttl?: number }>();
  const kv = {
    async getWithMetadata(k: string) { const e = all.get(k); return { value: e ? e.value.slice().buffer : null, metadata: e?.metadata ?? null }; },
    async get(k: string, how = 'arrayBuffer') { const v = (await kv.getWithMetadata(k)).value; return v && how === 'json' ? JSON.parse(new TextDecoder().decode(v)) : v; },
    async put(k: string, data: ArrayBuffer | string, o: { expirationTtl?: number; metadata?: unknown } = {}) { const v = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data); all.set(k, { value: v.slice(), metadata: o.metadata, ttl: o.expirationTtl }); },
    async delete(k: string) { all.delete(k); },
    async list({ prefix }: { prefix: string }) { return { keys: [...all].filter(([k]) => k.startsWith(prefix)).sort().map(([name, e]) => ({ name, metadata: e.metadata })), list_complete: true }; },
  };
  return { kv, all };
}
