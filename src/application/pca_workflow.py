import json
import numpy as np
import os

from sklearn.preprocessing import MinMaxScaler

from src.domain.interfaces import ITrajectoryRepository, IDimensionalityReduction, IClustering

class PCAAnimationPipeline:
    def __init__(self, repo: ITrajectoryRepository, dim_red: IDimensionalityReduction, clusterer: IClustering):
        self.repo = repo
        self.dim_red = dim_red
        self.clusterer = clusterer

    def execute(
        self,
        dcd_path: str,
        pdb_path: str,
        output_path: str,
        progress_cb=None,
        *,
        feature_scaling: str = "none",
    ):
        def progress(msg: str):
            print(msg)
            if progress_cb:
                progress_cb(msg)

        progress("Loading trajectory…")
        positions_raw = self.repo.load_trajectory(dcd_path, pdb_path)
        progress("Loading full-atom protein frames…")
        protein_coords, pdb_string, dssp_data = self.repo.load_protein_frames(dcd_path, pdb_path)

        if feature_scaling not in ("none", "min_max"):
            raise ValueError(f"feature_scaling must be 'none' or 'min_max', got {feature_scaling!r}")

        x = np.asarray(positions_raw, dtype=np.float64)
        if feature_scaling == "min_max":
            progress("Min–max scaling backbone features per dimension ([0, 1]) for clustering & PCA…")
            x = MinMaxScaler().fit_transform(x)

        progress("Running clustering on 3D coordinates…")
        labels = self.clusterer.cluster(x)

        progress("Running PCA for visualization…")
        pca_data = self.dim_red.reduce(x)

        # RMSD from raw aligned backbone (nm → Å); independent of optional standardization for clustering.
        ref = positions_raw[0]
        rmsd_nm = np.sqrt(np.mean((positions_raw - ref) ** 2, axis=1))
        rmsd_all = rmsd_nm * 10.0

        progress("Formatting output…")
        # Calculate centroids of the 2D PCA data for visualization purposes
        centroids = []
        for i in range(np.max(labels) + 1):
            # Find all the 2D points that belong to this cluster
            cluster_points_2d = pca_data[labels == i]
            if len(cluster_points_2d) > 0:
                centroids.append(np.mean(cluster_points_2d, axis=0))
            else:
                # Handle case where a cluster might be empty (unlikely with KMeans)
                centroids.append([0.0, 0.0])
                    
        clusters = []
        for i, c in enumerate(centroids):
            clusters.append({
                "id": int(i),
                "centroid": [float(c[0]), float(c[1])]
            })
            
        frames = []
        # Downsample factor for performance on frontend (every 2nd frame)
        downsample_factor = 2
        sampled_indices = np.arange(0, len(pca_data), downsample_factor)
        # Vectorize DSSP fraction calculation over all sampled frames at once.
        # md.compute_dssp(simplified=True) returns a numpy array of dtype |U1
        # with exactly 'H' (helix), 'E' (sheet), or 'C' (coil) per residue.
        sampled_dssp  = dssp_data[sampled_indices]               # (N, n_residues)
        helix_fracs   = (sampled_dssp == 'H').mean(axis=1)       # (N,)
        sheet_fracs   = (sampled_dssp == 'E').mean(axis=1)       # (N,)
        for i, idx in enumerate(sampled_indices):
            helix = float(helix_fracs[i])
            sheet = float(sheet_fracs[i])
            frames.append({
                "idx": int(idx),
                "pc1": round(float(pca_data[idx][0]), 3),
                "pc2": round(float(pca_data[idx][1]), 3),
                "cluster": int(labels[idx]),
                "rmsd": round(float(rmsd_all[idx]), 6),
                "dssp": {
                    "helix": round(helix, 3),
                    "sheet": round(sheet, 3),
                    "coil": round(1.0 - helix - sheet, 3)
                }
            })
            
        payload = {
            "metadata": {
                "total_frames": len(pca_data),
                "downsampled_frames": len(frames),
                "components": ["PC1", "PC2"],
                "k_clusters": len(clusters),
                "downsample_factor": downsample_factor,
                "rmsd_unit": "angstrom",
                "feature_scaling": feature_scaling,
            },
            "clusters": clusters,
            "frames": frames
        }
        
        data_dir = os.path.dirname(output_path)
        os.makedirs(data_dir, exist_ok=True)

        with open(output_path, 'w') as f:
            json.dump(payload, f)
        progress(f"PCA data saved to {output_path}")

        topo_path = os.path.join(data_dir, 'protein_topology.pdb')
        with open(topo_path, 'w') as f:
            f.write(pdb_string)
        progress(f"Protein topology saved to {topo_path}")

        n_frames_total = protein_coords.shape[0]
        if n_frames_total != len(pca_data):
            raise ValueError(
                f"Frame count mismatch: protein_coords has {n_frames_total} frames "
                f"but pca_data has {len(pca_data)} frames"
            )
        n_atoms = protein_coords.shape[1]

        # Downsample with a numpy slice (no Python loop) and write as raw float32 binary.
        # 86 MB JSON → 18.6 MB binary; frontend parse time ~450 ms → <1 ms (zero-copy ArrayBuffer view).
        sampled_coords = protein_coords[::downsample_factor]  # (downsampled_frames, n_atoms, 3)
        downsampled_frames = sampled_coords.shape[0]

        meta = {
            "n_atoms": n_atoms,
            "n_frames": n_frames_total,
            "downsampled_frames": downsampled_frames,
            "downsample_factor": downsample_factor,
            "unit": "angstrom"
        }
        meta_path = os.path.join(data_dir, 'protein_frames_meta.json')
        with open(meta_path, 'w') as f:
            json.dump(meta, f)
        progress(f"Protein frames metadata saved to {meta_path}")

        bin_path = os.path.join(data_dir, 'protein_frames.bin')
        with open(bin_path, 'wb') as f:
            f.write(sampled_coords.reshape(downsampled_frames, -1).astype(np.float32).tobytes())
        progress(f"Protein frames binary saved to {bin_path} ({os.path.getsize(bin_path) // 1024 // 1024} MB)")
