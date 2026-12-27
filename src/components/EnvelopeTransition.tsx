import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export interface EnvelopeOrigin {
  rect: { left: number; top: number; width: number; height: number };
  bg?: string;
  color?: string;
  borderColor?: string;
  borderRadius?: string;
  label?: string;
}

export interface EnvelopeLaunch {
  id: string;
  origin: EnvelopeOrigin;
  title: string;
  previewLines: string[];
  paperBg: string;
  paperText: string;
  paperBorder: string;
  ready: boolean;
}

interface TargetBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Capture geometry and discreet styling from the clicked button/row so the
 * minimalist back face of the envelope genuinely morphs from that button.
 */
export function captureEnvelopeOrigin(
  el: HTMLElement | null | undefined,
  fallbackLabel?: string
): EnvelopeOrigin {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1200;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  if (!el || typeof el.getBoundingClientRect !== 'function') {
    const w = 220;
    const h = 52;
    return {
      rect: { left: (vw - w) / 2, top: (vh - h) / 2, width: w, height: h },
      label: fallbackLabel,
    };
  }

  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) {
    const w = 220;
    const h = 52;
    return {
      rect: { left: (vw - w) / 2, top: (vh - h) / 2, width: w, height: h },
      label: fallbackLabel,
    };
  }

  const cs = window.getComputedStyle(el);
  const transparentBg =
    !cs.backgroundColor ||
    cs.backgroundColor === 'transparent' ||
    cs.backgroundColor === 'rgba(0, 0, 0, 0)';

  return {
    rect: { left: r.left, top: r.top, width: r.width, height: r.height },
    bg: transparentBg ? undefined : cs.backgroundColor,
    color: cs.color || undefined,
    borderColor: cs.borderColor || undefined,
    borderRadius: cs.borderRadius || undefined,
    label: fallbackLabel,
  };
}

function measurePaperTarget(): TargetBox {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const target = document.querySelector<HTMLElement>('[data-gs-paper-target="true"]');
  if (target) {
    const r = target.getBoundingClientRect();
    if (r.width > 120 && r.height > 120) {
      return { left: r.left, top: r.top, width: r.width, height: r.height };
    }
  }
  const width = Math.min(816, vw - 64);
  const height = Math.max(360, vh - 180);
  return {
    left: Math.max(32, (vw - width) / 2),
    top: Math.max(120, 128),
    width,
    height,
  };
}

function shadeHex(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const r = clamp(((num >> 16) & 255) + amount);
  const g = clamp(((num >> 8) & 255) + amount);
  const b = clamp((num & 255) + amount);
  return `rgb(${r}, ${g}, ${b})`;
}

function isDarkHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const num = parseInt(clean, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b < 120;
}

// 1,5 s por defecto: 1 s el sobre y 0,5 s para dejar el papel; espera si la interfaz no está lista
const PHASE_1 = 1000;
const OPEN_AT = 600; // la carta no existe hasta que el sobre se abre
const PHASE_2 = 500;

