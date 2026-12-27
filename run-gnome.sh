#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if [ ! -d "node_modules" ]; then
  npm install
fi

if [ ! -f "dist/index.html" ] || [ "${1:-}" = "--rebuild" ]; then
  npm run build
fi

GUIONSTUDIO_DIST="$ROOT_DIR/dist" exec python3 "$ROOT_DIR/gnome/guionstudio.py"
