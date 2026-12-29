#!/usr/bin/env python3
"""GuionStudio para Mac: la misma app del PC en una ventana nativa de macOS.

Reutiliza toda la lógica del lanzador de GNOME (gnome/guionstudio.py): el servidor local
de la interfaz, la Carpeta madre, las miniaturas de Medias y la Sincronización LAN. Solo
cambia la ventana: en lugar de GTK y WebKitGTK usa pywebview, que en macOS abre la vista
web del sistema (WKWebView).

La interfaz llama a la Carpeta madre con window.pywebview.api.folders(mensaje), el mismo
mensaje JSON que en GNOME va por window.webkit.messageHandlers.folders (src/lib/folderBridge.ts).
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
from pathlib import Path

APP_NAME = "GuionStudio"
# La interfaz reconoce esta marca en la dirección y usa el puente de pywebview
HOST_MARK = "?gs-host=pywebview"


def _resource_dir() -> Path:
    """Carpeta con los recursos: dentro de la app empaquetada o junto a este archivo."""
    if getattr(sys, "frozen", False):
        return Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
    return Path(__file__).resolve().parent


def _user_dirs() -> tuple[Path, Path]:
    """(datos, caché) donde macOS espera los de cada app; en otros sistemas, los de XDG."""
    if sys.platform == "darwin":
        library = Path.home() / "Library"
        return library / "Application Support" / APP_NAME, library / "Caches" / APP_NAME
    data = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    cache = Path(os.environ.get("XDG_CACHE_HOME") or Path.home() / ".cache")
    return data / "guionstudio-mac", cache / "guionstudio-mac"


DATA_DIR, CACHE_DIR = _user_dirs()
DATA_DIR.mkdir(parents=True, exist_ok=True)
CACHE_DIR.mkdir(parents=True, exist_ok=True)
# Las miniaturas del lanzador común van a la caché de la app (usa XDG_CACHE_HOME/guionstudio)
os.environ.setdefault("XDG_CACHE_HOME", str(CACHE_DIR.parent if sys.platform == "darwin" else CACHE_DIR))

# La lógica común vive en gnome/guionstudio.py (en la app empaquetada, junto a este módulo)
RESOURCES = _resource_dir()
for candidate in (RESOURCES, RESOURCES.parent / "gnome"):
    if (candidate / "guionstudio.py").is_file() or (candidate / "guionstudio.pyc").is_file():
        sys.path.insert(0, str(candidate))
        break
if (RESOURCES / "web-dist" / "index.html").is_file():
    os.environ.setdefault("GUIONSTUDIO_DIST", str(RESOURCES / "web-dist"))

import guionstudio as core  # noqa: E402  (después de preparar la ruta)
import webview  # noqa: E402


def documents_dir() -> Path:
    return Path.home() / "Documents"


def open_with_system(path: Path) -> None:
    command = ["open", str(path)] if sys.platform == "darwin" else ["xdg-open", str(path)]
    subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


class Api:
    """Lo que la interfaz puede pedir a la app (window.pywebview.api)."""

    def __init__(self) -> None:
        self._window: webview.Window | None = None
        self._lan_sync: core.LanSync | None = None
        self._collab: core.LanCollab | None = None
        self._lock = threading.Lock()

    # Carpeta madre: mismas acciones que folders_request() del lanzador de GNOME
    def folders(self, message: str) -> str:
        try:
            request = json.loads(message)
            action = str(request.get("action", ""))
            if action.startswith("app-update"):
                return json.dumps({"ok": True, "reply": self._update_request(action, request)})
            if action.startswith("colab-"):
                return json.dumps({"ok": True, "reply": core.collab_request(self._colab(), action, request)})
            if action.startswith("lan-"):
                return json.dumps({"ok": True, "reply": self._lan_request(action, request)})
            destination = None
            if action == "move":
                destination = self._choose_folder()
                if destination is None:  # cancelado: se queda donde estaba
                    request = {**request, "action": "list"}
            elif action == "received-choose":
                destination = self._choose_folder()
            base, store = self._places()
            result, to_open = core.folders_request(base, request, store, destination)
            if to_open:
                open_with_system(to_open)
            return json.dumps({"ok": True, "reply": result})
        except Exception as error:  # el mensaje se muestra en la interfaz
            return json.dumps({"ok": False, "error": str(error)})

    def _choose_folder(self) -> str | None:
        if self._window is None:
            return None
        chosen = self._window.create_file_dialog(webview.FOLDER_DIALOG, directory=str(documents_dir()))
        if not chosen:
            return None
        return str(chosen[0] if isinstance(chosen, (list, tuple)) else chosen)

    @staticmethod
    def _places() -> tuple[Path, Path]:
        return documents_dir() / "GuionStudio", DATA_DIR / "carpetas.json"

    # Sincronización LAN: el Mac hace de «PC», el móvil se conecta a él
    def _lan(self) -> core.LanSync:
        with self._lock:
            if self._lan_sync is None:

                def resolve_root(project: str) -> Path:
                    base, store = self._places()
                    result, _ = core.folders_request(base, {"action": "list", "project": project}, store)
                    return Path(result["root"]).resolve()

                def list_projects() -> list[str]:
                    base, store = self._places()
                    names: set[str] = set()
                    try:
                        names.update(json.loads(store.read_text(encoding="utf-8")).keys())
                    except (OSError, ValueError):
                        pass
                    if base.is_dir():
                        names.update(c.name for c in base.iterdir() if (c / "Carpeta madre").is_dir())
                    return sorted(names, key=str.lower)

                self._lan_sync = core.LanSync(
                    DATA_DIR / "lan-emparejados.json", resolve_root, list_projects, self.synced
                )
            return self._lan_sync

    # Colaborar por wifi: aparte de la sincronización, solo recibe y entrega paquetes
    def _colab(self) -> core.LanCollab:
        with self._lock:
            if self._collab is None:
                self._collab = core.LanCollab()
            return self._collab

    # «Actualizar programa»: descarga e instala la última versión desde GitHub
    def _update_request(self, action: str, request: dict) -> dict:
        if getattr(self, "_updater", None) is None:
            self._updater = core.AppUpdater(CACHE_DIR, lambda: self._window.destroy() if self._window else os._exit(0))
        return self._updater.request(action, request)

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

    def refresh(self) -> None:
        """Pide a la interfaz que relea las carpetas (cambios desde fuera o por la sincronización)."""
        self._tell("gs-refresh")

    def synced(self) -> None:
        """El móvil ha cambiado algo: además se releen los proyectos abiertos."""
        self._tell("gs-refresh")
        self._tell("gs-synced")

    def _tell(self, event: str) -> None:
        if self._window is not None:
            try:
                self._window.evaluate_js(f"window.dispatchEvent(new Event('{event}'))")
            except Exception:
                pass

    # Cerrar la ventana: si hay cambios sin guardar la página pregunta antes (gsRequestClose)
    _allow_close = False

    def quit(self) -> None:
        """La página ya ha preguntado (o no había nada sin guardar): se cierra de verdad."""
        self._allow_close = True
        if self._window is not None:
            self._window.destroy()

    def on_closing(self):
        if self._allow_close or self._window is None:
            return True

        def ask():
            try:
                asked = self._window.evaluate_js("window.gsRequestClose ? (window.gsRequestClose(), 'si') : 'no'")
            except Exception:  # la página no responde: se cierra
                asked = "no"
            if asked != "si":
                self.quit()

        threading.Thread(target=ask, daemon=True).start()
        return False

    def stop(self) -> None:
        for service in (self._lan_sync, self._collab):
            if service is not None:
                try:
                    service.stop()
                except Exception:
                    pass


# Al volver a la ventana se releen las carpetas creadas desde Finder
ON_LOADED_JS = """
window.addEventListener('focus', function () { window.dispatchEvent(new Event('gs-refresh')); });
"""


def smoke_test(dist_dir: Path) -> int:
    """GUIONSTUDIO_SMOKE=1: comprueba la app empaquetada sin abrir ventana (lo usa la compilación)."""
    import urllib.request

    server = core.LocalServer(dist_dir)
    server.start()
    try:
        html = urllib.request.urlopen(server.url + HOST_MARK, timeout=10).read().decode("utf-8")
        assert "<div id=\"root\">" in html, "index.html sin la interfaz"
        if sys.platform == "darwin":
            import webview.platforms.cocoa  # noqa: F401  (la ventana nativa de macOS)
        api = Api()
        reply = json.loads(api.folders(json.dumps({"action": "lan-status", "project": ""})))
        assert reply["ok"], reply
        # Colaborar por wifi: se abre la espera con un código y se cierra
        for action in ("colab-start", "colab-status", "colab-stop"):
            reply_colab = json.loads(api.folders(json.dumps({"action": action, "doors": "[]", "id": "prueba"})))
            assert reply_colab["ok"], reply_colab
        print(f"GuionStudio OK: interfaz en {dist_dir}, puente y sincronización listos")
        return 0
    finally:
        server.stop()


def main() -> int:
    dist_dir = core.find_dist_dir()
    if dist_dir is None:
        print("Error: no se encontró la interfaz compilada (web-dist).", file=sys.stderr)
        return 1
    if os.environ.get("GUIONSTUDIO_SMOKE"):
        return smoke_test(dist_dir)

    server = core.LocalServer(dist_dir)
    core.LocalBridgeState.places = Api._places()[1]
    server.start()

    api = Api()
    window = webview.create_window(
        APP_NAME,
        server.url + HOST_MARK,
        js_api=api,
        width=1340,
        height=860,
        min_size=(760, 520),
        background_color="#e9e7e2",
        text_select=True,
    )
    api._window = window
    window.events.loaded += lambda: window.evaluate_js(ON_LOADED_JS)
    window.events.closing += api.on_closing
    window.events.closed += api.stop

    # Las exportaciones (PDF, Word…) se descargan con el diálogo «Guardar» del sistema
    webview.settings["ALLOW_DOWNLOADS"] = True
    webview.settings["OPEN_EXTERNAL_LINKS_IN_BROWSER"] = True
    try:
        webview.start(
            private_mode=False,  # conserva proyectos recientes y ajustes entre sesiones
            storage_path=str(DATA_DIR / "webdata"),
            debug=bool(os.environ.get("GUIONSTUDIO_DEBUG")),
        )
    finally:
        api.stop()
        server.stop()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
