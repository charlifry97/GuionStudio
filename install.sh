#!/usr/bin/env bash
set -euo pipefail

APP_ID="io.github.charlifry97.GuionStudio"
RUNTIME_BRANCH="50"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BUILD_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/guionstudio-flatpak-build"
MANIFEST="$ROOT/io.github.charlifry97.GuionStudio.json"

if ! command -v flatpak >/dev/null 2>&1; then
    echo "Falta Flatpak. En Ubuntu instala: sudo apt install flatpak flatpak-builder" >&2
    exit 1
fi
if ! command -v flatpak-builder >/dev/null 2>&1; then
    echo "Falta Flatpak Builder. En Ubuntu instala: sudo apt install flatpak-builder" >&2
    exit 1
fi

flatpak remote-add --user --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install --user --noninteractive flathub \
    "org.gnome.Platform//$RUNTIME_BRANCH" \
    "org.gnome.Sdk//$RUNTIME_BRANCH"

flatpak-builder --user --install --force-clean "$BUILD_DIR" "$MANIFEST"
echo "GuionStudio se ha instalado para el usuario actual. Puedes abrirlo desde el menú de aplicaciones o con:"
echo "flatpak run $APP_ID"
