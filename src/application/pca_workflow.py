import json
import numpy as np
import os
from src.domain.interfaces import ITrajectoryRepository, IDimensionalityReduction, IClustering

class PCAAnimationPipeline:
    def __init__(self, repo: ITrajectoryRepository, dim_red: IDimensionalityReduction, clusterer: IClustering):
        self.repo = repo
        self.dim_red = dim_red
        self.clusterer = clusterer

    def execute(self, dcd_path: str, pdb_path: str, output_path: str):
        print("Loading trajectory...")
        positions = self.repo.load_trajectory(dcd_path, pdb_path)
        print("Loading full-atom protein frames...")
        protein_coords, pdb_string, dssp_data = self.repo.load_protein_frames(dcd_path, pdb_path)
        
        print("Running Clustering on 3D coordinates...")
        labels = self.clusterer.cluster(positions)
        
        print("Running PCA for visualization...")
        pca_data = self.dim_red.reduce(positions)
        
        print("Formatting output...")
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
        helix_chars = {'H'}   # simplified=True collapses G/I → H, B → E
        sheet_chars = {'E'}
        for idx in range(0, len(pca_data), downsample_factor):
            residue_ss = dssp_data[idx]
            n_res = len(residue_ss)
            helix = sum(1 for s in residue_ss if s in helix_chars) / n_res
            sheet = sum(1 for s in residue_ss if s in sheet_chars) / n_res
            frames.append({
                "idx": int(idx),
                "pc1": round(float(pca_data[idx][0]), 3),
                "pc2": round(float(pca_data[idx][1]), 3),
                "cluster": int(labels[idx]),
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
                "downsample_factor": downsample_factor
            },
            "clusters": clusters,
            "frames": frames
        }
        
        data_dir = os.path.dirname(output_path)
        os.makedirs(data_dir, exist_ok=True)

        with open(output_path, 'w') as f:
            json.dump(payload, f)
        print(f"PCA data saved to {output_path}")

        topo_path = os.path.join(data_dir, 'protein_topology.pdb')
        with open(topo_path, 'w') as f:
            f.write(pdb_string)
        print(f"Protein topology saved to {topo_path}")

        n_frames_total = protein_coords.shape[0]
        if n_frames_total != len(pca_data):
            raise ValueError(
                f"Frame count mismatch: protein_coords has {n_frames_total} frames "
                f"but pca_data has {len(pca_data)} frames"
            )
        n_atoms = protein_coords.shape[1]
        protein_frames = []
        for idx in range(0, n_frames_total, downsample_factor):
            protein_frames.append(protein_coords[idx].flatten().tolist())

        protein_payload = {
            "metadata": {
                "n_atoms": n_atoms,
                "n_frames": n_frames_total,
                "downsampled_frames": len(protein_frames),
                "downsample_factor": downsample_factor,
                "unit": "angstrom"
            },
            "frames": protein_frames
        }
        frames_path = os.path.join(data_dir, 'protein_frames.json')
        with open(frames_path, 'w') as f:
            json.dump(protein_payload, f)
        print(f"Protein frames saved to {frames_path}")
