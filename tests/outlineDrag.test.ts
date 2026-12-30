// La Escaleta no se mueve: si alguien lo intenta, se le avisa y se le lleva al Tablero.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { watchDragTry } from '../src/lib/dragTry';
import { UI_DICT } from '../src/lib/i18n';

const at = (type: string, x: number, y: number) => Object.assign(new Event(type), { clientX: x, clientY: y });
const press = (pointerType: string) => ({ button: 0, pointerType, clientX: 10, clientY: 10 });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('con el ratón avisa una sola vez al arrastrar, y no con un clic', () => {
  const page = new EventTarget();
  const tried = vi.fn();
  watchDragTry(press('mouse'), tried, page);
  page.dispatchEvent(at('pointermove', 12, 12));
  page.dispatchEvent(at('pointerup', 12, 12));
  page.dispatchEvent(at('pointermove', 90, 90));
  expect(tried).not.toHaveBeenCalled();

  watchDragTry(press('mouse'), tried, page);
  page.dispatchEvent(at('pointermove', 10, 30));
  page.dispatchEvent(at('pointermove', 10, 60));
  expect(tried).toHaveBeenCalledTimes(1);
});

it('con el dedo avisa al mantener pulsado; deslizar la lista o tocar no avisa', () => {
  const page = new EventTarget();
  const tried = vi.fn();
  watchDragTry(press('touch'), tried, page);
  page.dispatchEvent(at('pointermove', 10, 40));
  vi.advanceTimersByTime(1000);
  watchDragTry(press('touch'), tried, page);
  page.dispatchEvent(at('pointerup', 10, 10));
  vi.advanceTimersByTime(1000);
  expect(tried).not.toHaveBeenCalled();

  watchDragTry(press('touch'), tried, page);
  vi.advanceTimersByTime(1000);
  expect(tried).toHaveBeenCalledTimes(1);
});

it('el aviso nombra el Tablero como se llama en cada idioma', () => {
  for (const { structure, topBar } of Object.values(UI_DICT)) {
    expect(structure.moveInBoard).toContain(topBar.board);
    expect(structure.goToBoard).toContain(topBar.board);
  }
});
