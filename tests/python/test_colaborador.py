"""Colaborador por wifi: una puerta aparte que solo intercambia paquetes cerrados."""
import json
import sys
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "gnome"))
import guionstudio as core  # noqa: E402

ANA, LUIS = "a" * 43, "b" * 43


class Colaborador(unittest.TestCase):
    def setUp(self):
        patcher = mock.patch.object(core, "COLLAB_PORT", 0)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.host = core.LanCollab()
        doors = [{"token": ANA, "hello": "soy-el-pc"}, {"token": LUIS, "hello": "soy-el-pc-2"}]
        self.ask("colab-start", doors=json.dumps(doors), id="pc1")
        self.addCleanup(self.host.stop)
        core.COLLAB_PORT = self.host.httpd.server_address[1]
        self.guest = core.LanCollab()

    def ask(self, action, **extra):
        return core.collab_request(self.host, action, extra)

    def call(self, token=ANA, **body):
        r = core.collab_request(self.guest, "colab-call", {"ip": "127.0.0.1", "token": token, "body": json.dumps(body)})
        return r["status"], json.loads(r["body"])

    def raw(self, method, path, headers=None, data=None):
        url = f"http://127.0.0.1:{core.COLLAB_PORT}{path}"
        try:
            with urllib.request.urlopen(urllib.request.Request(url, method=method, headers=headers or {}, data=data), timeout=5) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as error:
            return error.code, error.read()

    def test_lo_que_se_envia_llega_solo_a_esa_persona_y_se_sabe_que_lo_abrio(self):
        self.ask("colab-send", token=ANA, id="p1", data="CERRADO")
        self.assertEqual(self.call(LUIS)[1]["items"], [])
        code, reply = self.call(hello="soy-ana")
        self.assertEqual((code, reply["hello"], reply["items"]), (200, "soy-el-pc", [{"id": "p1", "data": "CERRADO"}]))
        self.assertEqual(self.call(have=["p1"])[1]["items"], [])
        self.assertEqual(self.ask("colab-status")["answers"], {})
        self.call(answers={"p1": "yes"})
        status = self.ask("colab-status")
        self.assertEqual(status["answers"], {"p1": "yes"})
        self.assertEqual({d["token"]: d["hello"] for d in status["doors"]}, {ANA: "soy-ana", LUIS: ""})

    def test_lo_que_devuelve_espera_a_que_lo_acepte_quien_recibe(self):
        self.call(send=[{"id": "v1", "data": "VUELTA"}])
        self.call(send=[{"id": "v1", "data": "VUELTA"}])
        self.assertEqual(self.ask("colab-status")["items"], [{"token": ANA, "id": "v1"}])
        self.assertEqual(self.ask("colab-read", id="v1")["data"], "VUELTA")
        self.assertEqual(self.call()[1]["answers"], {})
        self.assertEqual(self.call()[1]["have"], ["v1"])
        self.ask("colab-answer", id="v1", answer="no")
        self.assertEqual(self.call()[1]["answers"], {"v1": "no"})
        self.assertEqual(self.call(LUIS)[1]["answers"], {})
        self.assertEqual(self.ask("colab-status")["items"], [])

    def test_sin_su_llave_no_entra_y_no_hay_nada_mas_que_pedir(self):
        self.ask("colab-send", token=ANA, id="p1", data="CERRADO")
        self.assertEqual(self.call("c" * 43)[0], 401)
        for method, path in [("GET", "/gs-sync/proyectos"), ("GET", "/gs-sync/manifiesto?proyecto=La%20casa"), ("GET", "/gs-sync/base"),
                             ("POST", "/gs-sync/emparejar"), ("PUT", "/gs-sync/archivo?proyecto=La%20casa&ruta=a.txt"), ("GET", "/gs-colab/cambio"), ("GET", "/")]:
            code, body = self.raw(method, path, {"X-GS-Token": ANA}, b"{}" if method != "GET" else None)
            self.assertIn(code, (404, 501), path)
            self.assertNotIn(b"CERRADO", body)
        code, body = self.raw("GET", "/gs-sync/hola")
        self.assertEqual((code, set(json.loads(body))), (200, {"app", "id", "name"}))

    def test_solo_atiende_a_la_red_local(self):
        self.assertTrue(all(core._is_local(ip) for ip in ("192.168.1.9", "10.0.0.2", "172.16.4.4", "127.0.0.1")))
        self.assertFalse(any(core._is_local(ip) for ip in ("8.8.8.8", "172.32.0.1", "93.184.216.34")))

    def test_no_acepta_mas_de_lo_razonable(self):
        self.assertEqual(self.raw("POST", "/gs-colab/cambio", {"X-GS-Token": ANA, "Content-Length": str(10**9)}, b"{}")[0], 413)
        for bad in [b"[]", b"no", b'{"send":[{"id":1}]}', b'{"send":5}']:
            self.assertEqual(self.raw("POST", "/gs-colab/cambio", {"X-GS-Token": ANA}, bad)[0], 400, bad)
        codes = [self.call(send=[{"id": f"n{i}", "data": "x"}])[0] for i in range(12)]
        self.assertEqual(codes.count(200), 10)

    def test_solo_llama_a_equipos_de_la_red_local(self):
        for ip in ["8.8.8.8", "ejemplo.com", "127.0.0.1:80", "192.168.1.2/x", "", "0.0.0.0", "::1"]:
            with self.assertRaises(ValueError, msg=ip):
                core.collab_request(self.guest, "colab-call", {"ip": ip, "token": ANA, "body": "{}"})

    def test_al_quitar_a_alguien_deja_de_entrar_y_al_cerrar_no_queda_nada(self):
        self.ask("colab-doors", doors=json.dumps([{"token": LUIS, "hello": "h"}]))
        self.assertEqual(self.call(ANA)[0], 401)
        self.assertEqual(self.call(LUIS)[0], 200)
        self.assertFalse(self.ask("colab-stop")["running"])
        with self.assertRaises(ValueError):
            self.call(LUIS)

    def test_busca_en_la_red(self):
        with mock.patch.object(core, "_collab_candidates", lambda: ["127.0.0.1", "127.0.0.2"]):
            hosts = self.guest_scan()
        self.assertIn("pc1", [h["id"] for h in hosts])

    def guest_scan(self):
        return core.collab_request(self.guest, "colab-scan", {})["hosts"]


if __name__ == "__main__":
    unittest.main()
