#!/usr/bin/env bash
# Pone la versión actual de GuionStudio dentro de la página web (docs/prueba).
# Ejecutar en la carpeta del proyecto cada vez que sale una versión: ./crear-demo-web.sh
set -euo pipefail
cd "$(dirname "$0")"

[ -d node_modules ] || npm install
[ -f public/dictionaries/es_ES/index.dic ] || { echo "Faltan los diccionarios: ejecuta antes ./crear-deb.sh" >&2; exit 1; }
npx vite build --base=./ --outDir docs/prueba --emptyOutDir --logLevel warn
cp web/prueba-app.js docs/prueba/prueba-app.js
python3 - <<'PY'
import re
p = 'docs/prueba/index.html'
s = open(p, encoding='utf-8').read()
# El «equipo» de mentira se carga antes que el programa; los buscadores no deben listar esta página
s, n = re.subn(r'(\s*)(<script type="module")', r'\1<meta name="robots" content="noindex" />\1<script src="./prueba-app.js"></script>\1\2', s, count=1)
assert n == 1, 'index.html ha cambiado: no se encuentra el programa'
open(p, 'w', encoding='utf-8').write(s)
PY
echo "Listo: docs/prueba con GuionStudio $(node -p "require('./package.json').version")"
