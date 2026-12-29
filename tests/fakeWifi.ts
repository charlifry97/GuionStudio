import type { GuestWire, HostWire } from '../src/lib/wifi';

/** Lo mismo que hace el servidor del PC: guarda sobres cerrados y los entrega */
export function fakeHost() {
  let doors: { token: string; mine: string; hello: string; out: { id: string; data: string }[]; in: { id: string; data: string }[]; have: string[]; answers: Record<string, string>; said: Record<string, string> }[] = [];
  const set = (list: { token: string; hello: string }[]) => {
    doors = list.map((d) => ({ ...(doors.find((x) => x.token === d.token) ?? { token: d.token, hello: '', out: [], in: [], have: [], answers: {}, said: {} }), mine: d.hello }));
  };
  const log: string[] = [];
  const host: HostWire = {
    start: async (list) => set(list),
    doors: async (list) => set(list),
    status: async () => ({
      addresses: ['192.168.1.5'],
      doors: doors.map((d) => ({ token: d.token, hello: d.hello, ago: d.hello ? 0 : null })),
      items: doors.flatMap((d) => d.in.map((i) => ({ token: d.token, id: i.id }))),
      answers: Object.assign({}, ...doors.map((d) => d.answers)),
    }),
    read: async (id) => doors.flatMap((d) => d.in).find((i) => i.id === id)!.data,
    send: async (token, id, data) => { log.push(data); doors.find((d) => d.token === token)!.out.push({ id, data }); },
    answer: async (id, a) => { for (const d of doors) if (d.in.some((i) => i.id === id)) { d.in = d.in.filter((i) => i.id !== id); d.said[id] = a; } },
    stop: async () => { doors = []; },
  };
  const guest: GuestWire = async (_ip, token, body) => {
    log.push(JSON.stringify({ token, body }));
    const d = doors.find((x) => x.token === token);
    if (!d) return { status: 401, reply: null };
    if (body.hello) d.hello = body.hello;
    for (const s of body.send ?? []) if (!d.have.includes(s.id)) { d.have.push(s.id); d.in.push(s); }
    d.out = d.out.filter((o) => !(body.have ?? []).includes(o.id));
    Object.assign(d.answers, body.answers);
    return { status: 200, reply: { hello: d.mine, items: [...d.out], have: d.have, answers: d.said } };
  };
  return { host, guest, log };
}
