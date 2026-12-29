"""El servidor interno solo atiende a la ventana del programa, no a otras webs."""
import http.client
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "gnome"))
import guionstudio as core  # noqa: E402


class Local(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.tmp = Path(tmp.name).resolve()
        (self.tmp / "index.html").write_text("<html></html>")
        self.file = self.tmp / "a.guion"
        self.file.write_text("original")
        port, core.DEFAULT_PORT = core.DEFAULT_PORT, 0
        self.server = core.LocalServer(self.tmp)
        core.DEFAULT_PORT = port
        self.server.bridge.docs_roots = [self.tmp]
        self.server.start()
        self.addCleanup(self.server.stop)
        self.own = f"127.0.0.1:{self.server.port}"

    def ask(self, method, path, body=None, **headers):
        link = http.client.HTTPConnection("127.0.0.1", self.server.port, timeout=5)
        link.putrequest(method, path, skip_host=True)
        for name, value in headers.items():
            link.putheader(name.replace("_", "-"), value)
        if body is not None:
            link.putheader("Content-Length", str(len(body)))
        link.endheaders(body)
        reply = link.getresponse()
        code = reply.status
        link.close()
        return code

    def save(self, **headers):
        return self.ask("POST", "/api/local/save", json.dumps({"path": str(self.file), "content": "nuevo"}).encode(), **headers)

    def test_la_ventana_del_programa_lee_y_guarda(self):
        self.assertEqual(self.ask("GET", f"/api/local/file?path={self.file}", Host=self.own), 200)
        self.assertEqual(self.save(Host=self.own, Origin=f"http://{self.own}", Content_Type="application/json"), 200)
        self.assertEqual(self.file.read_text(), "nuevo")

    def test_otra_web_no_guarda(self):
        for extra in ({"Origin": "https://malo.example"}, {"Origin": "null"}, {"Sec_Fetch_Site": "cross-site"}, {"Origin": "http://127.0.0.1:3000"}):
            self.assertEqual(self.save(Host=self.own, Content_Type="application/json", **extra), 403, extra)
        self.assertEqual(self.save(Host=self.own, Content_Type="text/plain"), 403)
        self.assertEqual(self.file.read_text(), "original")

    def test_un_nombre_que_apunta_a_este_equipo_no_lee(self):
        for host in ("malo.example", f"malo.example:{self.server.port}", ""):
            for path in ("/api/local/scan", "/api/local/status", f"/api/local/file?path={self.file}", f"/gs-media/{core.MEDIA_TOKEN}?p=x"):
                self.assertEqual(self.ask("GET", path, Host=host), 403, (host, path))


if __name__ == "__main__":
    unittest.main()
