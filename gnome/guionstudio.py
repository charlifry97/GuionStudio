#!/usr/bin/env python3
"""Native GNOME wrapper for GuionStudio using GTK4, Libadwaita, and WebKitGTK 6.0.

Also exposes a localhost-only bridge (/api/local/*) so the native desktop window
discovers real .guion/.fountain projects in ~/Documentos (and subfolders), reads
legacy recents/recovery files from older native & Flatpak GuionStudio installs,
and writes saves atomically back to the user's real files on disk.
"""

from __future__ import annotations

import functools
import http.server
import base64
import io
import zipfile
import json
import mimetypes
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import re
import secrets
from pathlib import Path
from typing import Any, Optional

APP_ID = "io.github.guionstudio.GuionStudio"
APP_TITLE = "GuionStudio"
DEFAULT_PORT = 41731
MAX_FILE_BYTES = 12 * 1024 * 1024  # 12 MB safety cap per script/project

SKIP_DIR_NAMES = {
    ".git",
    "node_modules",
    "__pycache__",
    "dist",
    "build",
    "webcache",
    "webdata",
    "downloads",
    "cache",
    ".flatpak-builder",
}

PROJECT_EXTS = {".guion", ".fountain", ".json"}
TEXT_OPEN_EXTS = {".guion", ".fountain", ".json", ".txt", ".fdx"}

# Ensure Hunspell dictionary files and JS/CSS assets have proper MIME types.
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("application/json", ".json")
mimetypes.add_type("text/plain; charset=utf-8", ".aff")
mimetypes.add_type("text/plain; charset=utf-8", ".dic")
mimetypes.add_type("image/svg+xml", ".svg")

IS_WINDOWS = sys.platform == "win32"


def run_quiet(command: list[str], **kwargs) -> subprocess.CompletedProcess:
    """subprocess.run sin que Windows abra una consola negra encima de la ventana."""
    if IS_WINDOWS:
        kwargs.setdefault("creationflags", getattr(subprocess, "CREATE_NO_WINDOW", 0))
    return subprocess.run(command, **kwargs)


def host_name() -> str:
    """Nombre del equipo (os.uname no existe en Windows)."""
    import platform
    import socket

    return platform.node() or socket.gethostname() or "PC"


def find_dist_dir() -> Optional[Path]:
    env_dist = os.environ.get("GUIONSTUDIO_DIST")
    candidates = []
    if env_dist:
        candidates.append(Path(env_dist))

    here = Path(__file__).resolve().parent
    candidates.extend(
        [
            here / "web-dist",
            here / "dist",
            here.parent / "web-dist",
            here.parent / "dist",
            here.parent / "share" / "guionstudio" / "web-dist",
            here.parent / "share" / "guionstudio" / "dist",
            Path("/usr/share/guionstudio/web-dist"),
            Path("/usr/share/guionstudio/dist"),
            Path("/usr/local/share/guionstudio/web-dist"),
            Path("/usr/local/share/guionstudio/dist"),
            Path.cwd() / "dist",
        ]
    )

    for path in candidates:
        if (path / "index.html").is_file():
            return path
    return None


def _unique_existing_dirs(paths: list[Path]) -> list[Path]:
    seen: set[str] = set()
    out: list[Path] = []
    for p in paths:
        try:
            resolved = p.resolve()
        except OSError:
            continue
        key = str(resolved)
        if key not in seen and resolved.is_dir():
            seen.add(key)
            out.append(resolved)
    return out


def get_docs_roots() -> list[Path]:
    home = Path.home()
    candidates = [home / "Documentos", home / "Documents"]
    env_docs = os.environ.get("GUIONSTUDIO_DOCS_DIR")
    if env_docs:
        candidates.insert(0, Path(env_docs))
    # Try XDG user-dirs if GLib is already loaded
    try:
        from gi.repository import GLib

        xdg_docs = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOCUMENTS)
        if xdg_docs:
            candidates.insert(0, Path(xdg_docs))
    except Exception:
        pass
    return _unique_existing_dirs(candidates)


def get_legacy_roots() -> list[Path]:
    home = Path.home()
    return _unique_existing_dirs(
        [
            home / ".config" / "guionstudio",
            home / ".local" / "share" / "guionstudio",
            home / ".var" / "app" / "io.github.charlifry97.GuionStudio" / "config" / "guionstudio",
            home / ".var" / "app" / "io.github.charlifry97.GuionStudio" / "data" / "guionstudio",
        ]
    )


def _is_within(path: Path, roots: list[Path]) -> bool:
    try:
        rp = path.resolve()
    except OSError:
        return False
    for root in roots:
        try:
            rp.relative_to(root)
            return True
        except ValueError:
            continue
    return False


def _looks_like_project_dict(data: Any) -> bool:
    if not isinstance(data, dict):
        return False
    if data.get("application") == "GuionStudio":
        return True
    if "content" in data and ("story_sections" in data or "highlights" in data or "metadata" in data):
        return True
    return False


def _extract_title_from_json(data: dict[str, Any], fallback: str) -> str:
    title = data.get("title")
    if isinstance(title, str) and title.strip():
        return title.strip()
    meta = data.get("metadata")
    if isinstance(meta, dict):
        mt = meta.get("titulo")
        if isinstance(mt, str) and mt.strip():
            return mt.strip()
    return fallback


def _extract_paths_from_legacy_json(data: Any) -> list[str]:
    found: list[str] = []
    if isinstance(data, list):
        for item in data:
            if isinstance(item, str) and item.startswith("/"):
                found.append(item)
            elif isinstance(item, dict):
                for key in ("path", "file", "file_path", "filepath", "filePath", "uri"):
                    val = item.get(key)
                    if isinstance(val, str) and val:
                        found.append(val)
    elif isinstance(data, dict):
        for key in ("recent", "recents", "recent_projects", "recentProjects", "files"):
            val = data.get(key)
            if isinstance(val, (list, dict)):
                found.extend(_extract_paths_from_legacy_json(val))
    cleaned: list[str] = []
    for raw in found:
        if raw.startswith("file://"):
            raw = urllib.parse.unquote(urllib.parse.urlparse(raw).path)
        if raw.startswith("/"):
            cleaned.append(raw)
    return cleaned


def _relative_folder(path: Path, docs_roots: list[Path]) -> str:
    parent = path.parent
    for root in docs_roots:
        try:
            rel = parent.relative_to(root)
            s = str(rel)
            return root.name if s == "." else f"{root.name}/{s}"
        except ValueError:
            continue
    return str(parent)


class LocalBridgeState:
    # carpetas.json de la app: a su lado está la lista de guiones recibidos
    places: Path | None = None

    def _is_received(self, target: Path) -> bool:
        return self.places is not None and target.parent.is_dir() and str(target.resolve()) in _received(self.places)[1]

    def __init__(self) -> None:
        self.docs_roots = get_docs_roots()
        self.legacy_roots = get_legacy_roots()
        self.lock = threading.Lock()
        self.allowed_read_files: set[str] = set()

    def scan(self) -> dict[str, Any]:
        self.docs_roots = get_docs_roots()
        self.legacy_roots = get_legacy_roots()
        projects_by_path: dict[str, dict[str, Any]] = {}
        recovery_by_id: dict[str, dict[str, Any]] = {}
        legacy_recent_paths: list[str] = []
        allowed: set[str] = set()

        def register_project_file(p: Path, source: str) -> None:
            try:
                rp = p.resolve()
            except OSError:
                return
            key = str(rp)
            if key in projects_by_path:
                return
            try:
                st = rp.stat()
            except OSError:
                return
            if not rp.is_file() or st.st_size > MAX_FILE_BYTES:
                return
            ext = rp.suffix.lower()
            if ext not in TEXT_OPEN_EXTS:
                return

            title = rp.stem
            reviewing = None
            if ext in {".guion", ".json"}:
                try:
                    raw = rp.read_text(encoding="utf-8", errors="replace")
                    parsed = json.loads(raw)
                    if ext == ".json" and not _looks_like_project_dict(parsed):
                        return
                    if isinstance(parsed, dict):
                        title = _extract_title_from_json(parsed, rp.stem)
                        # El guion de otra persona: solo de quién es y para qué, no su contenido
                        rev = parsed.get("reviewing")
                        if isinstance(rev, dict):
                            reviewing = {k: str(rev.get(k) or "")[:200] for k in ("id", "from", "mode")}
                except Exception:
                    if ext == ".json":
                        return

            allowed.add(key)
            projects_by_path[key] = {
                "path": key,
                "name": rp.name,
                "folder": _relative_folder(rp, self.docs_roots),
                "title": title,
                "updatedAt": int(st.st_mtime * 1000),
                "size": st.st_size,
                "source": source,
                **({"reviewing": reviewing} if reviewing else {}),
            }

        # 1. Scan ~/Documentos (and subfolders) recursively
        for root in self.docs_roots:
            for dirpath, dirnames, filenames in os.walk(root):
                dirnames[:] = [
                    d
                    for d in dirnames
                    if not d.startswith(".") and d.lower() not in SKIP_DIR_NAMES
                ]
                for fname in filenames:
                    if fname.startswith("."):
                        continue
                    fp = Path(dirpath) / fname
                    if fp.suffix.lower() in PROJECT_EXTS:
                        register_project_file(fp, "docs")

        # 2. Read legacy native & Flatpak config/data directories (strictly read-only)
        for root in self.legacy_roots:
            for dirpath, dirnames, filenames in os.walk(root):
                dirnames[:] = [
                    d for d in dirnames if d.lower() not in SKIP_DIR_NAMES
                ]
                for fname in filenames:
                    fp = Path(dirpath) / fname
                    ext = fp.suffix.lower()
                    if ext not in {".json", ".guion"}:
                        continue
                    try:
                        st = fp.stat()
                        if st.st_size > MAX_FILE_BYTES:
                            continue
                        raw = fp.read_text(encoding="utf-8", errors="replace")
                        parsed = json.loads(raw)
                    except Exception:
                        continue

                    # Legacy recent file pointers
                    lower_name = fname.lower()
                    if "recent" in lower_name or "setting" in lower_name or "config" in lower_name:
                        legacy_recent_paths.extend(_extract_paths_from_legacy_json(parsed))

                    # Legacy recovery/autosave draft
                    if isinstance(parsed, dict):
                        proj = None
                        base_file = ""
                        saved_at = int(st.st_mtime * 1000)
                        rec_title = fp.stem

                        if isinstance(parsed.get("project"), dict) and _looks_like_project_dict(
                            parsed["project"]
                        ):
                            proj = parsed["project"]
                            base_file = str(
                                parsed.get("base_file")
                                or parsed.get("baseFile")
                                or parsed.get("path")
                                or ""
                            )
                            ts = parsed.get("saved_at") or parsed.get("savedAt")
                            if isinstance(ts, (int, float)):
                                saved_at = int(ts * 1000) if ts < 1e11 else int(ts)
                            tval = parsed.get("title")
                            rec_title = (
                                tval.strip()
                                if isinstance(tval, str) and tval.strip()
                                else _extract_title_from_json(proj, fp.stem)
                            )
                        elif _looks_like_project_dict(parsed) and (
                            isinstance(parsed.get("recovery"), dict)
                            or "recover" in dirpath.lower()
                            or "autosave" in dirpath.lower()
                            or "backup" in dirpath.lower()
                            or "recover" in lower_name
                            or "autosave" in lower_name
                        ):
                            proj = parsed
                            meta_rec = parsed.get("recovery")
                            if isinstance(meta_rec, dict):
                                base_file = str(meta_rec.get("base_file") or "")
                                ts = meta_rec.get("saved_at")
                                if isinstance(ts, (int, float)):
                                    saved_at = int(ts * 1000) if ts < 1e11 else int(ts)
                            rec_title = _extract_title_from_json(proj, fp.stem)

                        if proj is not None:
                            rec_id = f"legacy-{fp.resolve()}"
                            recovery_by_id[rec_id] = {
                                "id": rec_id,
                                "title": rec_title,
                                "savedAt": saved_at,
                                "baseFile": base_file or fp.name,
                                "project": proj,
                                "sourcePath": str(fp.resolve()),
                            }

        # 3. Register existing files referenced by legacy recents
        for raw_path in legacy_recent_paths:
            p = Path(raw_path)
            if p.is_file():
                register_project_file(p, "legacy-recent")

        with self.lock:
            self.allowed_read_files = allowed

        projects = sorted(projects_by_path.values(), key=lambda x: x["updatedAt"], reverse=True)
        recoveries = sorted(recovery_by_id.values(), key=lambda x: x["savedAt"], reverse=True)

        return {
            "docsRoots": [str(r) for r in self.docs_roots],
            "legacyRoots": [str(r) for r in self.legacy_roots],
            "projects": projects,
            "recoveries": recoveries,
        }

    def can_read(self, target: Path) -> bool:
        try:
            key = str(target.resolve())
        except OSError:
            return False
        with self.lock:
            if key in self.allowed_read_files:
                return True
        return _is_within(target, self.docs_roots) or _is_within(target, self.legacy_roots) or self._is_received(target)

    def can_write(self, target: Path) -> bool:
        # Strictly allow saving back only to real project files inside docs_roots
        # or files already discovered from legacy recents with .guion/.fountain/.txt extension.
        if target.suffix.lower() not in {".guion", ".fountain", ".txt"}:
            return False
        if _is_within(target, self.docs_roots):
            return True
        try:
            key = str(target.resolve())
        except OSError:
            return False
        with self.lock:
            if key in self.allowed_read_files:
                return True
        return self._is_received(target)


