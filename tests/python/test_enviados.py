"""Paquetes para revisar: se guardan junto a la Carpeta madre y se abre su carpeta."""
import base64
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "gnome"))
import guionstudio as core  # noqa: E402

b64 = lambda text: base64.b64encode(text.encode()).decode()  # noqa: E731


class Sent(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name)
        self.project = self.tmp / "GuionStudio" / "La casa"

    def send(self, name, text="x"):
        return core.folders_request(
            self.tmp / "GuionStudio", {"action": "send-file", "project": "La casa", "name": name, "data": b64(text)}, self.tmp / "places.json", None
        )

    def test_guarda_y_abre_la_carpeta(self):
        reply, to_open = self.send("La casa.guionpack", "hola")
        self.assertEqual(to_open, self.project / "Enviados")
        self.assertEqual((to_open / "La casa.guionpack").read_text(), "hola")
        self.assertEqual(reply["saved"], "La casa.guionpack")
        self.assertEqual([p.name for p in self.project.iterdir()], ["Enviados"])

    def test_no_pisa_el_anterior(self):
        self.send("a.guionpack", "uno")
        reply, folder = self.send("a.guionpack", "dos")
        self.assertEqual(sorted(p.read_text() for p in folder.iterdir()), ["dos", "uno"])
        self.assertEqual((folder / reply["saved"]).read_text(), "dos")

    def test_nombres_que_se_salen(self):
        for name in ("../a.guionpack", "a/b.guionpack", ".a.guionpack", "a.desktop", "a.sh", ""):
            with self.assertRaises(ValueError):
                self.send(name)
        self.assertFalse(self.project.exists())


if __name__ == "__main__":
    unittest.main()
