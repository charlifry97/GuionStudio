// Tipo de dispositivo para ajustar la interfaz: «phone», «tablet» o «desktop».
// Pone en <html> la clase gs-phone / gs-tablet / gs-desktop y data-device, que
// usan las reglas de src/mobile.css. En escritorio (lanzador GTK o navegador con
// ratón) siempre es «desktop», así que el programa de escritorio no cambia.
import { isAndroidApp, isIOSApp } from './androidBridge';

export type Device = 'phone' | 'tablet' | 'desktop';

/** Lado corto de la pantalla, en píxeles CSS: no cambia al girar el móvil */
const shortSide = () => Math.min(window.screen.width, window.screen.height);

/**
 * App de Apple abierta en un Mac (app de iPad en Apple Silicon o Mac Catalyst):
 * hay ratón o trackpad y ninguna pantalla táctil, así que lleva la interfaz de PC.
 */
const isAppleMac = () =>
  isIOSApp() && navigator.maxTouchPoints === 0 && !window.matchMedia('(any-pointer: coarse)').matches;

export function detectDevice(): Device {
  if (isAppleMac()) return 'desktop';
  const touch = isAndroidApp() || window.matchMedia('(pointer: coarse)').matches;
  if (!touch) return 'desktop';
  // Convención de Android: menos de 600 dp en el lado corto es un móvil
  return shortSide() < 600 ? 'phone' : 'tablet';
}

let current: Device | null = null;

export const getDevice = (): Device => current ?? detectDevice();
export const isPhone = () => getDevice() === 'phone';
export const isTablet = () => getDevice() === 'tablet';

function apply() {
  const device = detectDevice();
  if (device === current) return;
  current = device;
  const root = document.documentElement;
  root.classList.remove('gs-phone', 'gs-tablet', 'gs-desktop');
  root.classList.add(`gs-${device}`);
  root.dataset.device = device;
  window.dispatchEvent(new CustomEvent('gs-device', { detail: device }));
}

/** Se llama una vez al arrancar, antes de pintar la app */
export function installDeviceClass() {
  apply();
  // Una tablet con teclado y ratón, o la vista de pruebas del navegador, pueden cambiar
  window.addEventListener('resize', apply);
  window.matchMedia('(pointer: coarse)').addEventListener?.('change', apply);
}