# Fotos y vídeos de las Carpetas madre que ha abierto la app. Solo se sirven con
# esta clave, que cambia en cada arranque, y solo desde esas carpetas.
MEDIA_TOKEN = secrets.token_urlsafe(18)
MEDIA_ROOTS: set[Path] = set()
MEDIA_EXTS = {
    ".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".svg", ".avif",
    ".mp4", ".m4v", ".webm", ".mov", ".mkv", ".ogv", ".avi",
}
VIDEO_EXTS = {".mp4", ".m4v", ".webm", ".mov", ".mkv", ".ogv", ".avi"}

# Miniaturas de Medias: la cuadrícula pide ?thumb=256 y recibe un JPEG pequeño en vez
# de la foto original (que, decodificada, puede ocupar decenas de MB). Se guardan en
# ~/.cache/guionstudio/thumbs con clave ruta + fecha de modificación + tamaño.
THUMB_LIMIT = threading.BoundedSemaphore(2)  # como mucho dos a la vez (ffmpeg pesa)
THUMB_MAX_FILES = 800


def _thumb_dir() -> Path:
    base = os.environ.get("XDG_CACHE_HOME") or str(Path.home() / ".cache")
    return Path(base) / "guionstudio" / "thumbs"


def _prune_thumbs(folder: Path) -> None:
    files = sorted(folder.glob("*.jpg"), key=lambda f: f.stat().st_mtime)
    for old in files[: max(0, len(files) - THUMB_MAX_FILES)]:
        old.unlink(missing_ok=True)


def make_thumbnail(target: Path, size: int) -> Path | None:
    """JPEG reducido (lado mayor = size) de una foto o un vídeo; None si no se puede."""
    import hashlib

    size = max(64, min(512, size))
    stat = target.stat()
    key = hashlib.sha1(f"{target}|{stat.st_mtime_ns}|{stat.st_size}|{size}".encode()).hexdigest()
    folder = _thumb_dir()
    out = folder / f"{key}.jpg"
    if out.exists():
        return out
    folder.mkdir(parents=True, exist_ok=True)
    temporary = folder / f".{key}.{threading.get_ident()}.jpg"
    with THUMB_LIMIT:
        if out.exists():
            return out
        try:
            if target.suffix.lower() in VIDEO_EXTS:
                if shutil.which("ffmpegthumbnailer"):
                    command = ["ffmpegthumbnailer", "-i", str(target), "-o", str(temporary),
                               "-s", str(size), "-q", "8", "-t", "10%"]
                elif shutil.which("ffmpeg"):
                    command = ["ffmpeg", "-v", "error", "-ss", "0.5", "-i", str(target), "-frames:v", "1",
                               "-vf", f"scale={size}:{size}:force_original_aspect_ratio=decrease",
                               "-q:v", "5", "-y", str(temporary)]
                elif sys.platform == "darwin" and shutil.which("qlmanage"):
                    # macOS: la vista previa del sistema saca un fotograma en PNG; sips lo pasa a JPEG
                    with tempfile.TemporaryDirectory() as frames:
                        subprocess.run(["qlmanage", "-t", "-s", str(size), "-o", frames, str(target)],
                                       capture_output=True, timeout=20, check=True)
                        made = next(Path(frames).glob("*.png"), None)
                        if made is None:
                            return None
                        subprocess.run(["sips", "-s", "format", "jpeg", str(made), "--out", str(temporary)],
                                       capture_output=True, timeout=20, check=True)
                    command = None
                else:
                    return None  # sin herramientas: la cuadrícula muestra el icono de vídeo
                if command:
                    run_quiet(command, capture_output=True, timeout=20, check=True)
            elif IS_WINDOWS:
                # Windows: Pillow va dentro de la app (respeta la orientación de la foto)
                from PIL import Image, ImageOps

                with Image.open(target) as image:
                    image = ImageOps.exif_transpose(image)
                    image.thumbnail((size, size))
                    if image.mode in ("RGBA", "LA", "P"):  # JPEG no tiene transparencia: fondo blanco
                        image = image.convert("RGBA")
                        flat = Image.new("RGB", image.size, (255, 255, 255))
                        flat.paste(image, mask=image.getchannel("A"))
                        image = flat
                    image.convert("RGB").save(temporary, "JPEG", quality=82)
            elif sys.platform == "darwin":
                # macOS: sips viene con el sistema (respeta la orientación de la foto)
                subprocess.run(
                    ["sips", "-Z", str(size), "-s", "format", "jpeg", "-s", "formatOptions", "82",
                     str(target), "--out", str(temporary)],
                    capture_output=True, timeout=20, check=True,
                )
            else:
                import gi

                gi.require_version("GdkPixbuf", "2.0")
                from gi.repository import GdkPixbuf

                pixbuf = GdkPixbuf.Pixbuf.new_from_file_at_scale(str(target), size, size, True)
                pixbuf = pixbuf.apply_embedded_orientation() or pixbuf
                if pixbuf.get_has_alpha():  # JPEG no tiene transparencia: fondo blanco
                    flat = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, False, 8, pixbuf.get_width(), pixbuf.get_height())
                    flat.fill(0xFFFFFFFF)
                    pixbuf.composite(flat, 0, 0, pixbuf.get_width(), pixbuf.get_height(), 0, 0, 1, 1,
                                     GdkPixbuf.InterpType.BILINEAR, 255)
                    pixbuf = flat
                pixbuf.savev(str(temporary), "jpeg", ["quality"], ["82"])
            if not temporary.exists() or temporary.stat().st_size == 0:
                return None
            temporary.replace(out)
            _prune_thumbs(folder)
            return out
        except Exception:
            return None
        finally:
            temporary.unlink(missing_ok=True)


class QuietSPAHandler(http.server.SimpleHTTPRequestHandler):
    """Serve Vite dist/ statically and handle localhost-only /api/local/* endpoints."""

    # HTTP/1.1 (conexión persistente): sin ella, el reproductor de vídeo de WebKit
    # da por terminado el vídeo a los pocos segundos. Toda respuesta lleva su tamaño.
    protocol_version = "HTTP/1.1"

    def __init__(self, *args, bridge: LocalBridgeState, **kwargs):
        self.bridge = bridge
        super().__init__(*args, **kwargs)

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return

    def _send_json(self, code: int, payload: Any) -> None:
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _from_window(self) -> bool:
        """Solo la ventana del programa: ni otra web abierta en el navegador ni un dominio que apunte a este equipo."""
        port = self.server.server_address[1]
        own = {f"127.0.0.1:{port}", f"localhost:{port}"}
        origin = self.headers.get("Origin")
        return (
            self.headers.get("Host", "") in own
            and (origin is None or origin in {f"http://{h}" for h in own})
            and self.headers.get("Sec-Fetch-Site", "same-origin") in ("same-origin", "none")
        )

    def do_GET(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith(("/api/", "/gs-media/")) and not self._from_window():
            self._send_json(403, {"error": "Not allowed"})
            return
        if parsed.path == "/api/local/status":
            self._send_json(
                200,
                {
                    "native": True,
                    "docsRoots": [str(r) for r in self.bridge.docs_roots],
                    "legacyRoots": [str(r) for r in self.bridge.legacy_roots],
                },
            )
            return

        if parsed.path == "/api/local/scan":
            try:
                self._send_json(200, self.bridge.scan())
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            return

        if parsed.path == f"/gs-media/{MEDIA_TOKEN}":
            query = urllib.parse.parse_qs(parsed.query)
            thumb = query.get("thumb", [""])[0]
            self._send_media(query.get("p", [""])[0], int(thumb) if thumb.isdigit() else 0)
            return

        if parsed.path == "/api/local/file":
            qs = urllib.parse.parse_qs(parsed.query)
            raw_path = (qs.get("path") or [""])[0]
            if not raw_path:
                self._send_json(400, {"error": "Missing path"})
                return
            target = Path(raw_path)
            if not target.is_file() or not self.bridge.can_read(target):
                self._send_json(403, {"error": "File not accessible"})
                return
            try:
                st = target.stat()
                if st.st_size > MAX_FILE_BYTES:
                    self._send_json(413, {"error": "File too large"})
                    return
                content = target.read_text(encoding="utf-8", errors="replace")
                self._send_json(
                    200,
                    {
                        "path": str(target.resolve()),
                        "name": target.name,
                        "updatedAt": int(st.st_mtime * 1000),
                        "raw": content,
                    },
                )
            except Exception as exc:
                self._send_json(500, {"error": str(exc)})
            return

        super().do_GET()

    def _send_media(self, raw: str, thumb: int = 0) -> None:
        """Sirve una foto o un vídeo por partes (Range), para poder avanzar en los vídeos.
        Con thumb (px) sirve en su lugar una miniatura JPEG para la cuadrícula."""
        try:
            target = Path(raw).resolve()
        except (OSError, ValueError):
            target = None
        allowed = target is not None and any(root in target.parents for root in MEDIA_ROOTS)
        if not allowed or not target.is_file() or target.suffix.lower() not in MEDIA_EXTS:
            self.send_error(404)
            return
        if thumb:
            small = make_thumbnail(target, thumb)
            if small is None:
                self.send_error(404)
                return
            body = small.read_bytes()
            self.send_response(200)
            self.send_header("Content-Type", "image/jpeg")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "private, max-age=86400")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
            return
        size = target.stat().st_size
        start, end, status = 0, size - 1, 200
        match = re.match(r"bytes=(\d*)-(\d*)$", self.headers.get("Range", "").strip())
        if match and size:
            if match.group(1):
                start = int(match.group(1))
                end = int(match.group(2)) if match.group(2) else size - 1
            else:
                start = max(0, size - int(match.group(2) or 0))
            end = min(end, size - 1)
            if start > end:
                self.send_response(416)
                self.send_header("Content-Range", f"bytes */{size}")
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            status = 206
        self.send_response(status)
        self.send_header("Content-Type", mimetypes.guess_type(target.name)[0] or "application/octet-stream")
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(max(0, end - start + 1)))
        self.send_header("Cache-Control", "private, max-age=300")
        if status == 206:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()
        if self.command == "HEAD":
            return
        try:
            with target.open("rb") as source:
                source.seek(start)
                left = end - start + 1
                while left > 0:
                    chunk = source.read(min(1 << 20, left))
                    if not chunk:
                        break
                    self.wfile.write(chunk)
                    left -= len(chunk)
        except (BrokenPipeError, ConnectionResetError):
            pass  # el visor dejó de pedirlo (cambio de archivo o de posición)

    def do_POST(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path != "/api/local/save":
            self._send_json(404, {"error": "Not found"})
            return
        if not self._from_window() or self.headers.get_content_type() != "application/json":
            self.close_connection = True  # el cuerpo no se ha leído
            self._send_json(403, {"error": "Not allowed"})
            return

        try:
            length = int(self.headers.get("Content-Length", "0"))
            if length <= 0 or length > MAX_FILE_BYTES:
                self.close_connection = True  # el cuerpo no se ha leído
                self._send_json(400, {"error": "Invalid payload size"})
                return
            body = json.loads(self.rfile.read(length).decode("utf-8"))
            raw_path = body.get("path")
            raw_content = body.get("content")
            if not isinstance(raw_path, str) or not isinstance(raw_content, str):
                self._send_json(400, {"error": "Invalid path or content"})
                return

            target = Path(raw_path).resolve()
            if not self.bridge.can_write(target):
                self._send_json(403, {"error": "Write path not permitted"})
                return

            # Atomic write so an interrupted save never corrupts the user's .guion file.
            target.parent.mkdir(parents=True, exist_ok=True)
            fd, tmp_name = tempfile.mkstemp(prefix=".guionstudio-", suffix=".tmp", dir=str(target.parent))
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as fh:
                    fh.write(raw_content)
                    fh.flush()
                    os.fsync(fh.fileno())
                os.replace(tmp_name, target)
            except Exception:
                try:
                    os.unlink(tmp_name)
                except OSError:
                    pass
                raise

            st = target.stat()
            self._send_json(
                200,
                {
                    "ok": True,
                    "path": str(target),
                    "name": target.name,
                    "updatedAt": int(st.st_mtime * 1000),
                },
            )
        except Exception as exc:
            self._send_json(500, {"error": str(exc)})

    def send_head(self):
        path = self.translate_path(self.path)
        if not os.path.exists(path) and "." not in os.path.basename(self.path.split("?")[0]):
            self.path = "/index.html"
        # index.html no se guarda en caché: tras actualizar el programa apunta a los
        # archivos nuevos (los demás llevan su huella en el nombre y sí pueden guardarse)
        self._no_cache = self.path.split("?")[0] in ("/", "/index.html")
        return super().send_head()

    def end_headers(self) -> None:
        if getattr(self, "_no_cache", False):
            self.send_header("Cache-Control", "no-cache")
            self._no_cache = False
        super().end_headers()


class LocalServer:
    def __init__(self, dist_dir: Path) -> None:
        self.dist_dir = dist_dir
        self.bridge = LocalBridgeState()
        handler = functools.partial(QuietSPAHandler, directory=str(dist_dir), bridge=self.bridge)
        try:
            self.httpd = http.server.ThreadingHTTPServer(("127.0.0.1", DEFAULT_PORT), handler)
        except OSError:
            self.httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.port = self.httpd.server_address[1]
        self.url = f"http://127.0.0.1:{self.port}/"
        self._thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)

    def start(self) -> None:
        self._thread.start()

    def stop(self) -> None:
        self.httpd.shutdown()
        self.httpd.server_close()


