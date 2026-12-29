// Buzón de GuionStudio: guarda durante unos días paquetes cerrados que no puede leer.
// No hay cuentas ni registro de quién lo usa. La llave va en el enlace y nunca llega aquí.
const DAYS = 14;
const MAX = 5 * 1024 * 1024;
const MAX_RETURNS = 10;
const TTL = { expirationTtl: DAYS * 24 * 3600 };
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE',
  'Access-Control-Allow-Headers': 'X-GS-Owner, Content-Type',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};
const say = (status, body = null, type = 'text/plain') => new Response(body, { status, headers: { ...CORS, 'Content-Type': type } });
const bytes = (data) => say(200, data, 'application/octet-stream');

async function hash(text) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}
/** El contenido, o la respuesta de error */
async function content(request) {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX) return say(413);
  const reader = request.body?.getReader();
  const parts = [];
  let size = 0;
  for (; reader; ) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX) {
      await reader.cancel();
      return say(413);
    }
    parts.push(value);
  }
  if (!size) return say(400);
  const all = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    all.set(p, at);
    at += p.length;
  }
  return all.buffer;
}

async function handle(request, env) {
  if (request.method === 'OPTIONS') return say(204);
  const path = new URL(request.url).pathname.match(/^\/p\/([\w-]{22})(?:\/(r)(?:\/([\w-]{22}))?)?$/);
  if (!path) return say(404);
  const [, id, returns, one] = path;
  const { method } = request;
  if (method !== 'GET' && env.LIMITE) {
    const { success } = await env.LIMITE.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'nadie' });
    if (!success) return say(429);
  }
  const kv = env.PAQUETES;
  const { value, metadata } = await kv.getWithMetadata(`p:${id}`, 'arrayBuffer');

  if (!returns && method === 'PUT') {
    const owner = request.headers.get('X-GS-Owner');
    if (!owner) return say(400);
    if (value) return say(409);
    const data = await content(request);
    if (data instanceof Response) return data;
    await kv.put(`p:${id}`, data, { ...TTL, metadata: { owner: await hash(owner) } });
    return say(201);
  }
  if (!value) return say(404);
  if (!returns && method === 'GET') return bytes(value);

  const list = async () => (await kv.list({ prefix: `r:${id}:` })).keys.map((k) => k.name);
  if (returns && !one && method === 'POST') {
    const data = await content(request);
    if (data instanceof Response) return data;
    if ((await list()).length >= MAX_RETURNS) return say(429);
    const name = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').slice(0, 22);
    await kv.put(`r:${id}:${name}`, data, TTL);
    return say(201);
  }
  // Lo demás, solo quien lo envió
  if ((await hash(request.headers.get('X-GS-Owner') ?? '')) !== metadata?.owner) return say(403);
  if (returns && method === 'GET') {
    if (!one) return say(200, JSON.stringify((await list()).map((n) => n.slice(-22))), 'application/json');
    const data = await kv.get(`r:${id}:${one}`, 'arrayBuffer');
    return data ? bytes(data) : say(404);
  }
  if (!returns && method === 'DELETE') {
    for (const name of await list()) await kv.delete(name);
    await kv.delete(`p:${id}`);
    return say(204);
  }
  return say(405);
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch {
      // Cuota del día agotada o fallo del almacén: sin detalles
      return say(503);
    }
  },
};