export function EnvelopeTransition({
  launch,
  onRevealWorkspace,
  onComplete,
}: {
  launch: EnvelopeLaunch;
  onRevealWorkspace: () => void;
  onComplete: () => void;
}) {
  const back = useRef<HTMLDivElement>(null);
  const flap = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const front = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLDivElement>(null);
  const closed = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  // Tres capas que se mueven igual: fondo, tapa y bolsillo (la carta queda entre ellas)
  const backLayer = useRef<HTMLDivElement>(null);
  const flapLayer = useRef<HTMLDivElement>(null);
  const frontLayer = useRef<HTMLDivElement>(null);
  const startedAt = useRef(0);

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const w = Math.min(380, Math.max(240, vw - 64));
  const h = Math.round(w * 0.62);
  const left = (vw - w) / 2;
  const top = Math.min(vh - h - 24, Math.round(vh * 0.55));
  const sheetBox = { left: left + 14, top: top + 10, width: w - 28, height: h - 20 };
  const rise = h + 6; // suficiente para salir por completo del sobre

  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useLayoutEffect(() => {
    document.documentElement.classList.add('gs-paper-pending');
    return () => document.documentElement.classList.remove('gs-paper-pending');
  }, [launch.id]);

  useLayoutEffect(() => {
    startedAt.current = performance.now();
    if (reduced()) return;
    const o = launch.origin.rect;
    const color = tone(6, -15);
    const box = (l: number, tp: number, wd: number, ht: number) => ({
      left: `${l}px`, top: `${tp}px`, width: `${wd}px`, height: `${ht}px`,
    });
    const opts: KeyframeAnimationOptions = { duration: OPEN_AT, fill: 'both' };
    const half = 475 / OPEN_AT; // instante en que el sobre está de canto
    const anims = [
      // 1. El botón cambia de forma y color hasta ser un sobre. 2. Gira
      card.current!.animate(
        [
          {
            offset: 0, ...box(o.left, o.top, o.width, o.height), transform: 'rotateY(0deg)',
            backgroundColor: launch.origin.bg ?? launch.paperBg,
            borderRadius: launch.origin.borderRadius ?? '12px', easing: 'cubic-bezier(0.45,0,0.2,1)',
          },
          { offset: 350 / OPEN_AT, ...box(left, top, w, h), transform: 'rotateY(0deg)', backgroundColor: color, borderRadius: '0px', easing: 'ease-in' },
          { offset: half, ...box(left, top, w, h), transform: 'rotateY(90deg)', backgroundColor: color, borderRadius: '0px', easing: 'ease-out' },
          { offset: 1, ...box(left, top, w, h), transform: 'rotateY(0deg)', backgroundColor: color, borderRadius: '0px' },
        ],
        opts
      ),
      button.current!.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' }),
      closed.current!.animate(
        [{ offset: 0, opacity: 0 }, { offset: half - 0.001, opacity: 0 }, { offset: half, opacity: 1 }, { offset: 1, opacity: 1 }],
        opts
      ),
    ];
    const timer = window.setTimeout(() => setOpen(true), OPEN_AT);
    return () => {
      window.clearTimeout(timer);
      anims.forEach((a) => a.cancel());
    };
    // Una vez por lanzamiento
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launch.id]);

  // 3. Se abre la tapa y, a la vez, sube la carta
  useLayoutEffect(() => {
    if (!open) return;
    card.current!.style.visibility = 'hidden';
    const opts: KeyframeAnimationOptions = { duration: PHASE_1 - OPEN_AT, fill: 'both', easing: 'cubic-bezier(0.45,0,0.25,1)' };
    const anims = [
      flap.current!.animate(
        [
          { offset: 0, transform: 'rotateX(0deg)' },
          { offset: 0.45, transform: 'rotateX(178deg)' },
          { offset: 1, transform: 'rotateX(178deg)' },
        ],
        opts
      ),
      // Abierta, la tapa pasa detrás de la carta
      flapLayer.current!.animate(
        [{ offset: 0, zIndex: 4 }, { offset: 0.22, zIndex: 4 }, { offset: 0.23, zIndex: 1 }, { offset: 1, zIndex: 1 }],
        opts
      ),
      sheet.current!.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${-rise}px)` }], opts),
    ];
    return () => anims.forEach((a) => a.cancel());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!launch.ready) return;
    if (reduced()) {
      onRevealWorkspace();
      onComplete();
      return;
    }
    const anims: Animation[] = [];
    const timers: number[] = [];
    let cancelled = false;
    // Mientras se espera, el papel flota como indicador de carga
    const loading = sheet.current?.animate(
      [{ translate: '0 0' }, { translate: '0 -8px' }, { translate: '0 0' }],
      { duration: 900, delay: PHASE_1 - OPEN_AT, iterations: Infinity, easing: 'ease-in-out' }
    );
    const painted = () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));
    void document.fonts.ready.then(painted).then(() => {
    if (cancelled) return;
    const wait = Math.max(0, PHASE_1 - (performance.now() - startedAt.current));
    timers.push(
      window.setTimeout(() => {
        loading?.cancel();
        const t = measurePaperTarget();
        const height = Math.min(t.height, vh - t.top);
        const opts: KeyframeAnimationOptions = { duration: PHASE_2, fill: 'forwards' };
        const aside: Keyframe[] = [
          { offset: 0, transform: 'none', opacity: 1, easing: 'cubic-bezier(0.5,0,0.3,1)' },
          { offset: 0.45, transform: `translate(${-(left + w * 0.55)}px, 40px) rotate(-12deg)`, opacity: 0.9 },
          { offset: 1, transform: `translate(${-(left + w * 1.2)}px, 60px) rotate(-16deg)`, opacity: 0 },
        ];
        for (const layer of [backLayer, flapLayer, frontLayer]) {
          anims.push(layer.current!.animate(aside, opts));
        }
        const px = (l: number, tp: number, wd: number, ht: number) => ({
          left: `${l}px`, top: `${tp}px`, width: `${wd}px`, height: `${ht}px`, transform: 'none',
        });
        anims.push(
          sheet.current!.animate(
            [
              { offset: 0, ...px(sheetBox.left, sheetBox.top - rise, sheetBox.width, sheetBox.height), opacity: 1 },
              { offset: 0.2, ...px(sheetBox.left, sheetBox.top - rise, sheetBox.width, sheetBox.height), opacity: 1, easing: 'cubic-bezier(0.6,0,0.2,1)' },
              // primero se abre a lo ancho y luego se despliega a lo alto
              { offset: 0.52, ...px(t.left, t.top, t.width, sheetBox.height), opacity: 1, easing: 'cubic-bezier(0.3,0,0.2,1)' },
              { offset: 0.84, ...px(t.left, t.top, t.width, height), opacity: 1 },
              { offset: 1, ...px(t.left, t.top, t.width, height), opacity: 0 },
            ],
            opts
          )
        );
      }, wait),
      window.setTimeout(onRevealWorkspace, wait + PHASE_2 * 0.84),
      window.setTimeout(onComplete, wait + PHASE_2)
    );
    });
    return () => {
      cancelled = true;
      loading?.cancel();
      timers.forEach((id) => window.clearTimeout(id));
      anims.forEach((a) => a.cancel());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launch.id, launch.ready]);

  const dark = isDarkHex(launch.paperBg);
  const tone = (d: number, l: number) => shadeHex(launch.paperBg, dark ? d : l);
  const envBox: React.CSSProperties = { position: 'fixed', left, top, width: w, height: h };
  const fold = (color: string, clip: string) => (
    <div className="absolute inset-0" style={{ backgroundColor: color, clipPath: clip }} />
  );

  const folds = (
    <>
      {fold(tone(6, -15), 'polygon(0 0, 52% 54%, 0 100%)')}
      {fold(tone(6, -15), 'polygon(100% 0, 48% 54%, 100% 100%)')}
      {fold(tone(18, -22), 'polygon(0 100%, 50% 48%, 100% 100%)')}
    </>
  );

  return (
    <div className="fixed inset-0 z-[90] pointer-events-none select-none overflow-hidden" aria-hidden="true">

      <div style={{ visibility: open ? 'visible' : 'hidden' }}>
        <div ref={backLayer} className="fixed inset-0" style={{ zIndex: 0 }}>
          <div ref={back} className="" style={{ ...envBox, backgroundColor: tone(-6, -26), boxShadow: '0 22px 54px rgba(0,0,0,0.26)' }} />
        </div>

        <div ref={flapLayer} className="fixed inset-0" style={{ zIndex: 4 }}>
          <div ref={flap} style={{ position: 'fixed', left, top, width: w, height: h * 0.58, transformOrigin: 'top' }}>
            <div className="w-full h-full" style={{ backgroundColor: tone(24, -4), clipPath: 'polygon(0 0, 100% 0, 50% 98%)' }} />
          </div>
        </div>

        <div ref={frontLayer} className="fixed inset-0" style={{ zIndex: 3 }}>
          <div ref={front} style={envBox}>{folds}</div>
        </div>
      </div>

      {open && (
        <div
          ref={sheet}
          className="fixed border overflow-hidden px-[6%] py-4 font-script rounded-[3px]"
          style={{ ...sheetBox, zIndex: 2, backgroundColor: launch.paperBg, color: launch.paperText, borderColor: launch.paperBorder }}
        >
          <div className="max-w-[660px] mx-auto flex flex-col gap-2 opacity-75">
            <div className="text-sm font-bold uppercase tracking-wide truncate">{launch.title}</div>
            {launch.previewLines.map((line, i) => (
              <div key={i} className="text-[11px] md:text-[13px] leading-snug truncate opacity-70">{line}</div>
            ))}
          </div>
        </div>
      )}

      {/* El botón que se transforma en sobre */}
      <div ref={card} className="fixed overflow-hidden shadow-2xl" style={{ zIndex: 5 }}>
        <div ref={closed} className="absolute inset-0" style={{ opacity: 0 }}>
          {folds}
          <div className="absolute left-0 right-0 top-0 h-[58%]" style={{ backgroundColor: tone(24, -4), clipPath: 'polygon(0 0, 100% 0, 50% 98%)' }} />
        </div>
        <div ref={button} className="absolute inset-0 flex items-center justify-center px-4" style={{ color: launch.origin.color ?? launch.paperText }}>
          <span className="text-sm font-medium truncate">{launch.origin.label || launch.title}</span>
        </div>
      </div>
    </div>
  );
}