# Los nombres de las secciones coinciden con los de la exportación completa
PRODUCTION_FOLDERS = {
    "Guion": [],
    "Escaleta": [],
    "Logline": [],
    "Storyline": [],
    "Sinopsis": [],
    "Argumento": [],
    "Personajes": [],
    "Locaciones": [],
    "Investigación": [],
    "Referencias": [],
    "Producción": ["Desglose", "Plan de rodaje", "Presupuesto"],
}
STRUCTURE_MARK = ".estructura-2"
# Carpetas de la estructura anterior: solo se retiran si siguen vacías
OLD_FOLDERS = {
    "01 Guion": [],
    "02 Desarrollo": ["Investigación", "Referencias", "Tratamiento"],
    "03 Preproducción": [
        "Desglose", "Plan de rodaje", "Presupuesto", "Casting",
        "Locaciones", "Storyboard", "Arte", "Vestuario y maquillaje",
    ],
    "04 Producción": [
        "Órdenes de llamado", "Reportes de cámara", "Reportes de sonido", "Material diario",
    ],
    "05 Posproducción": ["Montaje", "Sonido y música", "Color", "Efectos visuales"],
    "06 Distribución y prensa": [],
    "07 Legal y contratos": [],
    "08 Administración": [],
}


def _create_structure(root: Path) -> None:
    for top, children in PRODUCTION_FOLDERS.items():
        (root / top).mkdir(exist_ok=True)
        for child in children:
            (root / top / child).mkdir(exist_ok=True)
    (root / STRUCTURE_MARK).touch()


def _remove_empty_old_folders(root: Path) -> None:
    for top, children in OLD_FOLDERS.items():
        for folder in [root / top / child for child in children] + [root / top]:
            try:
                folder.rmdir()  # falla, y se conserva, si tiene algo dentro
            except OSError:
                pass


def store_versioned(folder: Path, name: str, data: bytes) -> Path:
    """Guarda un archivo sin sobrescribir: si el nombre ya existe, numera las versiones."""
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / name
    base, suffix = target.stem, target.suffix
    if target.exists():
        target.rename(_next_version_path(folder, base, suffix, target))
    if _versions(folder, base, suffix, target):
        target = _next_version_path(folder, base, suffix, target)
    target.write_bytes(data)
    return target


# Nombres que Windows reserva para dispositivos (no se pueden usar ni con extensión)
_WINDOWS_RESERVED = {"CON", "PRN", "AUX", "NUL"} | {f"{p}{n}" for p in ("COM", "LPT") for n in range(1, 10)}


def _folder_name(name: str) -> str:
    bad = r'[\\/\x00-\x1f<>:"|?*]' if IS_WINDOWS else r"[\\/\x00-\x1f]"
    clean = re.sub(bad, " ", str(name)).strip().strip(".").strip()[:80]
    if IS_WINDOWS and clean.split(".")[0].strip().upper() in _WINDOWS_RESERVED:
        clean = f"{clean}_"
    return clean


_VERSION_RE = re.compile(r"^(.*?)(?:[ _-]+v(\d+)| \(v(\d+)\))$", re.IGNORECASE)


def _split_version(stem: str) -> tuple[str, int | None]:
    match = _VERSION_RE.match(stem)
    if not match or not match.group(1):
        return stem, None
    return match.group(1), int(match.group(2) or match.group(3))


def _versions(folder: Path, base: str, suffix: str, skip: Path) -> list[int]:
    """Números de versión de los demás archivos con el mismo nombre y extensión."""
    found = []
    for other in folder.iterdir():
        if other == skip or not other.is_file() or other.suffix.lower() != suffix.lower():
            continue
        name, number = _split_version(other.stem)
        if number is not None and name.lower() == base.lower():
            found.append(number)
    return found


def _next_version_path(folder: Path, base: str, suffix: str, skip: Path) -> Path:
    number = max(_versions(folder, base, suffix, skip), default=0) + 1
    while (folder / f"{base}_v{number}{suffix}").exists():
        number += 1
    return folder / f"{base}_v{number}{suffix}"


def read_document(source: Path) -> dict:
    if source.stat().st_size > 20 * 1024 * 1024:
        raise ValueError("El archivo es demasiado grande para abrirlo aquí")
    reply = {"data": base64.b64encode(source.read_bytes()).decode("ascii")}
    if source.suffix.lower() == ".pdf":
        reply["text"] = _pdf_text(source)
        if not reply["text"].strip():
            raise ValueError("Este PDF no contiene texto: probablemente es una imagen")
    return reply


def _pdf_text(source: Path) -> str:
    """Texto de un PDF con pdftotext (poppler) o, si no está, con pypdf."""
    if shutil.which("pdftotext"):
        try:
            run = run_quiet(
                ["pdftotext", "-layout", "-enc", "UTF-8", str(source), "-"],
                capture_output=True, timeout=30, check=True,
            )
            return run.stdout.decode("utf-8", "replace")
        except (OSError, subprocess.SubprocessError) as error:
            raise ValueError("No se pudo leer el PDF") from error
    try:
        from pypdf import PdfReader
    except ImportError as error:
        raise ValueError("No se pudo leer el PDF (instala poppler-utils)") from error
    try:
        pages = PdfReader(str(source)).pages
        return "\n\f".join(page.extract_text(extraction_mode="layout") or "" for page in pages)
    except Exception as error:
        raise ValueError(f"No se pudo leer el PDF ({error})") from error


def file_info(source: Path, title: str, version: str, data: bytes | None) -> Path:
    """Cambia nombre, número de versión y, si se indica, el contenido. No pisa otros archivos."""
    name = _folder_name(title)
    if not name:
        raise ValueError("Escribe un título")
    number = int(version) if str(version).isdigit() else None
    if number is not None:
        name = f"{_split_version(name)[0]}_v{number}"
    target = source.parent / f"{name}{source.suffix}"
    if target != source and target.exists() and not target.samefile(source):
        raise ValueError(f"Ya existe «{target.name}»: elige otro número de versión o título")
    if data is not None:
        temporary = source.with_name(f".{source.name}.tmp")
        temporary.write_bytes(data)
        temporary.replace(source)
    if target != source:
        source.rename(target)
    return target


def assign_version(source: Path) -> str:
    """El archivo elegido se toma siempre como la versión más reciente."""
    base, number = _split_version(source.stem)
    others = _versions(source.parent, base, source.suffix, source)
    if number is not None and number > max(others, default=0):
        return f"«{source.name}» ya es la última versión"
    target = _next_version_path(source.parent, base, source.suffix, source)
    source.rename(target)
    return f"Guardado como «{target.name}»"


def reorder_versions(folder: Path, order: list[str], contents: dict[str, str]) -> dict[str, str]:
    """Numera las versiones de una carpeta por su posición: el primero es v1.

    Cada archivo conserva su nombre base y recibe «_vN». Si se indica contenido nuevo
    para un archivo (sus datos con la versión corregida), se escribe antes de renombrar.
    """
    files = [
        child for child in folder.iterdir()
        if child.is_file() and not child.is_symlink() and not child.name.startswith(".")
    ]
    if sorted(order) != sorted(child.name for child in files) or len(set(order)) != len(order):
        raise ValueError("La carpeta ha cambiado mientras ordenabas: vuelve a intentarlo")
    targets = []
    for number, name in enumerate(order, start=1):
        source = folder / name
        base, _ = _split_version(source.stem)
        targets.append((source, folder / f"{base}_v{number}{source.suffix}"))
    finals = [target.name.lower() for _, target in targets]
    if len(set(finals)) != len(finals):
        raise ValueError("Dos archivos acabarían con el mismo nombre")
    others = {child.name.lower() for child in folder.iterdir()} - {name.lower() for name in order}
    clash = next((t.name for _, t in targets if t.name.lower() in others), None)
    if clash:
        raise ValueError(f"Ya existe «{clash}» en esta carpeta")
    for name, data in contents.items():
        if name not in order:
            continue
        temporary = folder / f".{name}.tmp"
        temporary.write_bytes(base64.b64decode(data))
        temporary.replace(folder / name)
    # En dos pasos, para que intercambiar números no pise ningún archivo
    parked = []
    for index, (source, target) in enumerate(targets):
        if source.name == target.name:
            continue
        holder = folder / f".gs-orden-{index}{source.suffix}"
        source.rename(holder)
        parked.append((source, holder, target))
    for _, holder, target in parked:
        holder.rename(target)
    return {source.name: target.name for source, _, target in parked}


def rename_file(source: Path, new_name: str) -> str:
    name = _folder_name(new_name)
    if not name:
        raise ValueError("Escribe un nombre")
    target = source.parent / f"{name}{source.suffix}"
    if target == source:
        return ""
    if not target.exists() or target.samefile(source):
        source.rename(target)
        return ""
    # Ya hay un archivo con ese nombre: se diferencian por versión, sin sobrescribir
    base, _ = _split_version(name)
    if _split_version(target.stem)[1] is None:
        target.rename(_next_version_path(source.parent, base, source.suffix, source))
    final = _next_version_path(source.parent, base, source.suffix, source)
    source.rename(final)
    return f"Ya existía ese nombre: guardado como «{final.name}»"


def move_to_trash(target: Path) -> None:
    """Mueve un archivo o carpeta a la papelera del sistema (GNOME, macOS o Windows)."""
    if IS_WINDOWS:
        _windows_recycle(target)
        return
    if sys.platform == "darwin":
        from Foundation import NSFileManager, NSURL  # pyobjc, que ya trae pywebview

        ok, _url, error = NSFileManager.defaultManager().trashItemAtURL_resultingItemURL_error_(
            NSURL.fileURLWithPath_(str(target)), None, None
        )
        if not ok:
            raise OSError(str(error) if error else "sin permiso")
        return
    from gi.repository import Gio

    Gio.File.new_for_path(str(target)).trash(None)


def _windows_recycle(target: Path) -> None:
    """Papelera de reciclaje de Windows (SHFileOperationW con «permitir deshacer»)."""
    import ctypes
    from ctypes import wintypes

    class SHFILEOPSTRUCTW(ctypes.Structure):
        _fields_ = [
            ("hwnd", wintypes.HWND), ("wFunc", wintypes.UINT),
            ("pFrom", wintypes.LPCWSTR), ("pTo", wintypes.LPCWSTR),
            ("fFlags", ctypes.c_ushort), ("fAnyOperationsAborted", wintypes.BOOL),
            ("hNameMappings", ctypes.c_void_p), ("lpszProgressTitle", wintypes.LPCWSTR),
        ]

    FO_DELETE = 0x0003
    # FOF_SILENT | FOF_NOCONFIRMATION | FOF_ALLOWUNDO | FOF_NOERRORUI
    flags = 0x0004 | 0x0010 | 0x0040 | 0x0400
    # pFrom es una lista terminada en dos caracteres nulos y con rutas completas
    operation = SHFILEOPSTRUCTW(
        wFunc=FO_DELETE, pFrom=str(Path(target).resolve()) + "\0", fFlags=flags
    )
    result = ctypes.windll.shell32.SHFileOperationW(ctypes.byref(operation))
    if result or operation.fAnyOperationsAborted:
        raise OSError(f"código {result:#x}" if result else "cancelado")
    if Path(target).exists():
        raise OSError("sin permiso")


# ── Copias de seguridad ──
# Junto a la Carpeta madre y fuera de ella: ni se sincronizan ni salen en la lista de
# archivos. La extensión propia evita que Inicio las muestre como proyectos.
BACKUPS_FOLDER = "Copias de seguridad"
_BACKUP_RE = re.compile(r"(?!\.)[\w .-]+\.gscopia")


# ── Paquetes para revisar ──
# También junto a la Carpeta madre: son para mandarlos, no parte del proyecto.
SENT_FOLDER = "Enviados"
_PACK_RE = re.compile(r"(?!\.)[^/\\\x00-\x1f]+\.guionpack")


def save_pack(folder: Path, request: dict) -> Path:
    """Guarda un paquete sin pisar los anteriores."""
    name = str(request.get("name", ""))
    if not _PACK_RE.fullmatch(name):
        raise ValueError("Nombre de paquete no válido")
    data = base64.b64decode(request.get("data", ""))
    folder.mkdir(parents=True, exist_ok=True)
    stem, target, count = name[: -len(".guionpack")], folder / name, 2
    while target.exists():
        target = folder / f"{stem} ({count}).guionpack"
        count += 1
    target.write_bytes(data)
    return target


