import os
import sys

# Add root to sys.path
sys.path.append(os.path.dirname(os.path.abspath(__file__)))

from dotenv import load_dotenv
from src.infrastructure.mdtraj_repo import MDTrajRepository
from src.infrastructure.sklearn_strategies import PCAStrategy, KMeansStrategy
from src.application.pca_workflow import PCAAnimationPipeline

# Load environment variables from .env file
load_dotenv()

if __name__ == "__main__":
    # Read paths from environment variables
    dcd_path = os.getenv("DCD_PATH")
    pdb_path = os.getenv("PDB_PATH")
    output_path = os.getenv("OUTPUT_PATH")

    if not all([dcd_path, pdb_path, output_path]):
        print("Error: DCD_PATH, PDB_PATH, or OUTPUT_PATH not found in .env file.")
        sys.exit(1)
    
    # We will use the optimal number of clusters from the notebook (5)
    pipeline = PCAAnimationPipeline(
        repo=MDTrajRepository(),
        dim_red=PCAStrategy(n_components=2),
        clusterer=KMeansStrategy(n_clusters=5)
    )
    
    # Get the absolute path of the project root directory
    base_dir = os.path.dirname(os.path.abspath(__file__))
    
    # Construct absolute paths for the files
    dcd_full = os.path.abspath(os.path.join(base_dir, dcd_path))
    pdb_full = os.path.abspath(os.path.join(base_dir, pdb_path))
    out_full = os.path.abspath(os.path.join(base_dir, output_path))

    # Verify that input files exist
    if not os.path.exists(dcd_full):
        print(f"Error: DCD file not found at {dcd_full}")
        sys.exit(1)
    if not os.path.exists(pdb_full):
        print(f"Error: PDB file not found at {pdb_full}")
        sys.exit(1)
    
    pipeline.execute(dcd_full, pdb_full, out_full)
