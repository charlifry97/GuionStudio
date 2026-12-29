#!/usr/bin/env bash
# Ejecutar en la carpeta del proyecto: ./crear-deb.sh
# De prueba: ./crear-deb.sh '~prueba1' (la definitiva, sin sufijo, se instala encima)
set -euo pipefail
cd "$(dirname "$0")"

[ -d node_modules ] || npm install
for par in es_ES:es es_MX:es-mx es_AR:es-ar en_US:en en_GB:en-gb fr_FR:fr pt_BR:pt it_IT:it; do
  d="public/dictionaries/${par%:*}"
  mkdir -p "$d"
  cp -L node_modules/dictionary-"${par#*:}"/index.{aff,dic} "$d/"
  cp node_modules/dictionary-"${par#*:}"/license "$d/" 2>/dev/null || true
done
npm run build

ver=$(sed -n "s/.*version: '\([0-9.]*\)'.*/\1/p" meson.build | head -1)${1:-}
R=$(mktemp -d); trap 'rm -rf "$R"' EXIT; chmod 755 "$R"
install -Dm755 gnome/guionstudio.py "$R/usr/bin/guionstudio"
mkdir -p "$R/usr/share/guionstudio" "$R/DEBIAN"
cp -r dist "$R/usr/share/guionstudio/dist"
install -Dm644 gnome/*.desktop -t "$R/usr/share/applications"
install -Dm644 gnome/*.svg -t "$R/usr/share/icons/hicolor/scalable/apps"
cat > "$R/DEBIAN/control" <<EOF
Package: guionstudio
Version: $ver
Section: editors
Priority: optional
Architecture: all
Depends: python3 (>= 3.9), python3-gi, gir1.2-gtk-4.0 (>= 4.10), gir1.2-adw-1 (>= 1.4), gir1.2-webkit-6.0, poppler-utils
Recommends: gstreamer1.0-libav, gstreamer1.0-plugins-good
Maintainer: Carlos <carlos@localhost>
Description: Editor de guiones audiovisuales
 Editor con escaleta, desarrollo de historia, corrector y exportacion.
EOF
chmod -R u=rwX,go=rX "$R/usr"
dpkg-deb --root-owner-group --build "$R" "guionstudio_${ver}_all.deb"