def profile_request(folder: Path, action: str, request: dict) -> dict:
    """Perfil del escritor, con sus llaves: solo puede leerlo su usuario."""
    file = folder / "perfil.json"
    if action == "profile-write":
        text = str(request.get("text", ""))
        if len(text) > 100_000:
            raise ValueError("El perfil ocupa demasiado")
        json.loads(text)  # un texto que no vale no sustituye al que hay
        folder.mkdir(parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(prefix=".perfil-", dir=str(folder))  # nace con permisos 600
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                handle.write(text)
                handle.flush()
                os.fsync(handle.fileno())
            os.replace(temporary, file)
        except BaseException:
            Path(temporary).unlink(missing_ok=True)
            raise
    elif action != "profile-read":
        raise ValueError("Acción desconocida")
    return {"root": "", "entries": [], "notice": "", "text": file.read_text(encoding="utf-8") if file.exists() else ""}


def _received(places: Path) -> tuple[str, list[str]]:
    """Carpeta elegida para los guiones recibidos y los archivos guardados con received-save."""
    try:
        data = json.loads((places.parent / "recibidos.json").read_text(encoding="utf-8"))
        return str(data.get("folder") or ""), [str(f) for f in data.get("files") or []]
    except (OSError, ValueError, AttributeError, TypeError):
        return "", []


def received_request(base: Path, action: str, request: dict, places: Path, destination: str | None) -> dict:
    """Guiones que llegan de otra persona: dónde se guardan. La carpeta solo se elige en el diálogo del sistema."""
    chosen, files = _received(places)

    def remember() -> None:
        places.parent.mkdir(parents=True, exist_ok=True)
        temporary = places.parent / "recibidos.json.tmp"
        temporary.write_text(json.dumps({"folder": chosen, "files": files[-500:]}, ensure_ascii=False, indent=2), encoding="utf-8")
        temporary.replace(places.parent / "recibidos.json")

    if action == "received-choose" and destination:
        chosen = str(Path(destination).resolve())
        remember()
    folder = Path(chosen) if chosen else base / "Colaboraciones"
    missing = f"No encuentro {folder}. Conecta el disco o elige otra carpeta" if chosen and not folder.is_dir() else ""
    reply = {"root": str(folder), "entries": [], "notice": missing}
    if action != "received-save":
        return reply
    if missing:
        raise ValueError(missing)
    folder.mkdir(parents=True, exist_ok=True)
    stem = _folder_name(request.get("name", "")) or "Guion"
    data = str(request.get("text", "")).encode("utf-8")
    count = 1
    while True:
        target = folder / (f"{stem}.guion" if count == 1 else f"{stem} ({count}).guion")
        try:
            with target.open("xb") as handle:  # nunca pisa otro archivo
                handle.write(data)
            break
        except FileExistsError:
            count += 1
    files.append(str(target.resolve()))
    remember()
    return {**reply, "saved": str(target.resolve())}


def backups_request(folder: Path, action: str, request: dict) -> dict:
    """Guarda, lee, borra o lista las copias de seguridad de un proyecto."""
    extra: dict = {}
    if action != "backup-list":
        name = str(request.get("name", ""))
        if not _BACKUP_RE.fullmatch(name):
            raise ValueError("Nombre de copia no válido")
        target = folder / name
        if action == "backup-save":
            data = base64.b64decode(request.get("data", ""))
            folder.mkdir(parents=True, exist_ok=True)
            temporary = folder / f".{name}.tmp"
            temporary.write_bytes(data)
            temporary.replace(target)
        elif not target.is_file():
            raise ValueError("Esa copia ya no existe")
        elif action == "backup-read":
            extra["data"] = base64.b64encode(target.read_bytes()).decode("ascii")
        elif action == "backup-delete":
            target.unlink()
        else:
            raise ValueError("Acción desconocida")
    extra["backups"] = [
        {"name": child.name, "size": child.stat().st_size, "mtime": int(child.stat().st_mtime * 1000)}
        for child in (sorted(folder.iterdir()) if folder.is_dir() else [])
        if _BACKUP_RE.fullmatch(child.name) and child.is_file()
    ]
    return extra


MAX_BACKUPS = 5


def keep_backup(root: Path, title: str, kind: str, who: str, source: Path) -> None:
    """Copia de seguridad de un proyecto, con el mismo formato que src/lib/backups.ts."""
    raw = source.read_text(encoding="utf-8", errors="replace")
    extra: dict = {}
    try:
        project = json.loads(raw)
        if not isinstance(project.get("content"), str):
            raise ValueError
    except (ValueError, AttributeError):
        # Dañado: se guarda tal cual, para poder rescatar lo que se pueda
        project, extra = {"version": 2, "title": title, "content": raw}, {"raw": raw}
    folder = root.parent / BACKUPS_FOLDER
    folder.mkdir(parents=True, exist_ok=True)
    taken = [int(m[0]) for c in folder.iterdir() if (m := re.match(r"\d+", c.name))]
    at = max([int(time.time() * 1000), *(t + 1 for t in taken)])
    label = base64.urlsafe_b64encode(who[:40].encode()).decode("ascii").rstrip("=")
    name = f"{at}.{kind}.0.{label}.gscopia"
    copy = {"v": 1, "kind": kind, "at": at, "from": who, "title": title, "project": project, **extra}
    temporary = folder / f".{name}.tmp"
    temporary.write_text(json.dumps(copy, ensure_ascii=False), encoding="utf-8")
    temporary.replace(folder / name)
    free = [c for c in folder.iterdir() if re.fullmatch(r"\d+\.(version|mezcla)\.0\.[\w-]*\.gscopia", c.name)]
    for old in sorted(free, key=lambda c: int(c.name.split(".")[0]), reverse=True)[MAX_BACKUPS:]:
        old.unlink()


def _sha1(path: Path) -> str:
    """Huella de un archivo; vacía si no existe."""
    import hashlib

    if not path.is_file():
        return ""
    digest = hashlib.sha1()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def folders_request(
    base: Path, request: dict, store: Path, destination: str | None = None
) -> tuple[dict, Path | None]:
    """Gestiona la Carpeta madre de un proyecto sin salir nunca de ella."""
    if str(request.get("action") or "").startswith("profile-"):
        return profile_request(store.parent, str(request["action"]), request), None
    if str(request.get("action") or "").startswith("received-"):
        return received_request(base, str(request["action"]), request, store, destination), None
    project = _folder_name(request.get("project", "")) or "Sin título"
    try:
        places = json.loads(store.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        places = {}

    def remember(path: Path) -> None:
        places[project] = str(path)
        store.parent.mkdir(parents=True, exist_ok=True)
        temporary = store.with_suffix(".tmp")
        temporary.write_text(json.dumps(places, ensure_ascii=False, indent=2), encoding="utf-8")
        temporary.replace(store)

    saved = places.get(project)
    root = Path(saved or base / project / "Carpeta madre").resolve()
    action = str(request.get("action") or "")
    notice = ""

    if action.startswith("backup-"):
        # Antes de crear nada: hacer una copia no debe dejar carpetas de producción
        if saved and not root.exists() and action != "backup-list":
            raise ValueError(f"No encuentro {root}. Conecta el disco o elige otra ubicación")
        reply = backups_request(root.parent / BACKUPS_FOLDER, action, request)
        return {"root": str(root), "entries": [], "notice": "", **reply}, None
    if action == "send-file":
        if saved and not root.exists():
            raise ValueError(f"No encuentro {root}. Conecta el disco o elige otra ubicación")
        sent = save_pack(root.parent / SENT_FOLDER, request)
        return {"root": str(root), "entries": [], "notice": "", "saved": sent.name}, sent.parent

    if action == "move" and destination:
        target = (Path(destination) / project / "Carpeta madre").resolve()
        if target != root:
            if root in target.parents:
                raise ValueError("No se puede mover la carpeta dentro de sí misma")
            if target.exists():
                notice = "Allí ya había una Carpeta madre de este proyecto: ahora se usa esa"
            elif root.exists():
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.move(str(root), str(target))
                notice = "Carpeta trasladada"
                copies = root.parent / BACKUPS_FOLDER
                if copies.is_dir() and not (target.parent / BACKUPS_FOLDER).exists():
                    shutil.move(str(copies), str(target.parent / BACKUPS_FOLDER))
            root = target
            if root.exists():
                remember(root)
            saved = None

    # Mirar si está un archivo no debe dejar carpetas de producción
    if request.get("peek") and not root.exists():
        raise ValueError("El archivo ya no existe")
    if not root.exists():
        if saved:
            raise ValueError(f"No encuentro {root}. Conecta el disco o elige otra ubicación")
        root.mkdir(parents=True)
        _create_structure(root)
        remember(root)
    elif not (root / STRUCTURE_MARK).exists():
        _remove_empty_old_folders(root)
        _create_structure(root)
    # Carpeta añadida después: también en los proyectos que ya existían
    (root / "Referencias").mkdir(exist_ok=True)
    MEDIA_ROOTS.add(root)

    def inside(relative: str) -> Path:
        path = (root / relative).resolve()
        if path != root and root not in path.parents:
            raise ValueError("Ruta no permitida")
        return path

    to_open = None
    extra: dict = {}
    if action == "create":
        name = _folder_name(request.get("name", ""))
        if not name:
            raise ValueError("Escribe un nombre de carpeta")
        (inside(request.get("parent", "")) / name).mkdir(exist_ok=True)
    elif action == "export":
        package = zipfile.ZipFile(io.BytesIO(base64.b64decode(request.get("zip", ""))))
        count = 0
        for item in package.infolist():
            # La primera parte es la carpeta contenedora del ZIP
            parts = [_folder_name(part) for part in item.filename.split("/")[1:] if part]
            if item.is_dir() or not parts or not all(parts):
                continue
            target = inside("/".join(parts))
            store_versioned(target.parent, target.name, package.read(item))
            count += 1
        notice = f"{count} archivos exportados"
    elif action == "open":
        to_open = inside(request.get("path", ""))
    elif action in ("rename", "version", "read", "info"):
        source = inside(request.get("path", ""))
        if not source.is_file():
            raise ValueError("El archivo ya no existe")
        if action == "read":
            extra = read_document(source)
            extra["mtime"] = int(source.stat().st_mtime * 1000)
        elif action == "info":
            data = base64.b64decode(request["data"]) if request.get("data") else None
            extra["saved"] = file_info(
                source, request.get("title", ""), request.get("version", ""), data
            ).relative_to(root).as_posix()
        else:
            before = set(source.parent.iterdir())
            notice = rename_file(source, request.get("name", "")) if action == "rename" else assign_version(source)
            if not source.exists():
                # El nombre nuevo del archivo elegido: el que ha aparecido con su mismo contenido
                renamed = source.parent / f"{_folder_name(request.get('name', ''))}{source.suffix}"
                created = [p for p in source.parent.iterdir() if p not in before]
                final = renamed if renamed in created and len(created) == 1 else max(
                    created, key=lambda p: _split_version(p.stem)[1] or 0, default=renamed
                )
                extra["saved"] = final.relative_to(root).as_posix()
    elif action == "reorder":
        folder = inside(request.get("folder", ""))
        if not folder.is_dir():
            raise ValueError("La carpeta ya no existe")
        renamed = reorder_versions(
            folder, json.loads(request.get("order", "[]")), json.loads(request.get("contents", "{}"))
        )
        relative = folder.relative_to(root).as_posix()
        prefix = "" if relative == "." else f"{relative}/"
        extra["renamed"] = {f"{prefix}{old}": f"{prefix}{new}" for old, new in renamed.items()}
        notice = "Versiones numeradas según su posición" if renamed else ""
    elif action == "delete":
        target = inside(request.get("path", ""))
        if target == root:
            raise ValueError("La Carpeta madre no se puede borrar desde aquí")
        if not target.exists():
            raise ValueError("El archivo ya no existe")
        notice = f"«{target.name}» se ha movido a la papelera"
        try:
            move_to_trash(target)
        except Exception as error:
            raise ValueError(
                f"No se pudo mover «{target.name}» a la papelera ({error})"
            ) from error
    elif action == "save":
        name = _folder_name(request.get("name", ""))
        if not name:
            raise ValueError("Falta el nombre del archivo")
        target = store_versioned(
            inside(request.get("folder", "")), name, base64.b64decode(request.get("data", ""))
        )
        extra["saved"] = target.relative_to(root).as_posix()
        extra["mtime"] = int(target.stat().st_mtime * 1000)
    elif action == "overwrite":
        # Actualiza el archivo abierto en lugar de crear otra versión. Si alguien lo ha
        # cambiado desde que se abrió (otra app, la sincronización), no se pisa.
        target = inside(request.get("path", ""))
        # El proyecto se lee justo antes de guardarlo: su fecha tiene que ser esa misma. En los
        # demás se dejan 2 s, porque hay discos que redondean la fecha al rato de escribir.
        margin = 10 if target.suffix.lower() == ".guion" else 2000
        with FILES_LOCK:
            if request.get("create"):
                # Archivo nuevo con ese nombre exacto; si mientras tanto ha aparecido otro, no se pisa
                if target.exists():
                    raise ValueError("changed: el archivo ha cambiado desde que se abrió")
            elif target == root or not target.is_file():
                raise ValueError("El archivo ya no existe")
            expected = int(request.get("mtime") or 0)
            if expected and abs(int(target.stat().st_mtime * 1000) - expected) > margin:
                raise ValueError("changed: el archivo ha cambiado desde que se abrió")
            temp = target.with_name(f".{target.name}.gs-tmp")
            temp.write_bytes(base64.b64decode(request.get("data", "")))
            os.replace(temp, target)
        extra["saved"] = target.relative_to(root).as_posix()
        extra["mtime"] = int(target.stat().st_mtime * 1000)

    entries: list[dict] = []

    def walk(folder: Path, depth: int) -> None:
        # Carpetas primero; los archivos, por su número de versión (su posición)
        def order(child: Path):
            if child.is_dir():
                return (0, 0, 0, child.name.lower())
            number = _split_version(child.stem)[1]
            return (1, number is None, number or 0, child.name.lower())

        children = sorted(folder.iterdir(), key=order)
        for child in children:
            if child.name.startswith(".") or child.is_symlink() or len(entries) >= 3000:
                continue
            entries.append({"path": child.relative_to(root).as_posix(), "dir": child.is_dir()})
            if child.is_dir() and depth < 6:
                walk(child, depth + 1)

    walk(root, 0)
    return {
        "root": str(root), "entries": entries, "notice": notice,
        "media": f"/gs-media/{MEDIA_TOKEN}", **extra,
    }, to_open


# ── Sincronización LAN con GuionStudio para Android ──
# El PC sirve y el móvil (que crea el punto de acceso wifi) es el cliente.
# El servidor solo está encendido mientras el diálogo «Sincronización LAN» está
# abierto, escucha en un puerto fijo y exige el código de emparejamiento.
LAN_PORT = 47831
# 3: junta las dos versiones de un proyecto en vez de sustituir una por otra
# La sincronización y el programa escriben en las mismas carpetas desde hilos distintos:
# comprobar que un archivo no ha cambiado y sustituirlo se hace de una vez
FILES_LOCK = threading.RLock()
LAN_VERSION = 3
# Bloques pequeños: cada uno avisa a la animación de los bytes que han pasado
LAN_BLOCK = 64 * 1024
MAX_BASE_BYTES = 64 * 1024 * 1024


class FileChanged(Exception):
    """El archivo del PC ya no es el que comparó el móvil."""


class AuthorMismatch(Exception):
    """El móvil y el PC no tienen el mismo nombre de autor."""


def _same_author(a: str, b: str) -> bool:
    """Mismo autor sin tener en cuenta mayúsculas, tildes ni espacios repetidos."""
    import unicodedata

    def norm(text: str) -> str:
        text = unicodedata.normalize("NFD", str(text or ""))
        text = "".join(c for c in text if not unicodedata.combining(c))
        return " ".join(text.split()).lower()

    return bool(norm(a)) and norm(a) == norm(b)


_ADDRESS_CACHE: tuple[float, list[str]] = (0.0, [])


def _lan_addresses() -> list[str]:
    """IPv4 de este equipo en la red local (sin la de bucle local). Se guarda 5 s:
    durante una copia el diálogo pregunta el estado varias veces por segundo."""
    global _ADDRESS_CACHE
    import time

    if time.monotonic() - _ADDRESS_CACHE[0] < 5:
        return list(_ADDRESS_CACHE[1])
    found: list[str] = []
    try:
        run = run_quiet(["ip", "-j", "-4", "addr"], capture_output=True, timeout=5, check=True)
        for link in json.loads(run.stdout or b"[]"):
            if link.get("ifname") == "lo" or "UP" not in link.get("flags", []):
                continue
            for info in link.get("addr_info", []):
                ip = info.get("local")
                if ip and not ip.startswith("127.") and not ip.startswith("169.254."):
                    found.append(ip)
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    if not found and sys.platform == "darwin":
        # macOS no tiene «ip»: ifconfig lista «inet 192.168.1.20 netmask …» por interfaz activa
        try:
            run = subprocess.run(["ifconfig"], capture_output=True, timeout=5, check=True)
            for ip in re.findall(r"^\s*inet (\d+\.\d+\.\d+\.\d+)", run.stdout.decode(errors="replace"), re.M):
                if not ip.startswith("127.") and not ip.startswith("169.254."):
                    found.append(ip)
        except (OSError, subprocess.SubprocessError):
            pass
    if not found:
        found = _socket_addresses()
    _ADDRESS_CACHE = (time.monotonic(), found)
    return found


def _socket_addresses() -> list[str]:
    """IPv4 locales sin herramientas del sistema (Windows): primero la de la ruta por
    defecto (un «connect» UDP no envía nada) y después las demás del equipo."""
    import socket

    def usable(ip: str) -> bool:
        return bool(ip) and not ip.startswith("127.") and not ip.startswith("169.254.") and ip != "0.0.0.0"

    found: list[str] = []
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            probe.connect(("192.0.2.1", 9))  # dirección de documentación: no sale ningún paquete
            ip = probe.getsockname()[0]
            if usable(ip):
                found.append(ip)
    except OSError:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = str(info[4][0])
            if usable(ip) and ip not in found:
                found.append(ip)
    except OSError:
        pass
    return found


def _lan_manifest(root: Path) -> dict:
    """Archivos y carpetas de la Carpeta madre con tamaño y huella SHA-1."""
    files, dirs = [], []
    for folder, subdirs, names in os.walk(root, followlinks=False):
        here = Path(folder)
        subdirs[:] = sorted(
            d for d in subdirs if not d.startswith(".") and not (here / d).is_symlink()
        )
        for d in subdirs:
            dirs.append((here / d).relative_to(root).as_posix())
        for name in sorted(names):
            path = here / name
            if name.startswith(".") or path.is_symlink() or not path.is_file():
                continue
            digest = _sha1(path)
            stat = path.stat()
            files.append({
                "path": path.relative_to(root).as_posix(), "size": stat.st_size,
                "sha1": digest, "mtime": int(stat.st_mtime * 1000),
            })
    return {"files": files, "dirs": dirs}


# ── Colaborador por wifi ──
# Otra puerta, en otro puerto: quien revisa no es un equipo tuyo. Este servidor no conoce los
# proyectos ni las carpetas; solo guarda en memoria sobres cerrados (los cifra y los abre la
# interfaz) y se los da a quien trae su llave de entrada.
COLLAB_PORT = 47832
MAX_COLLAB_BYTES = 24 * 1024 * 1024
MAX_COLLAB_WAITING = 10


class _CollabHandler(http.server.BaseHTTPRequestHandler):
    collab: "LanCollab"
    server_version = "GuionStudio"
    timeout = 30

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return

    def _json(self, code: int, payload: Any) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.close_connection = True
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        if self.path == "/gs-sync/hola":
            self._json(200, {"app": "GuionStudio", "id": self.collab.id, "name": host_name()})
        else:
            self._json(404, {"error": "No hay nada aquí"})

    def do_POST(self) -> None:
        if self.path != "/gs-colab/cambio":
            self._json(404, {"error": "No hay nada aquí"})
            return
        if not _is_local(self.client_address[0]):
            self._json(403, {"error": "Solo desde la misma red"})
            return
        door = self.collab.door(self.headers.get("X-GS-Token", ""))
        if door is None:
            self._json(401, {"error": "Código incorrecto"})
            return
        length = self.headers.get("Content-Length") or ""
        if not length.isdigit() or int(length) > MAX_COLLAB_BYTES:
            self._json(413, {"error": "El paquete es demasiado grande"})
            return
        try:
            self._json(200, self.collab.exchange(door, json.loads(self.rfile.read(int(length)))))
        except (ValueError, TypeError, AttributeError, KeyError):
            self._json(400, {"error": "No se entiende lo que ha llegado"})
        except OSError:
            self.close_connection = True


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *_args):
        return None


def _is_local(ip: str) -> bool:
    """¿Llama alguien de la red local, y no de internet?"""
    import ipaddress

    return ipaddress.ip_address(ip).is_private


def _collab_candidates() -> list[str]:
    """Los demás equipos posibles de las redes en las que está este"""
    import ipaddress

    own = _lan_addresses()
    found: list[str] = []
    for ip in own:
        if ipaddress.ip_address(ip).is_private:
            found += [str(h) for h in ipaddress.ip_network(f"{ip}/24", strict=False).hosts()]
    return [ip for ip in dict.fromkeys(found) if ip not in own]


class LanCollab:
    """Los dos lados: espera a otra persona, o llama al equipo que espera."""

    def __init__(self) -> None:
        self.httpd: http.server.ThreadingHTTPServer | None = None
        self.id = ""
        self.doors: dict[str, dict] = {}
        self.lock = threading.Lock()

    # ── Quien espera ──

    def set_doors(self, raw: str) -> None:
        with self.lock:
            fresh = {}
            for d in json.loads(raw or "[]"):
                token = str(d["token"])
                known = self.doors.get(token) or {
                    "token": token, "hello": "", "seen": None, "in": {}, "out": {}, "have": [], "said": {}, "answers": {},
                }
                fresh[token] = {**known, "mine": str(d["hello"])}
            self.doors = fresh

    def start(self, doors: str, own_id: str) -> dict:
        self.set_doors(doors)
        self.id = own_id[:40]
        if self.httpd is None:
            owner = self

            class Handler(_CollabHandler):
                collab = owner

            try:
                self.httpd = http.server.ThreadingHTTPServer(("0.0.0.0", COLLAB_PORT), Handler)
            except OSError as error:
                raise ValueError(f"No se pudo abrir el puerto {COLLAB_PORT} ({error})") from error
            self.httpd.daemon_threads = True
            threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        return self.status()

    def stop(self) -> dict:
        if self.httpd is not None:
            httpd, self.httpd = self.httpd, None
            httpd.shutdown()
            httpd.server_close()
        with self.lock:
            self.doors = {}
        return {"running": False}

    def door(self, token: str) -> dict | None:
        with self.lock:
            for known, door in self.doors.items():
                if secrets.compare_digest(known.encode(), token.encode()):
                    return door
        return None

    def exchange(self, door: dict, body: dict) -> dict:
        import time

        def text(value: Any, limit: int) -> str:
            if not isinstance(value, str) or not value or len(value) > limit:
                raise ValueError("Mensaje no válido")
            return value

        send = [(text(i["id"], 64), text(i["data"], MAX_COLLAB_BYTES)) for i in body.get("send", [])]
        hello = text(body["hello"], 4096) if "hello" in body else ""
        have = [text(i, 64) for i in body.get("have", [])]
        answers = {text(k, 64): "yes" if v == "yes" else "no" for k, v in body.get("answers", {}).items()}
        with self.lock:
            door["seen"] = time.monotonic()
            door["hello"] = hello or door["hello"]
            for item, data in send:
                if item in door["have"]:
                    continue
                if len(door["in"]) >= MAX_COLLAB_WAITING:
                    raise ValueError("Hay demasiados paquetes esperando")
                door["have"].append(item)
                door["in"][item] = data
            for item in have:
                door["out"].pop(item, None)
            # Solo cuenta la respuesta a algo que se le envió
            door["answers"].update({k: v for k, v in answers.items() if k in door["answers"]})
            return {
                "hello": door["mine"], "items": [{"id": k, "data": v} for k, v in door["out"].items()],
                "have": list(door["have"]), "answers": dict(door["said"]),
            }

    def status(self) -> dict:
        import time

        now = time.monotonic()
        with self.lock:
            doors = list(self.doors.values())
            return {
                "running": self.httpd is not None, "addresses": _lan_addresses(),
                "doors": [{"token": d["token"], "hello": d["hello"], "ago": None if d["seen"] is None else round(now - d["seen"], 1)} for d in doors],
                "items": [{"token": d["token"], "id": i} for d in doors for i in d["in"]],
                "answers": {k: v for d in doors for k, v in d["answers"].items() if v},
            }

    def send(self, token: str, item: str, data: str) -> dict:
        door = self.door(token)
        if door is None:
            raise ValueError("Esa persona ya no está conectada")
        with self.lock:
            door["out"][item] = data
            door["answers"][item] = ""
        return {"ok": True}

    def read(self, item: str) -> dict:
        with self.lock:
            for d in self.doors.values():
                if item in d["in"]:
                    return {"data": d["in"][item]}
        raise ValueError("Ese paquete ya no está")

    def answer(self, item: str, answer: str) -> dict:
        with self.lock:
            for d in self.doors.values():
                if d["in"].pop(item, None) is not None:
                    d["said"][item] = "yes" if answer == "yes" else "no"
        return {"ok": True}

    # ── Quien se conecta ──

    def _open(self, ip: str, path: str, wait: float, **extra) -> tuple[int, bytes]:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect)
        request = urllib.request.Request(f"http://{ip}:{COLLAB_PORT}{path}", **extra)
        try:
            with opener.open(request, timeout=wait) as reply:
                body = reply.read(MAX_COLLAB_BYTES * 2 + 1)
                if len(body) > MAX_COLLAB_BYTES * 2:
                    raise ValueError("Ha llegado demasiado")
                return reply.status, body
        except urllib.error.HTTPError as error:
            with error:
                return error.code, error.read(65536)

    def call(self, ip: str, token: str, body: str) -> dict:
        import ipaddress

        try:
            address = ipaddress.IPv4Address(ip)
        except ValueError as error:
            raise ValueError("Escribe la dirección que aparece en el otro equipo") from error
        if not address.is_private or address.is_unspecified:
            raise ValueError("Solo se puede conectar con equipos de tu misma red")
        try:
            status, reply = self._open(
                str(address), "/gs-colab/cambio", 30, data=body.encode("utf-8"), method="POST",
                headers={"X-GS-Token": token, "Content-Type": "application/json"},
            )
        except OSError as error:
            raise ValueError("El otro equipo no contesta") from error
        return {"status": status, "body": reply.decode("utf-8", "replace")}

    def scan(self) -> dict:
        from concurrent.futures import ThreadPoolExecutor

        def hello(ip: str) -> dict | None:
            try:
                status, body = self._open(ip, "/gs-sync/hola", 0.8)
                data = json.loads(body)
                if status == 200 and data.get("app") == "GuionStudio":
                    return {"ip": ip, "id": str(data.get("id", ip)), "name": str(data.get("name", ip))[:60]}
            except (OSError, ValueError, AttributeError):
                pass
            return None

        with ThreadPoolExecutor(64) as pool:
            return {"hosts": [h for h in pool.map(hello, _collab_candidates()) if h]}


