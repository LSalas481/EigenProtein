import json
import os
import shutil
import tempfile
import unittest

import numpy as np

from src.application.pca_workflow import PCAAnimationPipeline


class _MockCluster:
    def cluster(self, data: np.ndarray) -> np.ndarray:
        n = data.shape[0]
        return np.array([0 if i < n // 2 else 1 for i in range(n)], dtype=int)


class _MockPCA:
    def reduce(self, data: np.ndarray) -> np.ndarray:
        n = data.shape[0]
        return np.stack([np.linspace(0, 1, n), np.linspace(1, 0, n)], axis=1).astype(float)


class _MockRepo:
    def load_trajectory(self, dcd_path: str, pdb_path: str) -> np.ndarray:
        return np.arange(24, dtype=float).reshape(6, 4)

    def load_protein_frames(self, dcd_path: str, pdb_path: str):
        coords = np.zeros((6, 3, 3), dtype=float)
        dssp = np.full((6, 4), "C", dtype="U1")
        return coords, "HEADER\nEND\n", dssp


class TestPCAAnimationPipeline(unittest.TestCase):
    def test_frames_include_rmsd_angstrom(self):
        tmp = tempfile.mkdtemp()
        try:
            out_path = os.path.join(tmp, "pca_data.json")
            pl = PCAAnimationPipeline(_MockRepo(), _MockPCA(), _MockCluster())
            pl.execute("dummy.dcd", "dummy.pdb", out_path)

            with open(out_path) as f:
                payload = json.load(f)

            self.assertIn("rmsd_unit", payload["metadata"])
            self.assertEqual(payload["metadata"]["rmsd_unit"], "angstrom")
            self.assertEqual(payload["metadata"].get("feature_scaling"), "none")

            frames = payload["frames"]
            self.assertGreater(len(frames), 0)
            for fr in frames:
                self.assertIn("rmsd", fr)
                self.assertIsInstance(fr["rmsd"], (int, float))

            # First original frame index 0 → RMSD vs self is 0
            first = next(f for f in frames if f["idx"] == 0)
            self.assertAlmostEqual(first["rmsd"], 0.0, places=3)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def test_min_max_scaling_sets_metadata(self):
        tmp = tempfile.mkdtemp()
        try:
            out_path = os.path.join(tmp, "pca_data.json")
            pl = PCAAnimationPipeline(_MockRepo(), _MockPCA(), _MockCluster())
            pl.execute("dummy.dcd", "dummy.pdb", out_path, feature_scaling="min_max")
            with open(out_path) as f:
                payload = json.load(f)
            self.assertEqual(payload["metadata"]["feature_scaling"], "min_max")
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
