"""Copias de seguridad: junto a la Carpeta madre, pero fuera de ella."""
import base64
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "gnome"))
import guionstudio as core  # noqa: E402

b64 = lambda text: base64.b64encode(text.encode()).decode()  # noqa: E731


class Backups(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.base = self.tmp / "GuionStudio"
        self.project = self.base / "La casa"

    def ask(self, action, destination=None, **extra):
        reply, _ = core.folders_request(
            self.base, {"action": action, "project": "La casa", **extra}, self.tmp / "places.json", destination
        )
        return reply

    def names(self, reply):
        return [b["name"] for b in reply["backups"]]

    def test_guardar_listar_leer_y_borrar(self):
        self.assertEqual(self.ask("backup-list")["backups"], [])
        reply = self.ask("backup-save", name="1.version.0.UEM.gscopia", data=b64("hola"))
        self.assertEqual(self.names(reply), ["1.version.0.UEM.gscopia"])
        self.assertEqual(reply["backups"][0]["size"], 4)
        self.assertGreater(reply["backups"][0]["mtime"], 0)
        self.assertEqual(self.ask("backup-read", name="1.version.0.UEM.gscopia")["data"], b64("hola"))
        self.assertEqual(self.names(self.ask("backup-delete", name="1.version.0.UEM.gscopia")), [])

    def test_no_crea_la_carpeta_madre(self):
        self.ask("backup-list")
        self.assertFalse(self.project.exists())
        self.ask("backup-save", name="a.gscopia", data=b64("x"))
        self.assertEqual([p.name for p in self.project.iterdir()], ["Copias de seguridad"])

    def test_nombres_no_validos(self):
        for name in ("../x.gscopia", "a/b.gscopia", "a\\b.gscopia", ".x.gscopia", "x.guion", "", "x.gscopia\n"):
            for action in ("backup-save", "backup-read", "backup-delete"):
                with self.subTest(name=name, action=action), self.assertRaisesRegex(ValueError, "Nombre de copia no válido"):
                    self.ask(action, name=name, data=b64("x"))

    def test_una_copia_que_no_existe(self):
        for action in ("backup-read", "backup-delete"):
            with self.assertRaisesRegex(ValueError, "ya no existe"):
                self.ask(action, name="a.gscopia")

    def test_la_sincronizacion_no_las_ve(self):
        root = Path(self.ask("list")["root"])
        self.ask("backup-save", name="a.gscopia", data=b64("x"))
        self.assertNotIn("gscopia", str(core._lan_manifest(root)))
        self.assertNotIn("gscopia", str(self.ask("list")["entries"]))

    def test_se_trasladan_con_la_carpeta_madre(self):
        self.ask("list")
        self.ask("backup-save", name="a.gscopia", data=b64("x"))
        self.ask("move", destination=str(self.tmp / "disco"))
        self.assertEqual(self.names(self.ask("backup-list")), ["a.gscopia"])
        self.assertTrue((self.tmp / "disco" / "La casa" / "Copias de seguridad" / "a.gscopia").is_file())

    def test_con_el_disco_desconectado_no_crea_carpetas(self):
        self.ask("move", destination=str(self.tmp / "disco"))
        (self.tmp / "disco").rename(self.tmp / "guardado")
        with self.assertRaisesRegex(ValueError, "No encuentro"):
            self.ask("backup-save", name="a.gscopia", data=b64("x"))
        self.assertFalse((self.tmp / "disco").exists())


if __name__ == "__main__":
    unittest.main()