def collab_request(collab: LanCollab, action: str, request: dict) -> dict:
    """Acciones «colab-…» de la interfaz. «colab-call» y «colab-scan» tardan: fuera del hilo principal."""
    get = lambda key: str(request.get(key) or "")  # noqa: E731
    if action == "colab-start":
        return collab.start(get("doors"), get("id"))
    if action == "colab-doors":
        collab.set_doors(get("doors"))
        return collab.status()
    if action == "colab-status":
        return collab.status()
    if action == "colab-send":
        return collab.send(get("token"), get("id"), get("data"))
    if action == "colab-read":
        return collab.read(get("id"))
    if action == "colab-answer":
        return collab.answer(get("id"), get("answer"))
    if action == "colab-stop":
        return collab.stop()
    if action == "colab-call":
        return collab.call(get("ip"), get("token"), get("body"))
    if action == "colab-scan":
        return collab.scan()
    raise ValueError("Acción desconocida")


# ── «Actualizar programa»: busca la última versión en GitHub, la descarga y la instala ──
UPDATE_REPO = "charlifry97/GuionStudio"


def _version_tuple(text: str) -> tuple[int, ...]:
    return tuple(int(n) for n in re.findall(r"\d+", text or "")[:3]) or (0,)


def _update_asset() -> str | None:
    """Nombre fijo del archivo de esta plataforma en las releases (ver .github/workflows)."""
    if sys.platform.startswith("linux"):
        return "GuionStudio-linux.deb"
    if sys.platform == "win32":
        return "GuionStudio-windows-setup.exe"
    if sys.platform == "darwin":
        import platform

        return "GuionStudio-mac-apple-silicon.dmg" if platform.machine() == "arm64" else "GuionStudio-mac-intel.dmg"
    return None


