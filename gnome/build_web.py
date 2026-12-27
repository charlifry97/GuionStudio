#!/usr/bin/env python3
"""Build Vite dist/ during Meson build, or install it cleanly during meson install."""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path


def ensure_built(source_root: Path) -> Path:
    dist_dir = source_root / "dist"
    npm = shutil.which("npm")
    if npm:
        node_modules = source_root / "node_modules"
        if not node_modules.exists():
            print("Instalando dependencias de Node.js...")
            subprocess.check_call([npm, "install"], cwd=source_root)
        print("Compilando GuionStudio con Vite...")
        subprocess.check_call([npm, "run", "build"], cwd=source_root)
    elif not (dist_dir / "index.html").is_file():
        print(
            "Error: no se encontró 'npm' ni una carpeta 'dist/' ya compilada.\n"
            "Instala Node.js (20.19+) y ejecuta 'npm install && npm run build'.",
            file=sys.stderr,
        )
        raise SystemExit(1)
    return dist_dir


def main() -> int:
    mode = sys.argv[1]
    source_root = Path(sys.argv[2]).resolve()

    if mode == "build":
        stamp_file = Path(sys.argv[3]).resolve()
        ensure_built(source_root)
        stamp_file.parent.mkdir(parents=True, exist_ok=True)
        stamp_file.write_text("ok\n", encoding="utf-8")
        return 0

    if mode == "install":
        rel_dest = sys.argv[3]
        dist_dir = source_root / "dist"
        if not (dist_dir / "index.html").is_file():
            dist_dir = ensure_built(source_root)

        prefix = os.environ.get("MESON_INSTALL_DESTDIR_PREFIX") or os.environ.get(
            "MESON_INSTALL_PREFIX", "/usr/local"
        )
        dest_dir = Path(prefix) / rel_dest
        if dest_dir.exists():
            shutil.rmtree(dest_dir)
        dest_dir.parent.mkdir(parents=True, exist_ok=True)
        shutil.copytree(dist_dir, dest_dir)
        print(f"Bundle instalado en {dest_dir}")
        return 0

    print(f"Modo desconocido: {mode}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
