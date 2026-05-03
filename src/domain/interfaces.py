from abc import ABC, abstractmethod

class IDimensionalityReduction(ABC):
    @abstractmethod
    def reduce(self, data) -> "np.ndarray":
        pass

class IClustering(ABC):
    @abstractmethod
    def cluster(self, data) -> "np.ndarray":
        pass

class ITrajectoryRepository(ABC):
    @abstractmethod
    def load_trajectory(self, dcd_path: str, pdb_path: str) -> "np.ndarray":
        pass

    @abstractmethod
    def load_protein_frames(self, dcd_path: str, pdb_path: str) -> tuple:
        """
        Returns (coords, pdb_string) where coords has shape (n_frames, n_atoms, 3)
        in Angstroms and pdb_string is the first-frame topology as PDB text.
        """
        pass
