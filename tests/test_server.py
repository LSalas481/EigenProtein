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
    def test_successful_upload_returns_job_id(self, MockPipeline):
        # Upload now returns immediately with a job_id; pipeline runs in a background thread.
        MockPipeline.return_value.execute.return_value = None
        res = _post(pdb=b"ATOM  ", dcd=b"DRMS", k="5")
        self.assertEqual(res.status_code, 200)
        job_id = res.json().get("job_id")
        self.assertIsNotNone(job_id, "response should contain job_id")

    @patch("src.web.server.PCAAnimationPipeline")
    def test_status_reflects_pipeline_exception(self, MockPipeline):
        # Pipeline errors are reported via GET /api/status/{job_id}, not the upload response.
        import time
        MockPipeline.return_value.execute.side_effect = RuntimeError("bad traj")
        res = _post(pdb=b"ATOM  ", dcd=b"DRMS", k="5")
        self.assertEqual(res.status_code, 200)
        job_id = res.json()["job_id"]
        # Poll until the background thread finishes (bounded by 5 s in tests).
        for _ in range(25):
            status = client.get(f"/api/status/{job_id}").json()
            if status["status"] in ("done", "error"):
                break
            time.sleep(0.2)
        self.assertEqual(status["status"], "error")
        self.assertIn("bad traj", status["error"])

    def test_status_unknown_job_returns_404(self):
        res = client.get("/api/status/nonexistent-id")
        self.assertEqual(res.status_code, 404)

if __name__ == "__main__":
    unittest.main()
