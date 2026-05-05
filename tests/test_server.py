import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient

from src.web.server import app

client = TestClient(app)

def _post(pdb=None, dcd=None, k="5"):
    files = {}
    if pdb is not None:
        files["pdb_file"] = ("topology.pdb", pdb, "application/octet-stream")
    if dcd is not None:
        files["dcd_file"] = ("trajectory.dcd", dcd, "application/octet-stream")
    data = {}
    if k is not None:
        data["k_clusters"] = k
    return client.post("/api/upload", files=files if files else None, data=data)

class TestUploadValidation(unittest.TestCase):
    def test_missing_both_files_returns_422(self):
        # FastAPI returns 422 for missing required File parameters
        res = _post()
        self.assertEqual(res.status_code, 422)

    def test_missing_dcd_returns_422(self):
        res = _post(pdb=b"ATOM  ")
        self.assertEqual(res.status_code, 422)

    def test_missing_pdb_returns_422(self):
        res = _post(dcd=b"DRMS")
        self.assertEqual(res.status_code, 422)

    def test_k_too_small_returns_400(self):
        res = _post(pdb=b"ATOM  ", dcd=b"DRMS", k="1")
        self.assertEqual(res.status_code, 400)
        self.assertIn("k_clusters", res.json()["error"])

    def test_k_too_large_returns_400(self):
        res = _post(pdb=b"ATOM  ", dcd=b"DRMS", k="11")
        self.assertEqual(res.status_code, 400)

    def test_k_not_integer_returns_400(self):
        res = _post(pdb=b"ATOM  ", dcd=b"DRMS", k="abc")
        self.assertEqual(res.status_code, 400)

    @patch("src.web.server.PCAAnimationPipeline")
    def test_successful_upload_returns_200(self, MockPipeline):
        MockPipeline.return_value.execute.return_value = None
        res = _post(pdb=b"ATOM  ", dcd=b"DRMS", k="5")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "ok")
        MockPipeline.return_value.execute.assert_called_once()

    @patch("src.web.server.PCAAnimationPipeline")
    def test_pipeline_exception_returns_500(self, MockPipeline):
        MockPipeline.return_value.execute.side_effect = RuntimeError("bad traj")
        res = _post(pdb=b"ATOM  ", dcd=b"DRMS", k="5")
        self.assertEqual(res.status_code, 500)
        self.assertIn("bad traj", res.json()["error"])

if __name__ == "__main__":
    unittest.main()
