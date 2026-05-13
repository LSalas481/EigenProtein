"""Clustering quality metrics on the same feature space used for clustering."""

from __future__ import annotations

import numpy as np
from sklearn.metrics import davies_bouldin_score
from sklearn.preprocessing import MinMaxScaler

from src.infrastructure.sklearn_strategies import BisectingKMeansStrategy, KMeansStrategy


def davies_bouldin_sweep(
    positions: np.ndarray,
    clustering_type: str,
    random_state: int,
    k_min: int = 2,
    k_max: int = 10,
    *,
    feature_scaling: str = "none",
) -> list[dict]:
    """
    Compute Davies–Bouldin index for k in [k_min, k_max] on `positions`
    (same ndarray as passed to clustering in the pipeline).

    ``feature_scaling``:
    - ``none``: raw backbone feature coordinates
    - ``min_max``: per-dimension min–max to [0, 1] before each k-means fit (not z-score)
    """
    if feature_scaling not in ("none", "min_max"):
        raise ValueError(f"feature_scaling must be 'none' or 'min_max', got {feature_scaling!r}")

    x = np.asarray(positions, dtype=np.float64)
    if feature_scaling == "min_max":
        x = MinMaxScaler().fit_transform(x)

    out: list[dict] = []
    for k in range(k_min, k_max + 1):
        if clustering_type == "kmeans":
            clusterer = KMeansStrategy(n_clusters=k, random_state=random_state)
        elif clustering_type == "bisecting":
            clusterer = BisectingKMeansStrategy(n_clusters=k, random_state=random_state)
        else:
            raise ValueError(f"unknown clustering_type: {clustering_type}")
        labels = clusterer.cluster(x)
        db = float(davies_bouldin_score(x, labels))
        out.append({"k": k, "davies_bouldin": db})
    return out
