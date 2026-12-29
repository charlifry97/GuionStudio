"""El perfil del escritor: un archivo que solo puede leer su usuario."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "gnome"))
import guionstudio as core  # noqa: E402


class Profile(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.store = Path(tmp.name) / "datos" / "carpetas.json"

    def ask(self, action, **extra):
        return core.folders_request(Path("/nada"), {"action": action, "project": "", **extra}, self.store, None)[0]

    def test_guarda_y_lee_solo_para_su_usuario(self):
        self.assertEqual(self.ask("profile-read")["text"], "")
        self.ask("profile-write", text='{"v": 1}')
        self.assertEqual(self.ask("profile-read")["text"], '{"v": 1}')
        file = self.store.parent / "perfil.json"
        if not core.IS_WINDOWS:
            self.assertEqual(file.stat().st_mode & 0o777, 0o600)
        self.assertEqual([p.name for p in self.store.parent.iterdir()], ["perfil.json"])

    def test_al_cambiarlo_el_anterior_no_se_pierde_si_lo_nuevo_no_vale(self):
        self.ask("profile-write", text='{"v": 1}')
        for bad in ("", "no es json", "x" * 200_000):
            with self.assertRaises(ValueError):
                self.ask("profile-write", text=bad)
        self.assertEqual(self.ask("profile-read")["text"], '{"v": 1}')


if __name__ == "__main__":
    unittest.main()
