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
import urllib.parse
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
            if ext in {".guion", ".json"}:
                try:
                    raw = rp.read_text(encoding="utf-8", errors="replace")
                    parsed = json.loads(raw)
                    if ext == ".json" and not _looks_like_project_dict(parsed):
                        return
                    if isinstance(parsed, dict):
                        title = _extract_title_from_json(parsed, rp.stem)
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
        return _is_within(target, self.docs_roots) or _is_within(target, self.legacy_roots)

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
            return key in self.allowed_read_files


# Fotos y vídeos de las Carpetas madre que ha abierto la app. Solo se sirven con
# esta clave, que cambia en cada arranque, y solo desde esas carpetas.
MEDIA_TOKEN = secrets.token_urlsafe(18)
MEDIA_ROOTS: set[Path] = set()
MEDIA_EXTS = {
    ".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".svg", ".avif",
    ".mp4", ".m4v", ".webm", ".mov", ".mkv", ".ogv", ".avi",
}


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

    def do_GET(self) -> None:  # noqa: N802
        parsed = urllib.parse.urlparse(self.path)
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
            self._send_media(urllib.parse.parse_qs(parsed.query).get("p", [""])[0])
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

    def _send_media(self, raw: str) -> None:
        """Sirve una foto o un vídeo por partes (Range), para poder avanzar en los vídeos."""
        try:
            target = Path(raw).resolve()
        except (OSError, ValueError):
            target = None
        allowed = target is not None and any(root in target.parents for root in MEDIA_ROOTS)
        if not allowed or not target.is_file() or target.suffix.lower() not in MEDIA_EXTS:
            self.send_error(404)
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
        return super().send_head()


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


def _folder_name(name: str) -> str:
    return re.sub(r"[\\/\x00-\x1f]", " ", str(name)).strip().strip(".").strip()[:80]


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
        try:
            run = subprocess.run(
                ["pdftotext", "-layout", "-enc", "UTF-8", str(source), "-"],
                capture_output=True, timeout=30, check=True,
            )
        except (OSError, subprocess.SubprocessError) as error:
            raise ValueError("No se pudo leer el PDF (instala poppler-utils)") from error
        reply["text"] = run.stdout.decode("utf-8", "replace")
        if not reply["text"].strip():
            raise ValueError("Este PDF no contiene texto: probablemente es una imagen")
    return reply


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


def folders_request(
    base: Path, request: dict, store: Path, destination: str | None = None
) -> tuple[dict, Path | None]:
    """Gestiona la Carpeta madre de un proyecto sin salir nunca de ella."""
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
    action = request.get("action")
    notice = ""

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
            root = target
            if root.exists():
                remember(root)
            saved = None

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
            from gi.repository import Gio

            Gio.File.new_for_path(str(target)).trash(None)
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
            self.webview.evaluate_javascript(
                "window.gsGoodbye ? window.gsGoodbye() : "
                "window.webkit.messageHandlers.gs.postMessage('quit')",
                -1, None, None, None, None, None,
            )
            GLib.timeout_add(4000, self._quit)  # por si la página no responde
            return True

        def _quit(self):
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
                    documents = GLib.get_user_special_dir(GLib.UserDirectory.DIRECTORY_DOCUMENTS)
                    base = Path(documents or Path.home() / "Documents") / "GuionStudio"
                    store = Path(GLib.get_user_data_dir()) / "guionstudio" / "carpetas.json"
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

            if request.get("action") != "move":
                answer(request)
                return True

            # El destino solo lo elige la persona en el diálogo del sistema
            def chosen(dialog, result):
                try:
                    folder = dialog.select_folder_finish(result)
                except GLib.Error:
                    answer({**request, "action": "list"})
                    return
                if folder.get_path():
                    answer(request, folder.get_path())
                else:
                    reply.return_error_message("Elige una carpeta de este equipo o de un disco montado")

            Gtk.FileDialog(title="Elegir dónde guardar la Carpeta madre").select_folder(self, None, chosen)
            return True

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
                if uri and uri.startswith(("http://", "https://")) and not uri.startswith(server.url):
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
