// Buzón de GuionStudio: guarda durante unos días paquetes cerrados que no puede leer.
// No hay cuentas ni registro de quién lo usa. La llave va en el enlace y nunca llega aquí.
const DAYS = 14;
const MAX = 5 * 1024 * 1024;
const MAX_RETURNS = 10;
const TTL = { expirationTtl: DAYS * 24 * 3600 };
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE',
  'Access-Control-Allow-Headers': 'X-GS-Owner, X-GS-Time, X-GS-Sign, Content-Type',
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

// ── Por número de escritor ──
// De cada número solo se guardan sus llaves públicas. De lo que se le manda no se sabe ni quién lo envía:
// va dentro del sobre, que solo abre su destinatario.
const MAX_LETTERS = 20;
const CARD_TTL = { expirationTtl: 400 * 24 * 3600 };
const raw64 = (s) => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const text = (s) => new TextEncoder().encode(s);
/** Igual que en src/lib/writerId.ts */
async function numberOf(card) {
  const [sign, box] = [raw64(card.sign), raw64(card.box)];
  if (sign.length !== 65 || box.length !== 65) return null;
  const base = await crypto.subtle.importKey('raw', new Uint8Array([...sign, ...box]), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: text('guionstudio-numero-1'), iterations: 5000 }, base, 256));
  let n = 0n;
  for (const b of bits) n = (n << 8n) | BigInt(b);
  return (n % 10n ** 19n).toString().padStart(19, '0');
}
/** ¿Lo pide el dueño del número? La firma vale cinco minutos y solo para esa petición */
async function owns(request, path, card) {
  const time = request.headers.get('X-GS-Time') ?? '';
  if (!/^\d{13}$/.test(time) || Math.abs(Date.now() - Number(time)) > 300_000) return false;
  try {
    const key = await crypto.subtle.importKey('raw', raw64(card.sign), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, raw64(request.headers.get('X-GS-Sign')), text(`guionstudio-buzon-1\n${request.method}\n${path}\n${time}`));
  } catch {
    return false;
  }
}
async function byNumber(request, kv, path, [, number, letters, one]) {
  const { method } = request;
  const card = await kv.get(`n:${number}`, 'json');
  if (!letters) {
    if (method === 'GET') return !card ? say(404) : card.gone ? say(410) : say(200, JSON.stringify({ sign: card.sign, box: card.box }), 'application/json');
    if (method === 'PUT') {
      if (card?.gone) return say(410);
      const data = await content(request);
      if (data instanceof Response) return data;
      let fresh;
      try {
        const { sign, box } = JSON.parse(new TextDecoder().decode(data));
        fresh = { sign: String(sign), box: String(box) };
        if (JSON.stringify(fresh).length > 400 || (await numberOf(fresh)) !== number.slice(0, 19)) return say(400);
      } catch {
        return say(400);
      }
      if (!(await owns(request, path, fresh))) return say(403);
      await kv.put(`n:${number}`, JSON.stringify(fresh), CARD_TTL);
      return say(201);
    }
    if (method !== 'DELETE') return say(405);
    if (!card || card.gone) return say(card ? 410 : 404);
    if (!(await owns(request, path, card))) return say(403);
    // Retirado para siempre: quien tenga la llave robada no puede volver a darlo de alta
    await kv.put(`n:${number}`, JSON.stringify({ gone: true }));
    for (const { name } of (await kv.list({ prefix: `c:${number}:` })).keys) await kv.delete(name);
    return say(204);
  }
  if (!card) return say(404);
  if (card.gone) return say(410);
  const list = async () => (await kv.list({ prefix: `c:${number}:` })).keys.map((k) => k.name);
  if (method === 'POST' && !one) {
    const data = await content(request);
    if (data instanceof Response) return data;
    if ((await list()).length >= MAX_LETTERS) return say(507);
    const id = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16)))).replace(/\+/g, '-').replace(/\//g, '_').slice(0, 22);
    await kv.put(`c:${number}:${id}`, data, TTL);
    return say(201);
  }
  if (!(await owns(request, path, card))) return say(403);
  if (method === 'GET' && !one) return say(200, JSON.stringify((await list()).map((n) => n.slice(-22))), 'application/json');
  if (method === 'GET') {
    const data = await kv.get(`c:${number}:${one}`, 'arrayBuffer');
    return data ? bytes(data) : say(404);
  }
  if (method === 'DELETE' && one) {
    await kv.delete(`c:${number}:${one}`);
    return say(204);
  }
  return say(405);
}

async function handle(request, env) {
  if (request.method === 'OPTIONS') return say(204);
  const { pathname } = new URL(request.url);
  const path = pathname.match(/^\/p\/([\w-]{22})(?:\/(r)(?:\/([\w-]{22}))?)?$/);
  const writer = pathname.match(/^\/n\/(\d{20})(?:\/(c)(?:\/([\w-]{22}))?)?$/);
  if (!path && !writer) return say(404);
  const { method } = request;
  if (method !== 'GET' && env.LIMITE) {
    const { success } = await env.LIMITE.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'nadie' });
    if (!success) return say(429);
  }
  const kv = env.PAQUETES;
  if (writer) return byNumber(request, kv, pathname, writer);
  const [, id, returns, one] = path;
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
