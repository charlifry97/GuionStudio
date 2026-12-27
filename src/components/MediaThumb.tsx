import { useEffect, useRef, useState } from 'react';
import { Film, Images, Play } from 'lucide-react';
import { androidFileSrc, androidLan, isAndroidApp } from '../lib/androidBridge';

const SIZE = 256;

type ThumbPlugin = { thumbnail?: (o: { path: string; size: number }) => Promise<{ path: string }> };

/** Miniaturas ya pedidas en Android: ruta absoluta → URL de la miniatura (o null si no hay) */
const androidCache = new Map<string, Promise<string | null>>();

function androidThumb(absolute: string): Promise<string | null> {
  let pending = androidCache.get(absolute);
  if (!pending) {
    const plugin = androidLan() as unknown as ThumbPlugin | undefined;
    pending = plugin?.thumbnail
      ? plugin
          .thumbnail({ path: absolute, size: SIZE })
          .then(({ path }) => androidFileSrc(`file://${path.split('/').map(encodeURIComponent).join('/')}`))
          .catch(() => null)
      : Promise.resolve(null);
    androidCache.set(absolute, pending);
  }
  return pending;
}

/**
 * Miniatura de la cuadrícula de Medias. Nunca carga la foto original ni crea un
 * <video>: en el PC la pide reducida al lanzador (?thumb=256) y en Android al plugin
 * nativo. Si no se puede (sin herramientas de vídeo, formato raro…) muestra un icono.
 * El visor grande sigue usando el archivo original.
 */
export function MediaThumb({
  kind,
  path,
  root,
  media,
  original,
}: {
  kind: 'photo' | 'video';
  path: string;
  root: string;
  media: string;
  /** URL del archivo original (para SVG, que ya es ligero, y en el navegador) */
  original: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const svg = path.toLowerCase().endsWith('.svg');

  useEffect(() => {
    setFailed(false);
    setUrl(null);
    if (svg) {
      setUrl(original || null);
      return;
    }
    if (isAndroidApp()) {
      // Se pide solo cuando la miniatura entra en pantalla
      const el = box.current;
      if (!el) return;
      let alive = true;
      const io = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          io.disconnect();
          void androidThumb(`${root}/${path}`).then((u) => {
            if (!alive) return;
            if (u) setUrl(u);
            // Sin miniatura nativa (iOS): la foto original; los vídeos, con icono
            else if (kind === 'photo' && original) setUrl(original);
            else setFailed(true);
          });
        },
        { rootMargin: '200px' }
      );
      io.observe(el);
      return () => {
        alive = false;
        io.disconnect();
      };
    }
    if (media.startsWith('/gs-media/')) {
      setUrl(`${media}?p=${encodeURIComponent(`${root}/${path}`)}&thumb=${SIZE}`);
      return;
    }
    // Navegador sin lanzador: las fotos tal cual; los vídeos, con icono
    if (kind === 'photo' && original) setUrl(original);
    else setFailed(true);
  }, [kind, path, root, media, original, svg]);

  const Icon = kind === 'video' ? Film : Images;

  return (
    <div ref={box} className="absolute inset-0">
      {url && !failed ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span className="w-full h-full flex items-center justify-center text-[var(--gs-muted)]">
          <Icon className={`w-6 h-6 ${failed ? 'opacity-50' : 'opacity-25'}`} />
        </span>
      )}
      {kind === 'video' && (
        <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <span className="w-7 h-7 rounded-full bg-black/55 text-white flex items-center justify-center">
            <Play className="w-3.5 h-3.5 ml-0.5" fill="currentColor" />
          </span>
        </span>
      )}
    </div>
  );
}
