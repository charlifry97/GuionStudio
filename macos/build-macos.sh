#!/usr/bin/env bash
# Compila GuionStudio para Mac: GuionStudio.app dentro de un .dmg que se instala
# arrastrándolo a Aplicaciones. Se ejecuta en un Mac (o en GitHub Actions con macOS,
# ver .github/workflows/macos.yml); no necesita Xcode, solo Node, Python y las
# herramientas que trae macOS (sips, iconutil, codesign, hdiutil).
#
# Uso: bash macos/build-macos.sh        → macos/salida/GuionStudio-<versión>-mac-<arquitectura>.dmg
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
cd "$RAIZ"
VERSION="$(node -p "require('./package.json').version")"
case "$(uname -m)" in
  arm64) ARQ="apple-silicon" ;;
  *) ARQ="intel" ;;
esac
SALIDA="$RAIZ/macos/salida"
TRABAJO="$RAIZ/macos/build"
rm -rf "$SALIDA" "$TRABAJO"
mkdir -p "$SALIDA" "$TRABAJO"

echo "==> 1/5 Interfaz web"
npm ci --no-audit --no-fund
npm run build

echo "==> 2/5 Entorno de Python (pywebview + PyInstaller)"
python3 -m venv "$TRABAJO/venv"
"$TRABAJO/venv/bin/pip" install --quiet --upgrade pip
"$TRABAJO/venv/bin/pip" install --quiet "pywebview>=5.3" "pyinstaller>=6.10"

echo "==> 3/5 Icono"
ICONSET="$TRABAJO/GuionStudio.iconset"
mkdir -p "$ICONSET"
for s in 16 32 128 256 512; do
  sips -z $s $s macos/AppIcon-1024.png --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
  sips -z $((s * 2)) $((s * 2)) macos/AppIcon-1024.png --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
done
iconutil -c icns "$ICONSET" -o "$TRABAJO/GuionStudio.icns"

echo "==> 4/5 GuionStudio.app"
"$TRABAJO/venv/bin/pyinstaller" --noconfirm --clean --windowed \
  --name GuionStudio \
  --icon "$TRABAJO/GuionStudio.icns" \
  --osx-bundle-identifier io.github.guionstudio.GuionStudio \
  --paths "$RAIZ/gnome" \
  --hidden-import guionstudio \
  --add-data "$RAIZ/dist:web-dist" \
  --distpath "$TRABAJO/dist" --workpath "$TRABAJO/pyi" --specpath "$TRABAJO" \
  "$RAIZ/macos/guionstudio_mac.py"
APP="$TRABAJO/dist/GuionStudio.app"
PLIST="$APP/Contents/Info.plist"
plutil -replace CFBundleShortVersionString -string "$VERSION" "$PLIST"
plutil -replace CFBundleVersion -string "$VERSION" "$PLIST"
plutil -replace CFBundleDisplayName -string "GuionStudio" "$PLIST"
plutil -replace LSApplicationCategoryType -string "public.app-category.productivity" "$PLIST"
plutil -replace NSHumanReadableCopyright -string "Software libre con licencia GPL-3.0" "$PLIST"
plutil -replace LSMinimumSystemVersion -string "11.0" "$PLIST"
plutil -replace NSLocalNetworkUsageDescription -string \
  "GuionStudio usa la red local para sincronizar la Carpeta madre con tu móvil." "$PLIST"
# Firma «ad hoc» (sin cuenta de desarrollador): necesaria para abrirla en Mac con chip de Apple
codesign --force --deep --sign - "$APP"
codesign --verify --deep --strict "$APP"
# La app empaquetada arranca y encuentra todo lo que necesita (sin abrir ventana)
GUIONSTUDIO_SMOKE=1 "$APP/Contents/MacOS/GuionStudio"

echo "==> 5/5 Imagen de disco"
DMG_DIR="$TRABAJO/dmg"
mkdir -p "$DMG_DIR"
cp -R "$APP" "$DMG_DIR/"
ln -s /Applications "$DMG_DIR/Aplicaciones"
cat > "$DMG_DIR/Léeme.txt" <<EOF
GuionStudio $VERSION para Mac

1. Arrastra GuionStudio a la carpeta Aplicaciones.
2. La primera vez macOS avisa de que no puede comprobar el desarrollador (la app no
   está firmada con una cuenta de pago de Apple). Ábrela así:
   - Intenta abrirla una vez y pulsa «Aceptar» (o «Hecho»).
   - Ve a Ajustes del Sistema › Privacidad y seguridad y, abajo, pulsa «Abrir igualmente».
   Después se abre con normalidad.

Tus proyectos se guardan en Documentos › GuionStudio.
Para la Sincronización LAN con el móvil, permite las conexiones entrantes si macOS lo pregunta.

https://charlifry97.github.io/GuionStudio/
EOF
DMG="$SALIDA/GuionStudio-$VERSION-mac-$ARQ.dmg"
hdiutil create -volname "GuionStudio $VERSION" -srcfolder "$DMG_DIR" -ov -format UDZO "$DMG" >/dev/null
echo "Listo: $DMG ($(du -h "$DMG" | cut -f1))"
