#!/usr/bin/env bash
# Pone la página de revisión en docs/ (revisar.html y la carpeta revisar). Ejecutar en cada versión.
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules ] || npm install
rm -rf docs/revisar
npx vite build -c vite.revisar.config.ts --outDir docs --emptyOutDir=false --logLevel warn
echo "Listo: docs/revisar.html"
