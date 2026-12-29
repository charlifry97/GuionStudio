"""Sincronización: lo que hace el PC cuando el móvil junta o sustituye archivos."""
import base64
import hashlib
import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "gnome"))
import guionstudio as core  # noqa: E402

sha = lambda text: hashlib.sha1(text.encode()).hexdigest()  # noqa: E731
guion = lambda content: json.dumps({"version": 2, "title": "La casa", "content": content})  # noqa: E731


class Lan(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "La casa" / "Carpeta madre"
        self.root.mkdir(parents=True)
        self.changes = []
        self.sync = core.LanSync(
            Path(tmp.name) / "pairs.json", lambda _: self.root.resolve(), lambda: ["La casa"], lambda: self.changes.append(1)
        )
        patcher = mock.patch.object(core, "LAN_PORT", 0)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.trash = []

        def trash(path):
            self.trash.append(path.read_text())
            path.unlink()

        patcher = mock.patch.object(core, "move_to_trash", trash)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.sync.start(json.dumps({"device": "PC", "author": "Ana"}))
        self.addCleanup(self.sync.stop)
        self.token = self.sync.pair(self.sync.code, "Móvil de Ana", "Ana")

    def test_el_autoguardado_del_pc_espera_a_que_termine_la_mezcla(self):
        target = self.root / "La casa.guion"
        target.write_text(guion("uno"))
        base = self.root.parents[1]
        real, tries = core.keep_backup, []

        def autosave():
            request = {"action": "overwrite", "project": "La casa", "path": target.name, "data": base64.b64encode(b"autoguardado").decode(),
                       "mtime": str(int(before * 1000))}
            try:
                core.folders_request(base, request, base / "places.json")
                tries.append("guardado")
            except ValueError as error:
                tries.append(str(error)[:8])

        def slow(*args, **kwargs):
            thread = threading.Thread(target=autosave)
            thread.start()
            thread.join(0.3)
            self.addCleanup(thread.join)
            self.thread = thread
            return real(*args, **kwargs)

        before = target.stat().st_mtime
        body = json.dumps({"path": target.name, "expected": sha(guion("uno")), "data": guion("juntado"), "backup": True})
        with mock.patch.object(core, "keep_backup", slow):
            status, _ = self.ask("POST", "/mezcla?proyecto=La%20casa", body)
        self.thread.join()
        self.assertEqual((status, tries), (200, ["changed:"]))
        self.assertEqual(target.read_text(), guion("juntado"))

    def ask(self, method, path, body=None, lan="3", **headers):
        port = self.sync.httpd.server_address[1]
        request = urllib.request.Request(
            f"http://127.0.0.1:{port}/gs-sync{path}", method=method, data=body.encode() if body is not None else None
        )
        request.add_header("X-GS-Token", self.token)
        request.add_header("X-GS-Author", "Ana")
        if lan:
            request.add_header("X-GS-Lan", lan)
        for key, value in headers.items():
            request.add_header(key.replace("_", "-"), value)
        try:
            with urllib.request.urlopen(request, timeout=5) as reply:
                return reply.status, json.loads(reply.read() or b"{}")
        except urllib.error.HTTPError as error:
            return error.code, json.loads(error.read() or b"{}")

    def merge(self, **body):
        return self.ask("POST", "/mezcla?proyecto=La%20casa", json.dumps({"path": "La casa.guion", **body}))

    def put(self, path, text, **headers):
        return self.ask("PUT", "/archivo?" + urllib.parse.urlencode({"proyecto": "La casa", "ruta": path}), text, **headers)

    def backups(self):
        folder = self.root.parent / core.BACKUPS_FOLDER
        return sorted(folder.iterdir()) if folder.is_dir() else []

    def old_notices(self):
        return [e for e in self.sync.status()["events"] if e["kind"] == "old"]

    def test_dice_que_sabe_juntar(self):
        self.assertEqual(self.ask("GET", "/hola")[1]["lan"], 3)

    def test_guarda_lo_juntado_y_una_copia_de_lo_que_habia(self):
        target = self.root / "La casa.guion"
        target.write_text(guion("Antes"))
        code, reply = self.merge(expected=sha(guion("Antes")), data=guion("Los dos"), backup=True)
        self.assertEqual((code, reply["sha1"]), (200, sha(guion("Los dos"))))
        self.assertEqual(target.read_text(), guion("Los dos"))
        [copy] = self.backups()
        self.assertRegex(copy.name, r"^\d+\.mezcla\.0\.[\w-]*\.gscopia$")
        saved = json.loads(copy.read_text())
        self.assertEqual((saved["v"], saved["kind"], saved["from"], saved["title"]), (1, "mezcla", "PC", "La casa"))
        self.assertEqual(saved["project"]["content"], "Antes")
        self.assertTrue(self.changes)

    def test_si_el_archivo_ha_cambiado_no_lo_toca(self):
        target = self.root / "La casa.guion"
        target.write_text(guion("Recién escrito"))
        code, _ = self.merge(expected=sha(guion("Antes")), data=guion("Los dos"), backup=True)
        self.assertEqual((code, target.read_text(), self.backups()), (412, guion("Recién escrito"), []))
        target.unlink()
        self.assertEqual(self.merge(expected=sha(guion("Antes")), data=guion("x"))[0], 412)
        self.assertFalse(target.exists())

    def test_solo_junta_el_archivo_del_proyecto(self):
        for path in ("Guion/Otro.guion", "../La casa.guion", "nota.txt", ".oculto.guion"):
            self.assertEqual(self.ask("POST", "/mezcla?proyecto=x", json.dumps({"path": path, "expected": "", "data": "{}"}))[0], 400)

    def test_no_acumula_copias(self):
        text = guion("0")
        (self.root / "La casa.guion").write_text(text)
        for i in range(1, 9):
            code, _ = self.merge(expected=sha(text), data=(new := guion(str(i))), backup=True)
            self.assertEqual(code, 200)
            text = new
        contents = [json.loads(b.read_text())["project"]["content"] for b in self.backups()]
        self.assertEqual(contents, ["3", "4", "5", "6", "7"])

    def test_antes_de_sustituir_un_proyecto_hace_copia(self):
        target = self.root / "La casa.guion"
        target.write_text(guion("Lo del PC"))
        self.assertEqual(self.put("La casa.guion", guion("Lo del móvil"))[0], 200)
        [copy] = self.backups()
        self.assertIn(".version.0.", copy.name)
        self.assertEqual(json.loads(copy.read_text())["project"]["content"], "Lo del PC")
        self.put("La casa.guion", guion("Lo del móvil"))
        self.assertEqual(len(self.backups()), 1)

    def test_un_proyecto_danado_tambien_se_copia(self):
        (self.root / "La casa.guion").write_text("{roto")
        self.put("La casa.guion", guion("Nuevo"))
        [copy] = self.backups()
        self.assertEqual(json.loads(copy.read_text())["raw"], "{roto")

    def test_un_movil_anterior_avisa_y_lo_sustituido_va_a_la_papelera(self):
        (self.root / "nota.txt").write_text("del PC")
        self.ask("GET", "/manifiesto?proyecto=La%20casa", lan="")
        self.ask("GET", "/manifiesto?proyecto=La%20casa", lan="")
        self.assertEqual(len(self.old_notices()), 1)
        self.put("nota.txt", "del móvil", lan="")
        self.assertEqual((self.trash, (self.root / "nota.txt").read_text()), (["del PC"], "del móvil"))

    def test_un_movil_nuevo_solo_usa_la_papelera_si_lo_pide(self):
        (self.root / "nota.txt").write_text("uno")
        self.put("nota.txt", "dos")
        self.assertEqual(self.trash, [])
        self.put("nota.txt", "tres", X_GS_Trash="1")
        self.assertEqual((self.trash, self.old_notices()), (["dos"], []))

    def test_no_sustituye_un_archivo_que_ha_cambiado_desde_que_se_comparo(self):
        (self.root / "nota.txt").write_text("cambiado")
        self.assertEqual(self.put("nota.txt", "nuevo", X_GS_Replaces=sha("antes"))[0], 412)
        self.assertEqual((self.root / "nota.txt").read_text(), "cambiado")
        self.assertEqual(self.put("nota.txt", "nuevo", X_GS_Replaces=sha("cambiado"))[0], 200)


if __name__ == "__main__":
    unittest.main()
