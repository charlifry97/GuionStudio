"""Guiones recibidos: se guardan donde la persona elija y el programa lo recuerda."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "gnome"))
import guionstudio as core  # noqa: E402


class Received(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        self.base = self.tmp / "GuionStudio"
        self.store = self.tmp / "datos" / "carpetas.json"
        self.other = self.tmp / "Disco"
        self.other.mkdir()
        old = core.LocalBridgeState.places
        core.LocalBridgeState.places = self.store
        self.addCleanup(setattr, core.LocalBridgeState, "places", old)
        self.bridge = core.LocalBridgeState()
        self.bridge.docs_roots = self.bridge.legacy_roots = []

    def ask(self, action, destination=None, **extra):
        return core.folders_request(self.base, {"action": action, "project": "", **extra}, self.store, destination)[0]

    def test_sin_elegir_va_a_colaboraciones_y_mirar_no_crea_nada(self):
        self.assertEqual(self.ask("received-place")["root"], str(self.base / "Colaboraciones"))
        self.assertFalse(self.base.exists())
        saved = Path(self.ask("received-save", name="La casa (Ana)", text="{}")["saved"])
        self.assertEqual(saved, self.base / "Colaboraciones" / "La casa (Ana).guion")
        self.assertEqual(saved.read_text(), "{}")

    def test_recuerda_la_elegida(self):
        self.assertEqual(self.ask("received-choose", str(self.other))["root"], str(self.other))
        self.assertEqual(self.ask("received-place")["root"], str(self.other))
        self.assertEqual(Path(self.ask("received-save", name="a", text="x")["saved"]).parent, self.other)
        # Cancelar el diálogo no la cambia
        self.assertEqual(self.ask("received-choose")["root"], str(self.other))

    def test_no_pisa_otro_y_el_nombre_no_se_sale(self):
        self.ask("received-choose", str(self.other))
        one = self.ask("received-save", name="a", text="uno")["saved"]
        two = self.ask("received-save", name="a", text="dos")["saved"]
        self.assertEqual([Path(one).read_text(), Path(two).read_text()], ["uno", "dos"])
        self.assertEqual(Path(two).name, "a (2).guion")
        self.assertEqual(Path(self.ask("received-save", name="../../b", text="x")["saved"]).parent, self.other)

    def test_despues_se_puede_seguir_guardando_solo_ese_archivo(self):
        self.ask("received-choose", str(self.other))
        saved = Path(self.ask("received-save", name="a", text="uno")["saved"])
        self.assertTrue(self.bridge.can_write(saved) and self.bridge.can_read(saved))
        self.assertFalse(self.bridge.can_write(self.other / "ajeno.guion"))
        # Al abrir otro día el programa
        self.assertTrue(core.LocalBridgeState().can_write(saved))

    def test_disco_quitado(self):
        self.ask("received-choose", str(self.other))
        saved = Path(self.ask("received-save", name="a", text="uno")["saved"])
        saved.unlink()
        self.other.rmdir()
        self.assertTrue(self.ask("received-place")["notice"])
        with self.assertRaises(ValueError):
            self.ask("received-save", name="b", text="x")
        self.assertFalse(self.other.exists())
        self.assertFalse(self.bridge.can_write(saved))

    def test_archivo_de_datos_roto(self):
        self.store.parent.mkdir()
        (self.store.parent / "recibidos.json").write_text(json.dumps([1]))
        self.assertEqual(self.ask("received-place")["root"], str(self.base / "Colaboraciones"))


if __name__ == "__main__":
    unittest.main()
