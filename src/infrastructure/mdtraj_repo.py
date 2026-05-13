import os
import tempfile
import mdtraj as md
import numpy as np
from src.domain.interfaces import ITrajectoryRepository

class MDTrajRepository(ITrajectoryRepository):
    def _load_aligned(self, dcd_path: str, pdb_path: str) -> md.Trajectory:
        traj = md.load(dcd_path, top=pdb_path)
        traj = traj.remove_solvent()
        backbone = traj.top.select('backbone')
        if len(backbone) == 0:
            raise ValueError("No backbone atoms found in the topology. Please provide a standard protein PDB.")
        traj.superpose(traj, 0, atom_indices=backbone)
        return traj

    def load_trajectory(self, dcd_path: str, pdb_path: str) -> np.ndarray:
        traj = self._load_aligned(dcd_path, pdb_path)
        backbone = traj.top.select('backbone')
        traj_backbone = traj.atom_slice(backbone)
        return traj_backbone.xyz.reshape(traj_backbone.n_frames, -1)

    def load_protein_frames(self, dcd_path: str, pdb_path: str) -> tuple:
        traj = self._load_aligned(dcd_path, pdb_path)
        coords = traj.xyz * 10.0  # nm → Å

        tmp_fd, tmp_path = tempfile.mkstemp(suffix='.pdb')
        os.close(tmp_fd)
        try:
            traj[0].save_pdb(tmp_path)
            with open(tmp_path) as f:
                pdb_string = f.read()
        finally:
            os.unlink(tmp_path)

        # DSSP per frame: shape (n_frames, n_residues), values like 'H','E','C',...
        dssp = md.compute_dssp(traj, simplified=True)

        return coords, pdb_string, dssp
