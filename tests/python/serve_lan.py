"""Servidor de sincronización de verdad para las pruebas: serve_lan.py <carpeta> [versión]. Acaba al cerrar la entrada."""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "gnome"))
import guionstudio as core  # noqa: E402

base = Path(sys.argv[1]) / "GuionStudio"
base.mkdir(parents=True, exist_ok=True)
core.LAN_PORT = 0
core.LAN_VERSION = int(sys.argv[2]) if len(sys.argv) > 2 else core.LAN_VERSION
trash = Path(sys.argv[1]) / "papelera"
trash.mkdir(exist_ok=True)
core.move_to_trash = lambda p: p.rename(trash / f"{len(list(trash.iterdir()))}-{p.name}")


def root(project):
    folder = (base / project / "Carpeta madre").resolve()
    folder.mkdir(parents=True, exist_ok=True)
    return folder


sync = core.LanSync(
    Path(sys.argv[1]) / "pairs.json",
    root,
    lambda: sorted(p.name for p in base.iterdir() if (p / "Carpeta madre").is_dir()),
    lambda: None,
)
sync.start(json.dumps({"device": "PC de Ana", "author": "Ana"}))
print(json.dumps({"port": sync.httpd.server_address[1], "code": sync.code}), flush=True)
for line in sys.stdin:
    order = json.loads(line)
    if "base" in order:
        sync.base_text = order["base"]
    print(json.dumps({"incoming": sync.incoming_base, "events": sync.status()["events"]}), flush=True)
sync.stop()
