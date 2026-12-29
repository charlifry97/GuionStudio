// Lo que llega al número de este escritor: espera en el buzón hasta que decide abrirlo o rechazarlo.
import { mailbox } from './mailbox';
import { dropLetter, readLetters, sendLetter, type Letter } from './post';
import { myself, whatISay } from './profile';
import { readPack } from './review';
import { loadWriters } from './writersBook';

/** Lo ya bajado en esta sesión: no se vuelve a bajar */
let kept: { number: string; letters: Letter[] } = { number: '', letters: [] };
export const describeLetter = (l: Letter): { kind: 'send' | 'return'; title: string } | null => {
  const p = readPack(l.text);
  return p && !('locked' in p) ? { kind: p.kind, title: p.project.title } : null;
};

export async function checkInbox(box = mailbox(), net?: typeof fetch): Promise<Letter[]> {
  const mine = myself();
  if (!mine?.data.online || !mine.published || !box) return [];
  const { me } = mine;
  if (kept.number !== me.number) kept = { number: me.number, letters: [] };
  const fresh = await readLetters(me, box, net, kept.letters.map((l) => l.id));
  const blocked = new Set(loadWriters().filter((w) => w.blocked).map((w) => w.number));
  const letters: Letter[] = [];
  for (const l of [...kept.letters, ...fresh]) {
    if (!blocked.has(l.by.number) && describeLetter(l)) letters.push(l);
    else await dropLetter(me, l.id, box, net).catch(() => undefined);
  }
  kept = { number: me.number, letters };
  return letters;
}
/** Abierto o rechazado: se borra del buzón */
export async function finishLetter(id: string, box = mailbox(), net?: typeof fetch): Promise<void> {
  const mine = myself();
  if (!mine) return;
  await dropLetter(mine.me, id, box, net);
  kept.letters = kept.letters.filter((l) => l.id !== id);
}
export async function sendToNumber(number: string, raw: string, box = mailbox(), net?: typeof fetch): Promise<void> {
  const { me, data } = myself()!;
  await sendLetter(me, whatISay(data), number, raw, box, net);
}
