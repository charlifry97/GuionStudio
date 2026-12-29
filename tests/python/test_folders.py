"""Carpeta madre del escritorio: guardar sin pisar y actualizar sin perder cambios."""
import base64
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "gnome"))
import guionstudio as core  # noqa: E402

b64 = lambda text: base64.b64encode(text.encode()).decode()  # noqa: E731


class Folders(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name) / "GuionStudio"
        self.store = Path(tmp.name) / "places.json"

    def ask(self, action, **extra):
        reply, _ = core.folders_request(self.base, {"action": action, "project": "La casa", **extra}, self.store)
        return reply

    def test_guardar_dos_veces_numera_las_versiones(self):
        self.ask("save", folder="Guion", name="a.fdx", data=b64("uno"))
        self.ask("save", folder="Guion", name="a.fdx", data=b64("dos"))
        folder = self.base / "La casa" / "Carpeta madre" / "Guion"
        self.assertEqual({p.name: p.read_text() for p in folder.iterdir()}, {"a_v1.fdx": "uno", "a_v2.fdx": "dos"})

    def test_mirar_si_esta_no_crea_carpetas(self):
        with self.assertRaisesRegex(ValueError, "ya no existe"):
            self.ask("read", path="La casa.guion", peek="1")
        self.assertFalse((self.base / "La casa").exists())

    def test_no_pisa_un_archivo_que_cambio_fuera(self):
        saved = self.ask("save", folder="Guion", name="a.fdx", data=b64("uno"))
        with self.assertRaisesRegex(ValueError, "^changed:"):
            self.ask("overwrite", path=saved["saved"], data=b64("dos"), mtime=str(saved["mtime"] - 60000))


    def test_crear_con_nombre_exacto(self):
        root = self.base / "La casa" / "Carpeta madre"
        root.mkdir(parents=True)
        # La 3.3 dejaba versiones numeradas: no deben cambiar el nombre del proyecto
        (root / "La casa_v2.guion").write_text("viejo")
        reply = self.ask("overwrite", path="La casa.guion", data=b64("uno"), create="1")
        self.assertEqual(reply["saved"], "La casa.guion")
        self.assertEqual((root / "La casa.guion").read_text(), "uno")
        with self.assertRaisesRegex(ValueError, "^changed:"):
            self.ask("overwrite", path="La casa.guion", data=b64("dos"), create="1")
        self.assertEqual((root / "La casa.guion").read_text(), "uno")

    def test_sin_create_no_crea(self):
        with self.assertRaisesRegex(ValueError, "ya no existe"):
            self.ask("overwrite", path="La casa.guion", data=b64("uno"))


if __name__ == "__main__":
    unittest.main()