class AppUpdater:
    """Actualización del programa en segundo plano; la interfaz pregunta el estado.

    Estados: idle, checking, uptodate, available, downloading, installing, done, error.
    En Windows y en el Mac el programa se cierra y se vuelve a abrir solo; en Linux pide
    la contraseña (pkexec) e invita a reiniciar.
    """

    def __init__(self, cache_dir: Path, quit_app) -> None:
        self.cache_dir = Path(cache_dir) / "actualizacion"
        self.quit_app = quit_app
        self.lock = threading.Lock()
        self.state: dict[str, Any] = {"state": "idle"}
        self.release: dict[str, Any] = {}

    def _set(self, **changes: Any) -> None:
        with self.lock:
            self.state = {**self.state, **changes}

    def status(self) -> dict:
        with self.lock:
            return dict(self.state)

    def request(self, action: str, request: dict) -> dict:
        busy = self.status().get("state") in ("checking", "downloading", "installing")
        if action == "app-update-check" and not busy:
            current = str(request.get("current", ""))
            self._set(state="checking", current=current, error="", progress=0)
            threading.Thread(target=self._check, args=(current,), daemon=True).start()
        elif action == "app-update-apply" and not busy and self.status().get("state") == "available":
            self._set(state="downloading", progress=0, error="")
            threading.Thread(target=self._apply, daemon=True).start()
        elif action == "app-update-restart" and self.status().get("state") == "done":
            self._restart()
        return self.status()

    def _fetch_json(self, url: str) -> dict:
        import urllib.request

        req = urllib.request.Request(url, headers={"User-Agent": "GuionStudio-actualizador", "Accept": "application/vnd.github+json"})
        with urllib.request.urlopen(req, timeout=20) as reply:
            return json.loads(reply.read().decode("utf-8"))

    def _check(self, current: str) -> None:
        try:
            name = _update_asset()
            if not name:
                raise ValueError("Este sistema no puede actualizarse solo")
            data = self._fetch_json(f"https://api.github.com/repos/{UPDATE_REPO}/releases/latest")
            latest = str(data.get("tag_name", "")).lstrip("vV")
            asset = next((a for a in data.get("assets", []) if a.get("name") == name), None)
            self.release = {"url": asset.get("browser_download_url") if asset else "", "size": asset.get("size", 0) if asset else 0, "name": name}
            notes = str(data.get("body") or "")[:1200]
            if _version_tuple(latest) <= _version_tuple(current):
                self._set(state="uptodate", latest=latest, notes=notes)
            elif not asset:
                self._set(state="error", latest=latest, error="La versión nueva todavía no tiene el archivo de este sistema; prueba en unos minutos")
            else:
                self._set(state="available", latest=latest, notes=notes, size=self.release["size"])
        except Exception as error:  # sin red, GitHub caído…
            self._set(state="error", error=f"No se pudo comprobar: {error}")

    def _download(self) -> Path:
        import urllib.request

        self.cache_dir.mkdir(parents=True, exist_ok=True)
        target = self.cache_dir / self.release["name"]
        part = target.with_suffix(target.suffix + ".part")
        req = urllib.request.Request(self.release["url"], headers={"User-Agent": "GuionStudio-actualizador"})
        with urllib.request.urlopen(req, timeout=60) as reply, open(part, "wb") as out:
            total = int(reply.headers.get("Content-Length") or self.release.get("size") or 0)
            done = 0
            while chunk := reply.read(256 * 1024):
                out.write(chunk)
                done += len(chunk)
                self._set(progress=round(done / total, 3) if total else 0)
        if self.release.get("size") and part.stat().st_size != self.release["size"]:
            part.unlink(missing_ok=True)
            raise ValueError("La descarga llegó incompleta; vuelve a intentarlo")
        part.replace(target)
        return target

    def _apply(self) -> None:
        try:
            path = self._download()
            self._set(state="installing", progress=1)
            if sys.platform.startswith("linux"):
                self._install_linux(path)
                self._set(state="done", restart=True)
            elif sys.platform == "win32":
                self._set(state="done", restart=False, closing=True)
                flags = getattr(subprocess, "DETACHED_PROCESS", 0) | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
                # El instalador cierra y vuelve a abrir GuionStudio (ver windows/GuionStudio.iss)
                subprocess.Popen([str(path), "/SILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/CLOSEAPPLICATIONS"], creationflags=flags, close_fds=True)
                threading.Timer(1.5, self.quit_app).start()
            elif sys.platform == "darwin":
                self._install_mac(path)
                self._set(state="done", restart=True)
        except Exception as error:
            self._set(state="error", error=str(error))

    def _install_linux(self, deb: Path) -> None:
        if shutil.which("pkexec") and shutil.which("apt-get"):
            run = subprocess.run(["pkexec", "apt-get", "install", "-y", "--reinstall", str(deb)], capture_output=True, text=True)
            if run.returncode in (126, 127):
                raise ValueError("Instalación cancelada: no se dio la contraseña")
            if run.returncode != 0:
                lines = (run.stderr or run.stdout or "").strip().splitlines()
                raise ValueError("No se pudo instalar" + (f": {lines[-1]}" if lines else ""))
            return
        # Sin pkexec: se abre con el instalador de paquetes del sistema
        subprocess.Popen(["xdg-open", str(deb)])
        raise ValueError("Se ha abierto el instalador del sistema: termina allí la instalación")

    def _mac_bundle(self) -> Path:
        exe = Path(sys.executable).resolve()
        for parent in exe.parents:
            if parent.suffix == ".app":
                return parent
        raise ValueError("Este GuionStudio no se está ejecutando como app instalada")

    def _install_mac(self, dmg: Path) -> None:
        bundle = self._mac_bundle()
        mount = Path(tempfile.mkdtemp(prefix="gs-dmg-"))
        subprocess.run(["hdiutil", "attach", "-nobrowse", "-quiet", "-mountpoint", str(mount), str(dmg)], check=True)
        try:
            source = next(mount.glob("*.app"), None)
            if not source:
                raise ValueError("El .dmg no contiene la app")
            fresh = bundle.with_name(bundle.name + ".nuevo")
            shutil.rmtree(fresh, ignore_errors=True)
            subprocess.run(["ditto", str(source), str(fresh)], check=True)
            old = bundle.with_name(bundle.name + ".anterior")
            shutil.rmtree(old, ignore_errors=True)
            bundle.rename(old)
            fresh.rename(bundle)
            shutil.rmtree(old, ignore_errors=True)
        finally:
            subprocess.run(["hdiutil", "detach", "-quiet", str(mount)], check=False)

    def _restart(self) -> None:
        """Cierra el programa y lo vuelve a abrir cuando ya no queda nada de él."""
        if sys.platform == "darwin":
            command = f"sleep 1.5; open -n {shlex_quote(str(self._mac_bundle()))}"
        else:
            command = "sleep 1.5; exec " + " ".join(shlex_quote(a) for a in [sys.executable, *sys.argv])
        subprocess.Popen(["/bin/sh", "-c", command], start_new_session=True, close_fds=True)
        threading.Timer(0.3, self.quit_app).start()


def shlex_quote(text: str) -> str:
    import shlex

    return shlex.quote(text)



