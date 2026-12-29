// GuionStudio dentro de la página web: se carga antes que el programa (ver crear-demo-web.sh).
// Es el programa real, sin cambios; aquí solo se le da un «equipo» de mentira: memoria que se
// borra al recargar, una Carpeta madre de ejemplo y, con ?d=movil, una pantalla de teléfono.
(() => {
  const movil = new URLSearchParams(location.search).get('d') === 'movil';

  // 1. Nada se guarda en el navegador de quien visita la página
  const memory = () => {
    const m = new Map();
    return {
      get length() { return m.size; },
      key: (i) => [...m.keys()][i] ?? null,
      getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
      setItem: (k, v) => void m.set(String(k), String(v)),
      removeItem: (k) => void m.delete(String(k)),
      clear: () => m.clear(),
    };
  };
  for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { value: memory(), configurable: true });
  sessionStorage.setItem('guionstudio.host', 'pywebview');
  localStorage.setItem('guionstudio.ui.lang.v1', JSON.stringify('es'));
  localStorage.setItem('guionstudio.lan.identity.v1', JSON.stringify({ device: movil ? 'Móvil de Lucía' : 'PC de Lucía', author: 'Lucía Vega' }));

  // 2. Escritorio o teléfono, sea cual sea la pantalla real
  const mm = window.matchMedia.bind(window);
  const fixed = (q, matches) => ({ matches, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false });
  window.matchMedia = (q) => {
    if (/pointer:\s*coarse|hover:\s*none/.test(q)) return fixed(q, movil);
    if (/pointer:\s*fine|hover:\s*hover/.test(q)) return fixed(q, !movil);
    if (/prefers-color-scheme:\s*dark/.test(q)) return fixed(q, false);
    return mm(q);
  };
  const size = movil ? [375, 778] : [1440, 810];
  for (const [k, v] of [['width', size[0]], ['height', size[1]], ['availWidth', size[0]], ['availHeight', size[1]]])
    Object.defineProperty(screen, k, { get: () => v, configurable: true });

  // 3. Convivencia con la página: no la desplaza, no le quita el foco y no pregunta al salir
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (o) {
    if (!window.gsRecorrido) focus.call(this, { ...o, preventScroll: true });
  };
  // En el recorrido la hoja no salta en busca del cursor (salvo un momento, para enseñar un error)
  const scrollBy = Element.prototype.scrollBy;
  Element.prototype.scrollBy = function (...a) {
    if (!window.gsRecorrido || performance.now() < (window.gsLibre ?? 0)) scrollBy.apply(this, a);
  };
  const listen = window.addEventListener;
  window.addEventListener = function (type, ...rest) {
    if (type !== 'beforeunload') listen.call(window, type, ...rest);
  };

  // 4. Rutas: los diccionarios viven junto al programa y las fotos, en las capturas de la página
  const MEDIA = 'gs-prueba-media';
  const mediaUrl = (v) => (typeof v === 'string' && v.startsWith(MEDIA) ? '../capturas/medias/' + new URLSearchParams(v.split('?')[1]).get('p').split('/').pop() : v);
  const fetch0 = window.fetch.bind(window);
  window.fetch = (url, o) => typeof url === 'string' && url.startsWith('/api/') ? Promise.reject(new TypeError('Sin servidor local')) : fetch0(typeof url === 'string' && url.startsWith('/dictionaries/') ? '.' + url : mediaUrl(url), o);
  const attr = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (k, v) {
    attr.call(this, k, k === 'src' ? mediaUrl(v) : v);
  };

  // React también asigna «src» como propiedad en las imágenes
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src, set(v) { src.set.call(this, mediaUrl(v)); } });

  // 5. Carpeta madre de ejemplo, en memoria
  const enc = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const DIRS = ['Argumento', 'Escaleta', 'Guion', 'Investigación', 'Locaciones', 'Logline', 'Personajes', 'Producción', 'Referencias', 'Sinopsis', 'Storyline'];
  const PHOTOS = ['bosque-cercano.jpg', 'cartel-del-pantano.jpg', 'castillo-de-duloc.jpg', 'pantano-amanecer.jpg', 'pantano-amanecer.mp4', 'torre-del-dragon.jpg'];
  const SIN = 'Shrek, un ogro solitario que vive feliz en su pantano, ve su tranquilidad rota cuando Lord Farquaad destierra allí a las criaturas de cuento. Para recuperar su hogar acepta rescatar a la princesa Fiona, acompañado de un burro que no para de hablar.';
  const SHREK = {
    'Guion/Shrek_v1.txt': 'EXT. PANTANO DE SHREK - DÍA\n\nUn pantano tranquilo y fangoso.\n\nSHREK\nAsí me gusta.',
    'Guion/Shrek_v2.txt': 'EXT. PANTANO DE SHREK - DÍA\n\nUn pantano tranquilo y fangoso. SHREK, un ogro enorme, se ducha en barro.\n\nSHREK\n(satisfecho)\nAsí me gusta. Paz y silencio.',
    'Sinopsis/Sinopsis_v1.txt': SIN,
    'Sinopsis/Sinopsis_v1 copia.txt': SIN,
    'Sinopsis/Sinopsis_v2.txt': SIN.replace('feliz', 'muy tranquilo, lejos de todos,') + ' Por el camino descubre que ya no quiere estar solo.',
    'Logline/Logline_v1.txt': 'Un ogro gruñón debe rescatar a una princesa para recuperar su pantano.',
    'Personajes/Shrek.txt': 'Ogro enorme y solitario. Quiere que lo dejen en paz; necesita que lo quieran.',
    'Personajes/Fiona.txt': 'Princesa que guarda un secreto desde niña.',
    'Personajes/Burro.txt': 'Habla sin parar. No tiene a dónde ir.',
    'Locaciones/Pantano.txt': 'Barro, niebla y carteles que avisan: cuidado, ogro.',
    'Producción/Plan de rodaje.txt': 'Día 1: pantano. Día 2: bosque. Día 3: castillo.',
  };
  const projects = new Map();
  const project = (name) => {
    if (!projects.has(name)) {
      const files = new Map();
      if (/shrek/i.test(name)) Object.entries(SHREK).forEach(([p, t]) => files.set(p, { data: enc(t), mtime: p.includes('copia') ? 9000 : 1000 }));
      PHOTOS.forEach((p) => files.set('Referencias/' + p, { data: enc(p), mtime: 1000 }));
      projects.set(name, { dirs: new Set(DIRS), files });
    }
    return projects.get(name);
  };
  const split = (p) => { const i = p.lastIndexOf('/'); return [p.slice(0, i + 1), p.slice(i + 1)]; };
  const freeName = (files, path) => {
    if (!files.has(path)) return path;
    const [, base, ext] = path.match(/^(.*?)(\.[^./]+)?$/);
    const stem = base.replace(/_v\d+$/, '');
    let n = 1;
    while (files.has(`${stem}_v${n}${ext ?? ''}`)) n++;
    return `${stem}_v${n}${ext ?? ''}`;
  };
  const LAN = { running: true, code: '482 915', port: 47831, addresses: ['192.168.1.34'], events: [], paired: ['Móvil de Lucía'], name: 'PC de Lucía', identity: { device: 'PC de Lucía', author: 'Lucía Vega' }, incomingBase: false, transfer: null };

  const answer = (r) => {
    const action = r.action ?? 'list';
    if (action === 'lan-take-base') return { base: '' };
    if (action.startsWith('lan-')) return LAN;
    if (action.startsWith('app-update')) return { state: 'uptodate', current: r.current, latest: r.current };
    const { dirs, files } = project(r.project ?? '');
    const need = (p) => { if (!files.has(p)) throw new Error('El archivo ya no existe'); return files.get(p); };
    let notice = '';
    const extra = {};
    if (action === 'create') dirs.add((r.parent ? r.parent + '/' : '') + String(r.name).trim());
    else if (action === 'read') { const f = need(r.path); extra.data = f.data; extra.mtime = f.mtime; }
    else if (action === 'save' || action === 'overwrite') {
      const path = action === 'save' ? freeName(files, (r.folder ? r.folder + '/' : '') + r.name) : r.path;
      const mtime = Date.now();
      files.set(path, { data: r.data ?? '', mtime });
      extra.saved = path; extra.mtime = mtime;
    } else if (action === 'rename') {
      const f = need(r.path), to = freeName(files, split(r.path)[0] + r.name);
      files.delete(r.path); files.set(to, f); extra.saved = to;
    } else if (action === 'delete') {
      for (const p of [...files.keys()]) if (p === r.path || p.startsWith(r.path + '/')) files.delete(p);
      for (const d of [...dirs]) if (d === r.path || d.startsWith(r.path + '/')) dirs.delete(d);
      notice = `«${split(r.path)[1]}» se ha movido a la papelera`;
    } else if (action === 'reorder') {
      const prefix = r.folder ? r.folder + '/' : '', stem = split(r.folder || 'Archivo')[1];
      const moved = JSON.parse(r.order ?? '[]').filter((n) => files.has(prefix + n)).map((n, i) => [prefix + n, `${prefix}${stem}_v${i + 1}${(n.match(/\.[^.]+$/) ?? [''])[0]}`, files.get(prefix + n)]);
      moved.forEach(([from]) => files.delete(from));
      moved.forEach(([, to, f]) => files.set(to, f));
      extra.renamed = Object.fromEntries(moved.map(([from, to]) => [from, to]).filter(([a, b]) => a !== b));
      notice = 'Versiones numeradas según su posición';
    } else if (action === 'export') notice = 'En esta prueba no se guardan archivos: descarga GuionStudio para exportar tu proyecto';
    else if (action !== 'list') throw new Error('Esto solo funciona con GuionStudio instalado');
    const entries = [...[...dirs].map((path) => ({ path, dir: true })), ...[...files.keys()].map((path) => ({ path, dir: false }))];
    entries.sort((a, b) => a.path.localeCompare(b.path, 'es'));
    return { root: '/Documentos/GuionStudio/' + (r.project || 'Proyecto') + '/Carpeta madre', notice, media: MEDIA, entries, ...extra };
  };
  window.pywebview = { api: { folders: async (msg) => {
    try { return JSON.stringify({ ok: true, reply: answer(JSON.parse(msg)) }); }
    catch (e) { return JSON.stringify({ ok: false, error: e.message }); }
  } } };
})();
