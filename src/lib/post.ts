// Correo entre escritores: con el número de otro se le manda un sobre que solo él puede abrir.
import { mailbox } from './mailbox';
import { cardOf, openEnvelope, sealTo, signText, type Card, type Me, type Says, type Signer } from './writerId';

const MAX = 5 * 1024 * 1024;
type Net = typeof fetch;
const go: Net = (...a) => fetch(...a);

/** Errores: offline, busy, too-big, full (no le cabe más), no-writer, retired, failed */
async function call(net: Net, url: string, init: RequestInit = {}): Promise<Response> {
  let r: Response;
  try {
    r = await net(url, { ...init, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' });
  } catch {
    throw new Error('offline');
  }
  if (r.ok) return r;
  throw new Error(({ 404: 'no-writer', 410: 'retired', 413: 'too-big', 429: 'busy', 507: 'full' } as Record<number, string>)[r.status] ?? 'failed');
}
/** Una petición que solo puede hacer el dueño del número */
async function own(net: Net, me: Me, box: string, method: string, path: string, body?: string): Promise<Response> {
  const time = String(Date.now());
  const sign = await signText(me, `guionstudio-buzon-1\n${method}\n${path}\n${time}`);
  return call(net, box + path, { method, body, headers: { 'X-GS-Time': time, 'X-GS-Sign': sign } });
}

/** Deja en el buzón las llaves públicas, para que otros puedan escribirle. Nada más del perfil */
export const publishCard = async (me: Me, box = mailbox(), net: Net = go): Promise<void> =>
  void (await own(net, me, box, 'PUT', `/n/${me.number}`, JSON.stringify(me.card)));
/** Para siempre: nadie, tampoco quien tenga la llave robada, podrá usar el número en el buzón */
export const retireCard = async (me: Me, box = mailbox(), net: Net = go): Promise<void> => void (await own(net, me, box, 'DELETE', `/n/${me.number}`));

export async function findCard(number: string, box = mailbox(), net: Net = go): Promise<Card> {
  const found = await cardOf(await (await call(net, `${box}/n/${number}`)).json());
  // El número sale de las llaves: si no cuadra, alguien las ha cambiado por el camino
  if (found?.number !== number) throw new Error('failed');
  return found.card;
}
export async function sendLetter(me: Me, says: Says, to: string, text: string, box = mailbox(), net: Net = go): Promise<void> {
  const bytes = await sealTo(await findCard(to, box, net), text, me, says);
  if (bytes.length > MAX) throw new Error('too-big');
  await call(net, `${box}/n/${to}/c`, { method: 'POST', body: bytes as unknown as BodyInit });
}

export interface Letter {
  id: string;
  text: string;
  by: Signer;
}
/** `skip`: los que ya se tienen */
export async function readLetters(me: Me, box = mailbox(), net: Net = go, skip: string[] = []): Promise<Letter[]> {
  const ids: unknown = await (await own(net, me, box, 'GET', `/n/${me.number}/c`)).json();
  const out: Letter[] = [];
  for (const id of Array.isArray(ids) ? ids.filter((i): i is string => typeof i === 'string' && /^[\w-]{22}$/.test(i) && !skip.includes(i)) : []) {
    const r = await own(net, me, box, 'GET', `/n/${me.number}/c/${id}`).catch((e: Error) => {
      if (e.message === 'no-writer') return null;
      throw e;
    });
    if (!r) continue;
    const open = await openEnvelope(new Uint8Array(await r.arrayBuffer()), me);
    if (open) out.push({ id, text: open.text, by: open.by });
    else await dropLetter(me, id, box, net);
  }
  return out;
}
export const dropLetter = async (me: Me, id: string, box = mailbox(), net: Net = go): Promise<void> => void (await own(net, me, box, 'DELETE', `/n/${me.number}/c/${id}`));
