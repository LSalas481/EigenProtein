import os
import sys
import time
import unittest
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from src.web import server as server_mod
from src.web.server import app

client = TestClient(app)


def _post_upload(pdb=None, dcd=None, k="5", clustering_type="kmeans", random_state="42"):
    files = {}
    if pdb is not None:
        files["pdb_file"] = ("topology.pdb", pdb, "application/octet-stream")
    if dcd is not None:
        files["dcd_file"] = ("trajectory.dcd", dcd, "application/octet-stream")
    data = {
        "k_clusters": k,
        "clustering_type": clustering_type,
        "random_state": random_state,
    }
    return client.post("/api/upload", files=files if files else None, data=data)


def _post_db_scores(pdb=None, dcd=None, clustering_type="kmeans", random_state="42", standardize="false"):
    files = {}
    if pdb is not None:
        files["pdb_file"] = ("topology.pdb", pdb, "application/octet-stream")
    if dcd is not None:
        files["dcd_file"] = ("trajectory.dcd", dcd, "application/octet-stream")
    data = {
        "clustering_type": clustering_type,
        "random_state": random_state,
        "standardize": standardize,
    }
    return client.post("/api/db-scores", files=files if files else None, data=data)


class TestUploadValidation(unittest.TestCase):
    def setUp(self):
        with server_mod._cache_lock:
            server_mod._upload_cache["pdb"] = None
            server_mod._upload_cache["dcd"] = None

    def test_missing_both_files_no_cache_returns_400(self):
        res = _post_upload()
        self.assertEqual(res.status_code, 400)
        self.assertIn("cached", res.json()["error"].lower())

    def test_missing_dcd_returns_400(self):
        res = _post_upload(pdb=b"ATOM  ")
        self.assertEqual(res.status_code, 400)

    def test_missing_pdb_returns_400(self):
        res = _post_upload(dcd=b"DRMS")
        self.assertEqual(res.status_code, 400)

    def test_k_too_small_returns_400(self):
        res = _post_upload(pdb=b"ATOM  ", dcd=b"DRMS", k="1")
        self.assertEqual(res.status_code, 400)
        self.assertIn("k_clusters", res.json()["error"])

    def test_k_too_large_returns_400(self):
        res = _post_upload(pdb=b"ATOM  ", dcd=b"DRMS", k="11")
        self.assertEqual(res.status_code, 400)

    def test_k_not_integer_returns_400(self):
        res = _post_upload(pdb=b"ATOM  ", dcd=b"DRMS", k="abc")
        self.assertEqual(res.status_code, 400)

    @patch("src.web.server.PCAAnimationPipeline")
    def test_successful_upload_returns_job_id(self, MockPipeline):
        MockPipeline.return_value.execute.return_value = None
        res = _post_upload(pdb=b"ATOM  ", dcd=b"DRMS", k="5")
        self.assertEqual(res.status_code, 200)
        job_id = res.json().get("job_id")
        self.assertIsNotNone(job_id, "response should contain job_id")

    @patch("src.web.server.PCAAnimationPipeline")
    def test_reuse_without_files_after_success(self, MockPipeline):
        MockPipeline.return_value.execute.return_value = None
        res1 = _post_upload(pdb=b"PDB1", dcd=b"DCD1", k="3")
        self.assertEqual(res1.status_code, 200)
        job_id = res1.json()["job_id"]
        for _ in range(25):
            st = client.get(f"/api/status/{job_id}").json()
            if st["status"] in ("done", "error"):
                break
            time.sleep(0.2)
        self.assertEqual(st["status"], "done")

        res2 = _post_upload(k="4", clustering_type="kmeans", random_state="1")
        self.assertEqual(res2.status_code, 200)
        self.assertIn("job_id", res2.json())

    @patch("src.web.server.PCAAnimationPipeline")
    def test_status_reflects_pipeline_exception(self, MockPipeline):
        MockPipeline.return_value.execute.side_effect = RuntimeError("bad traj")
        res = _post_upload(pdb=b"ATOM  ", dcd=b"DRMS", k="5")
        self.assertEqual(res.status_code, 200)
        job_id = res.json()["job_id"]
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


@patch("src.web.server.MDTrajRepository")
class TestDbScores(unittest.TestCase):
    def setUp(self):
        with server_mod._cache_lock:
            server_mod._upload_cache["pdb"] = None
            server_mod._upload_cache["dcd"] = None

    def test_db_scores_job_returns_scores(self, MockRepo):
        MockRepo.return_value.load_trajectory.return_value = np.random.RandomState(0).randn(40, 6)
        res = _post_db_scores(pdb=b"ATOM", dcd=b"DRMS")
        self.assertEqual(res.status_code, 200)
        job_id = res.json()["job_id"]
        for _ in range(40):
            status = client.get(f"/api/status/{job_id}").json()
            if status["status"] in ("done", "error"):
                break
            time.sleep(0.15)
        self.assertEqual(status["status"], "done")
        scores = status.get("scores")
        self.assertIsInstance(scores, list)
        self.assertEqual(len(scores), 9)
        self.assertEqual(scores[0]["k"], 2)
        self.assertIn("davies_bouldin", scores[0])

    def test_db_scores_with_standardize_true(self, MockRepo):
        MockRepo.return_value.load_trajectory.return_value = np.random.RandomState(1).randn(40, 6)
        res = _post_db_scores(pdb=b"ATOM", dcd=b"DRMS", standardize="true")
        self.assertEqual(res.status_code, 200)
        job_id = res.json()["job_id"]
        for _ in range(40):
            status = client.get(f"/api/status/{job_id}").json()
            if status["status"] in ("done", "error"):
                break
            time.sleep(0.15)
        self.assertEqual(status["status"], "done")
        self.assertEqual(len(status["scores"]), 9)


if __name__ == "__main__":
    unittest.main()