class LanSync:
    """Servidor HTTP de sincronización para la red local."""

    def __init__(self, pairs_file: Path, resolve_root, list_projects, on_change) -> None:
        self.pairs_file = pairs_file
        self.resolve_root = resolve_root  # nombre de proyecto → Path de su Carpeta madre
        self.list_projects = list_projects
        self.on_change = on_change  # se llama tras escribir o borrar algo
        self.httpd: http.server.ThreadingHTTPServer | None = None
        self.code = ""
        self.failures = 0
        self.events: list[dict] = []
        # Transferencia en curso, con los bytes que ya han pasado: la animación del
        # PC la sigue en tiempo real (no es una animación genérica)
        self.transfer: dict | None = None
        self.lock = threading.Lock()
        # Identidad «dispositivo · autor» y base (almacenamiento local de la interfaz):
        # las manda la interfaz al abrir el diálogo, porque Python no puede leerlas
        self.identity = {"device": host_name(), "author": ""}
        self.base_text = ""
        self.incoming_base: str | None = None
        self.device_id = self._load().get("id") or secrets.token_hex(8)

    # Emparejamientos guardados: token → nombre del móvil
    def _load(self) -> dict:
        try:
            return json.loads(self.pairs_file.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def _save(self, data: dict) -> None:
        self.pairs_file.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.pairs_file.with_suffix(".tmp")
        temporary.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        os.chmod(temporary, 0o600)
        temporary.replace(self.pairs_file)

    def log(self, text: str, kind: str = "info", **extra) -> None:
        """Evento para el diálogo; extra lleva datos para las animaciones (ruta, dirección…)."""
        with self.lock:
            self.events.append({"n": len(self.events) + 1, "text": text, "kind": kind, **extra})
            del self.events[:-200]

    def begin(self, total: int, total_bytes: int, to: str) -> None:
        with self.lock:
            self.transfer = {
                "to": to, "count": 0, "total": total, "doneBytes": 0, "totalBytes": total_bytes,
                "path": "", "bytes": 0, "size": 0, "active": False,
            }

    def file_progress(self, path: str, to: str, done: int, size: int) -> None:
        """Bytes de un archivo que ya han pasado por la red (se llama en cada bloque)."""
        with self.lock:
            t = self.transfer
            if t is None:  # copia sin «inicio» (móvil antiguo): se sigue igual
                t = self.transfer = {
                    "to": to, "count": 0, "total": 0, "doneBytes": 0, "totalBytes": 0,
                    "path": "", "bytes": 0, "size": 0, "active": False,
                }
            t.update(path=path, to=to, bytes=done, size=size, active=done < size)

    def file_done(self, path: str, size: int) -> None:
        with self.lock:
            if self.transfer is not None:
                self.transfer["count"] += 1
                self.transfer["doneBytes"] += size
                self.transfer.update(path=path, bytes=size, size=size, active=False)

    def paired(self) -> list[str]:
        return sorted({p.get("device", "Móvil") for p in self._load().get("pairs", {}).values()})

    def set_identity(self, raw: str) -> None:
        try:
            data = json.loads(raw or "{}")
        except ValueError:
            return
        self.identity = {
            "device": str(data.get("device") or host_name()).strip()[:60],
            "author": str(data.get("author") or "").strip()[:80],
        }

    def check_author(self, author: str) -> None:
        if not self.identity["author"]:
            raise AuthorMismatch("Escribe tu nombre de autor en la Sincronización LAN del PC")
        if not _same_author(author, self.identity["author"]):
            raise AuthorMismatch(
                f"El autor no coincide: en el PC es «{self.identity['author']}» y en el móvil «{author}»"
            )

    def take_base(self) -> dict:
        """La interfaz recoge la base que mandó el móvil; con eso termina la sesión."""
        text, self.incoming_base = self.incoming_base, None
        self.stop()
        return {"base": text or ""}

    def start(self, identity: str = "", base: str = "") -> dict:
        if identity:
            self.set_identity(identity)
        if base:
            self.base_text = base
        if self.httpd is None:
            owner = self

            class Handler(LanSyncHandler):
                sync = owner

            try:
                self.httpd = http.server.ThreadingHTTPServer(("0.0.0.0", LAN_PORT), Handler)
            except OSError as error:
                raise ValueError(f"No se pudo abrir el puerto {LAN_PORT} ({error})") from error
            self.httpd.daemon_threads = True
            threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
            self.code = f"{secrets.randbelow(1_000_000):06d}"
            self.failures = 0
            self.incoming_base = None
            self.announced = False
            self.warned_old = False
            with self.lock:
                self.events = []
                self.transfer = None
            self.log("Esperando al móvil…")
        return self.status()

    def stop(self) -> dict:
        if self.httpd is not None:
            # Se espera a soltar el puerto, para poder volver a abrirlo enseguida
            # (nunca se llama desde un hilo del propio servidor)
            httpd, self.httpd = self.httpd, None
            httpd.shutdown()
            httpd.server_close()
        self.code = ""
        return {"running": False}

    def forget(self) -> dict:
        data = self._load()
        data["pairs"] = {}
        self._save(data)
        self.log("Se han olvidado todos los móviles emparejados")
        return self.status()

    def status(self, after: int = 0) -> dict:
        with self.lock:
            events = [e for e in self.events if e["n"] > after]
            transfer = dict(self.transfer) if self.transfer else None
        return {
            "transfer": transfer,
            "running": self.httpd is not None, "code": self.code, "port": LAN_PORT,
            "addresses": _lan_addresses(), "events": events, "paired": self.paired(),
            "name": host_name(), "identity": self.identity,
            "incomingBase": self.incoming_base is not None,
        }

    def pair(self, code: str, device: str, author: str) -> str:
        if not self.code or self.failures >= 5:
            raise PermissionError("Demasiados intentos: cierra y vuelve a abrir la sincronización en el PC")
        if not secrets.compare_digest(str(code).strip(), self.code):
            self.failures += 1
            self.log(f"Código incorrecto desde «{device}»", "error")
            raise PermissionError("Código incorrecto")
        self.check_author(author)
        token = secrets.token_urlsafe(24)
        data = self._load()
        data["id"] = self.device_id
        data.setdefault("pairs", {})[token] = {"device": device[:60] or "Móvil", "author": author[:80]}
        self._save(data)
        self.log(f"Emparejado con «{device} · {author}»", "ok", device=device, author=author)
        self.announced = True
        return token

    def announce(self, token: str) -> None:
        """La primera petición de un móvil ya emparejado: el PC lo «encuentra»."""
        if getattr(self, "announced", False):
            return
        for known, info in self._load().get("pairs", {}).items():
            if secrets.compare_digest(known, token):
                self.announced = True
                device, author = info.get("device", "Móvil"), info.get("author", "")
                self.log(f"Conectado con «{device} · {author}»", "ok", device=device, author=author)
                return

    def warn_old(self, device: str) -> None:
        """Con una versión anterior no se pueden juntar los cambios: se dice una vez."""
        if not self.warned_old:
            self.warned_old = True
            self.log(
                f"«{device}» tiene una versión anterior: se copiará sin juntar los cambios. "
                "Lo que se sustituya se guarda antes", "old", device=device,
            )

    def device_for(self, token: str) -> str | None:
        if not token:
            return None
        for known, info in self._load().get("pairs", {}).items():
            if secrets.compare_digest(known, token):
                return info.get("device", "Móvil")
        return None


class LanSyncHandler(http.server.BaseHTTPRequestHandler):
    sync: LanSync
    server_version = "GuionStudioLAN/1"

    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return

    def _json(self, code: int, payload: Any) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _query(self) -> tuple[str, dict]:
        parsed = urllib.parse.urlparse(self.path)
        return parsed.path, {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}

    def _body(self, limit: int) -> bytes:
        length = int(self.headers.get("Content-Length") or 0)
        if length > limit:
            raise ValueError("Petición demasiado grande")
        return self.rfile.read(length) if length else b""

    def _target(self, query: dict) -> tuple[Path, Path, str]:
        root = self.sync.resolve_root(query.get("proyecto", ""))
        relative = query.get("ruta", "")
        parts = [p for p in relative.split("/") if p]
        if not parts or any(p in (".", "..") or p.startswith(".") for p in parts):
            raise ValueError("Ruta no permitida")
        target = (root / "/".join(parts)).resolve()
        if root not in target.parents:
            raise ValueError("Ruta no permitida")
        return root, target, "/".join(parts)

    def _handle(self, method: str) -> None:
        path, query = self._query()
        try:
            if path == "/gs-sync/hola" and method == "GET":
                self._json(200, {
                    "app": "GuionStudio", "lan": LAN_VERSION, "id": self.sync.device_id,
                    "name": self.sync.identity["device"], "device": self.sync.identity["device"],
                    "author": self.sync.identity["author"],
                })
                return
            if path == "/gs-sync/emparejar" and method == "POST":
                body = json.loads(self._body(4096) or b"{}")
                token = self.sync.pair(
                    body.get("code", ""), str(body.get("device", "Móvil")), str(body.get("author", ""))
                )
                self._json(200, {
                    "token": token, "id": self.sync.device_id, "name": self.sync.identity["device"],
                    "author": self.sync.identity["author"],
                })
                return
            device = self.sync.device_for(self.headers.get("X-GS-Token", ""))
            if device is None:
                self._json(401, {"error": "Este móvil no está emparejado con el PC"})
                return
            # Solo entre dispositivos del mismo autor (el móvil lo manda codificado)
            self.sync.check_author(urllib.parse.unquote(self.headers.get("X-GS-Author", "")))
            self.sync.announce(self.headers.get("X-GS-Token", ""))
            old = not (self.headers.get("X-GS-Lan") or "").isdigit() or int(self.headers["X-GS-Lan"]) < 3
            if old and path not in ("/gs-sync/proyectos", "/gs-sync/base"):
                self.sync.warn_old(device)
            if path == "/gs-sync/proyectos" and method == "GET":
                self._json(200, {"projects": self.list_projects_safe()})
            elif path == "/gs-sync/manifiesto" and method == "GET":
                root = self.sync.resolve_root(query.get("proyecto", ""))
                self.sync.log(f"«{device}» compara la Carpeta madre de «{query.get('proyecto', '')}»")
                self._json(200, {"root": str(root), **_lan_manifest(root)})
            elif path == "/gs-sync/archivo" and method == "GET":
                _, target, relative = self._target(query)
                if not target.is_file():
                    self._json(404, {"error": "El archivo ya no existe"})
                    return
                size = target.stat().st_size
                self.send_response(200)
                self.send_header("Content-Type", "application/octet-stream")
                self.send_header("Content-Length", str(size))
                # La fecha de modificación viaja con el archivo (la total decide por ella)
                self.send_header("X-GS-Mtime", str(int(target.stat().st_mtime * 1000)))
                self.end_headers()
                sent = 0
                self.sync.file_progress(relative, "movil", 0, size)
                with target.open("rb") as handle:
                    while True:
                        block = handle.read(LAN_BLOCK)
                        if not block:
                            break
                        self.wfile.write(block)
                        sent += len(block)
                        self.sync.file_progress(relative, "movil", sent, size)
                self.sync.file_done(relative, size)
                self.sync.log(f"→ móvil: {relative}", "file", path=relative, to="movil", size=size)
            elif path == "/gs-sync/archivo" and method == "PUT":
                root, target, relative = self._target(query)
                length = int(self.headers.get("Content-Length") or 0)
                target.parent.mkdir(parents=True, exist_ok=True)
                temporary = target.with_name(f".{target.name}.gs-lan")
                self.sync.file_progress(relative, "pc", 0, length)
                with temporary.open("wb") as handle:
                    left = length
                    while left > 0:
                        block = self.rfile.read(min(left, LAN_BLOCK))
                        if not block:
                            raise ValueError("La transferencia se cortó")
                        handle.write(block)
                        left -= len(block)
                        self.sync.file_progress(relative, "pc", length - left, length)
                mtime = self.headers.get("X-GS-Mtime", "")
                if mtime.isdigit():
                    os.utime(temporary, (int(mtime) / 1000, int(mtime) / 1000))
                try:
                    with FILES_LOCK:
                        self._before_replacing(query, root, target, temporary, old)
                        temporary.replace(target)
                except BaseException:
                    temporary.unlink(missing_ok=True)
                    raise
                self.sync.file_done(relative, length)
                self.sync.log(f"← móvil: {relative}", "file", path=relative, to="pc", size=length)
                self.sync.on_change()
                self._json(200, {"ok": True})
            elif path == "/gs-sync/mezcla" and method == "POST":
                body = json.loads(self._body(MAX_BASE_BYTES) or b"{}")
                root, target, relative = self._target({**query, "ruta": str(body.get("path", ""))})
                data = body.get("data")
                if target.parent != root or target.suffix.lower() != ".guion" or not isinstance(data, str):
                    raise ValueError("Solo se junta el archivo del proyecto")
                with FILES_LOCK:
                    if _sha1(target) != str(body.get("expected", "")):
                        raise FileChanged("El proyecto ha cambiado en el PC mientras se juntaba: vuelve a sincronizar")
                    if body.get("backup") and target.is_file():
                        keep_backup(root, query.get("proyecto", ""), "mezcla", self.sync.identity["device"], target)
                    temporary = target.with_name(f".{target.name}.gs-lan")
                    temporary.write_bytes(data.encode("utf-8"))
                    temporary.replace(target)
                self.sync.log(f"Juntado: {relative}", "file", path=relative, to="pc", size=len(data))
                self.sync.on_change()
                self._json(200, {"ok": True, "sha1": _sha1(target)})
            elif path == "/gs-sync/carpeta" and method == "POST":
                _, target, relative = self._target(query)
                target.mkdir(parents=True, exist_ok=True)
                self.sync.on_change()
                self._json(200, {"ok": True})
            elif path == "/gs-sync/borrar" and method == "POST":
                _, target, relative = self._target(query)
                if target.exists():
                    move_to_trash(target)
                    self.sync.log(f"Movido a la papelera: {relative}")
                    self.sync.on_change()
                self._json(200, {"ok": True})
            elif path == "/gs-sync/base" and method == "GET":
                self.sync.log(f"«{device}» lee la base de proyectos del PC")
                body = (self.sync.base_text or '{"v": 1, "recent": [], "recovery": [], "dictionaries": {}}').encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            elif path == "/gs-sync/base" and method == "PUT":
                text = self._body(MAX_BASE_BYTES).decode("utf-8")
                count = len(json.loads(text).get("recent", []))
                self.sync.incoming_base = text
                self.sync.log(f"← móvil: base con {count} proyectos recientes")
                self._json(200, {"ok": True})
            elif path == "/gs-sync/inicio" and method == "POST":
                body = json.loads(self._body(4096) or b"{}")
                mode = body.get("direction")
                direction = "pc" if mode in ("movil-pc", "total") else "movil"
                total = int(body.get("total") or 0)
                self.sync.begin(total, int(body.get("totalBytes") or 0), direction)
                label = "en las dos direcciones" if mode == "total" else ("móvil → PC" if direction == "pc" else "PC → móvil")
                self.sync.log(f"Empieza la copia: {total} archivos ({label})", "start", total=total, to=direction)
                self._json(200, {"ok": True})
            elif path == "/gs-sync/fin" and method == "POST":
                body = json.loads(self._body(4096) or b"{}")
                with self.sync.lock:
                    if self.sync.transfer is not None:
                        self.sync.transfer["active"] = False
                self.sync.log(str(body.get("text", "Sincronización terminada"))[:200], "fin")
                self.sync.on_change()
                self._json(200, {"ok": True})
            else:
                self._json(404, {"error": "No encontrado"})
        except PermissionError as error:
            self._json(403, {"error": str(error)})
        except FileChanged as error:
            self._json(412, {"error": str(error), "changed": True})
        except AuthorMismatch as error:
            self._json(409, {"error": str(error), "author": self.sync.identity["author"]})
        except Exception as error:  # el móvil muestra el mensaje
            self.sync.log(f"Error: {error}", "error")
            self._json(400, {"error": str(error)})

    def _before_replacing(self, query: dict, root: Path, target: Path, new: Path, old: bool) -> None:
        """Nada se sustituye sin comprobar que es lo que se comparó y sin guardar lo que había."""
        current = _sha1(target)
        expected = self.headers.get("X-GS-Replaces")
        if expected is not None and expected != current:
            raise FileChanged(f"«{target.name}» ha cambiado en el PC mientras se copiaba: vuelve a sincronizar")
        if not current or current == _sha1(new):
            return
        if target.parent == root and target.suffix.lower() == ".guion":
            keep_backup(root, query.get("proyecto", ""), "version", self.sync.identity["device"], target)
        elif old or self.headers.get("X-GS-Trash"):
            move_to_trash(target)

    def list_projects_safe(self) -> list[str]:
        try:
            return self.sync.list_projects()
        except Exception:
            return []

    def do_GET(self) -> None:  # noqa: N802
        self._handle("GET")

    def do_POST(self) -> None:  # noqa: N802
        self._handle("POST")

    def do_PUT(self) -> None:  # noqa: N802
        self._handle("PUT")


def main() -> int:
    try:
        import gi

        gi.require_version("Gtk", "4.0")
        gi.require_version("Adw", "1")
        gi.require_version("WebKit", "6.0")
        from gi.repository import Adw, Gdk, Gio, GLib, Gtk, WebKit
    except (ImportError, ValueError) as exc:
        print(
            "Error: faltan dependencias nativas de GNOME (GTK4, Libadwaita o WebKitGTK 6.0).\n"
            f"Detalle: {exc}\n\n"
            "Instala los paquetes según tu distribución:\n"
            "  Ubuntu/Debian: sudo apt install python3-gi gir1.2-gtk-4.0 gir1.2-adw-1 gir1.2-webkit-6.0\n"
            "  Fedora:        sudo dnf install python3-gobject gtk4 libadwaita webkitgtk6.0\n"
            "  Arch Linux:    sudo pacman -S python-gobject gtk4 libadwaita webkitgtk-6.0\n",
            file=sys.stderr,
        )
        return 1

    dist_dir = find_dist_dir()
    if dist_dir is None:
        print(
            "Error: no se encontró la carpeta compilada 'dist/'.\n"
            "Ejecuta primero: npm install && npm run build\n",
            file=sys.stderr,
        )
        return 1

    server = LocalServer(dist_dir)
    server.start()

    data_root = Path(GLib.get_user_data_dir()) / "guionstudio"
    cache_root = Path(GLib.get_user_cache_dir()) / "guionstudio"
    LocalBridgeState.places = data_root / "carpetas.json"
    data_root.mkdir(parents=True, exist_ok=True)
    cache_root.mkdir(parents=True, exist_ok=True)

    class GuionStudioWindow(Adw.ApplicationWindow):
        def __init__(self, app: Adw.Application) -> None:
            super().__init__(application=app, title=APP_TITLE)
            self.set_default_size(1340, 860)
            self.set_size_request(760, 520)

            network_session = WebKit.NetworkSession.new(
                str(data_root / "webdata"),
                str(cache_root / "webcache"),
            )
            network_session.connect("download-started", self._on_download_started)

            self.webview = WebKit.WebView(network_session=network_session)
            settings = self.webview.get_settings()
            settings.set_enable_developer_extras(True)
            settings.set_enable_webgl(True)
            settings.set_allow_file_access_from_file_urls(True)
            settings.set_enable_write_console_messages_to_stdout(False)
            settings.set_javascript_can_access_clipboard(True)

            self.webview.connect("decide-policy", self._on_decide_policy)

            # Botones de ventana dibujados por la propia interfaz
            manager = self.webview.get_user_content_manager()
            manager.connect("script-message-received::gs", self._on_window_message)
            manager.register_script_message_handler("gs", None)
            manager.connect("script-message-with-reply-received::folders", self._on_folders)
            manager.register_script_message_handler_with_reply("folders", None)
            self._closing = False
            self.connect("close-request", self._on_close_request)
            # Al volver a la ventana se releen las carpetas creadas desde fuera
            self.connect("notify::is-active", self._on_active)

            self._press = None
            click = Gtk.GestureClick(button=0)
            click.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
            click.connect("pressed", self._on_press)
            self.webview.add_controller(click)

            # Color de fondo de la app mientras carga, sin destellos
            paper = Gdk.RGBA()
            paper.parse("#e9e7e2")
            self.webview.set_background_color(paper)
            self.set_content(self.webview)
            self.webview.load_uri(server.url)

        def _on_close_request(self, _window):
            # La primera vez se muestra la despedida; una segunda petición cierra ya
            if self._closing or self.webview.is_loading():
                return False
            self._closing = True
            # La página avisa si hay cambios sin guardar («close-hold» para el reloj y
            # «close-cancel» deja seguir trabajando); si no, se despide y pide «quit»
            self.webview.evaluate_javascript(
                "window.gsRequestClose ? window.gsRequestClose() : window.gsGoodbye ? window.gsGoodbye() : "
                "window.webkit.messageHandlers.gs.postMessage('quit')",
                -1, None, None, None, None, None,
            )
            self._close_timer = GLib.timeout_add(4000, self._quit)  # por si la página no responde
            return True

        def _quit(self):
            if getattr(self, "_lan_sync", None) is not None:
                self._lan_sync.stop()
            if getattr(self, "_collab", None) is not None:
                self._collab.stop()
            self.destroy()
            return False

        def _on_active(self, window, _param):
            if window.is_active():
                self.webview.evaluate_javascript(
                    "window.dispatchEvent(new Event('gs-refresh'))", -1, None, None, None, None, None
                )

        def _on_folders(self, _manager, value, reply):
            context = value.get_context()
            string_type = type(value)

            def answer(request, destination=None):
                try:
                    base, store = self._folder_places()
                    action = str(request.get("action", ""))
                    if action.startswith("app-update"):
                        result = self._update_request(action, request)
                        reply.return_value(string_type.new_string(context, json.dumps(result)))
                        return
                    if action.startswith("colab-"):
                        self._collab_request(action, request, reply, string_type, context)
                        return
                    if action.startswith("lan-"):
                        result = self._lan_request(action, request)
                        reply.return_value(string_type.new_string(context, json.dumps(result)))
                        return
                    result, to_open = folders_request(base, request, store, destination)
                    if to_open:
                        Gio.AppInfo.launch_default_for_uri(to_open.as_uri(), None)
                    reply.return_value(string_type.new_string(context, json.dumps(result)))
                except Exception as error:  # el mensaje se muestra en la interfaz
                    reply.return_error_message(str(error))

            try:
                request = json.loads(value.to_string())
            except ValueError as error:
                reply.return_error_message(str(error))
                return True

            choosing = request.get("action") == "received-choose"
            if request.get("action") != "move" and not choosing:
                answer(request)
                return True

            # El destino solo lo elige la persona en el diálogo del sistema
            def chosen(dialog, result):
                try:
                    folder = dialog.select_folder_finish(result)
                except GLib.Error:
                    answer(request if choosing else {**request, "action": "list"})
                    return
                if folder.get_path():
                    answer(request, folder.get_path())
                else:
                    reply.return_error_message("Elige una carpeta de este equipo o de un disco montado")

            Gtk.FileDialog(title="Elegir dónde guardar los guiones recibidos" if choosing else "Elegir dónde guardar la Carpeta madre").select_folder(self, None, chosen)
            return True

        def _folder_places(self) -> tuple[Path, Path]:
            documents = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOCUMENTS)
            base = Path(documents or Path.home() / "Documents") / "GuionStudio"
            store = Path(GLib.get_user_data_dir()) / "guionstudio" / "carpetas.json"
            return base, store

        def _lan(self) -> LanSync:
            if getattr(self, "_lan_sync", None) is None:
                def resolve_root(project: str) -> Path:
                    base, store = self._folder_places()
                    result, _ = folders_request(base, {"action": "list", "project": project}, store)
                    return Path(result["root"]).resolve()

                def list_projects() -> list[str]:
                    base, store = self._folder_places()
                    names: set[str] = set()
                    try:
                        names.update(json.loads(store.read_text(encoding="utf-8")).keys())
                    except (OSError, ValueError):
                        pass
                    if base.is_dir():
                        names.update(
                            child.name for child in base.iterdir()
                            if (child / "Carpeta madre").is_dir()
                        )
                    return sorted(names, key=str.lower)

                def changed() -> None:
                    GLib.idle_add(
                        lambda: self.webview.evaluate_javascript(
                            "window.dispatchEvent(new Event('gs-refresh'));"
                            "window.dispatchEvent(new Event('gs-synced'))", -1, None, None, None, None, None
                        ) and False
                    )

                self._lan_sync = LanSync(
                    data_root / "lan-emparejados.json", resolve_root, list_projects, changed
                )
            return self._lan_sync

        def _update_request(self, action: str, request: dict) -> dict:
            if getattr(self, "_updater", None) is None:
                app = self.get_application()
                self._updater = AppUpdater(cache_root, lambda: GLib.idle_add(app.quit))
            return self._updater.request(action, request)

        def _collab_request(self, action, request, reply, string_type, context) -> None:
            """La red puede tardar: se pregunta en otro hilo y se contesta en el de la ventana"""
            if getattr(self, "_collab", None) is None:
                self._collab = LanCollab()
            collab = self._collab

            def finish(result, error):
                if error is None:
                    reply.return_value(string_type.new_string(context, json.dumps(result)))
                else:
                    reply.return_error_message(str(error))
                return False

            def work():
                try:
                    result, error = collab_request(collab, action, request), None
                except Exception as problem:  # el mensaje se muestra en la interfaz
                    result, error = None, problem
                GLib.idle_add(finish, result, error)

            threading.Thread(target=work, daemon=True).start()

        def _lan_request(self, action: str, request: dict) -> dict:
            lan = self._lan()
            if action == "lan-start":
                return lan.start(request.get("identity", ""), request.get("base", ""))
            if action == "lan-identity":
                lan.set_identity(request.get("identity", ""))
                return lan.status(int(request.get("after") or 0))
            if action == "lan-take-base":
                return lan.take_base()
            if action == "lan-stop":
                return lan.stop()
            if action == "lan-forget":
                return lan.forget()
            if action == "lan-status":
                return lan.status(int(request.get("after") or 0))
            raise ValueError("Acción de sincronización desconocida")

        def _on_press(self, gesture, _n, x, y):
            self._press = (
                gesture.get_current_event_device(),
                gesture.get_current_button(),
                x,
                y,
                gesture.get_current_event_time(),
            )

        def _on_window_message(self, _manager, value):
            action = value.to_string()
            if action == "quit":
                self.destroy()
            elif action == "close-hold":
                # Se está preguntando si guardar: no se cierra solo
                if getattr(self, "_close_timer", None):
                    GLib.source_remove(self._close_timer)
                    self._close_timer = None
            elif action == "close-cancel":
                self._closing = False
            elif action == "close":
                self.close()
            elif action == "minimize":
                self.minimize()
            elif action == "maximize":
                self.unmaximize() if self.is_maximized() else self.maximize()
            elif action == "drag" and self._press:
                device, button, x, y, time = self._press
                dx, dy = self.get_surface_transform()
                self.get_surface().begin_move(device, button, x + dx, y + dy, time)

        def _on_decide_policy(self, _webview, decision, decision_type):
            if decision_type == WebKit.PolicyDecisionType.NEW_WINDOW_ACTION:
                nav = decision.get_navigation_action()
                uri = nav.get_request().get_uri() if nav and nav.get_request() else None
                if uri and uri.startswith(("http://", "https://", "mailto:")) and not uri.startswith(server.url):
                    Gtk.UriLauncher.new(uri).launch(self, None, None, None)
                    decision.ignore()
                    return True
            return False

        def _on_download_started(self, _session, download: WebKit.Download) -> None:
            download.connect("decide-destination", self._on_decide_destination)

        def _on_decide_destination(self, download: WebKit.Download, suggested_filename: str) -> bool:
            safe_name = os.path.basename(suggested_filename or "proyecto.guion") or "proyecto.guion"
            tmp_dir = cache_root / "downloads"
            tmp_dir.mkdir(parents=True, exist_ok=True)
            tmp_path = tmp_dir / safe_name
            tmp_uri = Gio.File.new_for_path(str(tmp_path)).get_uri()
            download.set_allow_overwrite(True)
            download.set_destination(tmp_uri)

            def on_finished(_dl: WebKit.Download) -> None:
                if not tmp_path.is_file():
                    return
                dialog = Gtk.FileDialog.new()
                dialog.set_title("Guardar archivo")
                dialog.set_initial_name(safe_name)
                downloads_dir = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOWNLOAD)
                if downloads_dir:
                    dialog.set_initial_folder(Gio.File.new_for_path(downloads_dir))

                def on_saved(dlg: Gtk.FileDialog, result: Gio.AsyncResult) -> None:
                    try:
                        dest = dlg.save_finish(result)
                        src = Gio.File.new_for_path(str(tmp_path))
                        src.move(dest, Gio.FileCopyFlags.OVERWRITE, None, None, None)
                    except GLib.Error:
                        try:
                            tmp_path.unlink(missing_ok=True)
                        except OSError:
                            pass

                dialog.save(self, None, on_saved)

            download.connect("finished", on_finished)
            return True

    class GuionStudioApp(Adw.Application):
        def __init__(self) -> None:
            super().__init__(application_id=APP_ID, flags=Gio.ApplicationFlags.DEFAULT_FLAGS)

        def do_activate(self) -> None:
            win = self.props.active_window
            if not win:
                win = GuionStudioWindow(self)
            win.present()

    app = GuionStudioApp()
    try:
        return app.run(sys.argv)
    finally:
        server.stop()


if __name__ == "__main__":
    raise SystemExit(main())
