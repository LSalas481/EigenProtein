# HA-Pep-1 PCA Animation & Clustering Analysis - Detailed Architecture Plan

## 1. Architectural Philosophy: Onion Architecture
The system is built on the principles of Onion Architecture (Clean Architecture), enforcing a strict dependency rule: outer layers depend on inner layers, never the reverse. This ensures that our core analytical logic is decoupled from specific libraries (like `mdtraj` or `sklearn`), making the codebase highly testable and adaptable.

### 1.1 Layer Definitions
*   **Domain Layer (Core):** Contains enterprise business rules and entities. Completely framework-agnostic. No external imports are allowed here.
*   **Application Layer (Use Cases):** Application-specific business rules. Orchestrates the flow of data to and from the domain entities.
*   **Infrastructure Layer:** Adapters and implementations for external tools (MDTraj, Scikit-learn, File I/O).
*   **Presentation Layer:** The Web UI (HTML/JS/CSS) frontend and CLI entry points.

## 2. Design Patterns Utilized
*   **Strategy Pattern:** Used extensively for interchangeable algorithms within the Analysis Engine.
    *   `IDimensionalityReduction` -> implemented by `PCAStrategy`. This allows us to easily swap in `tSNEStrategy` or `UMAPStrategy` later without rewriting application logic.
    *   `IClustering` -> implemented by `KMeansStrategy` (and potentially `BisectingKMeansStrategy` as seen in your notebook).
*   **Repository Pattern:** Used for data access abstraction.
    *   `ITrajectoryRepository` -> implemented by `MDTrajRepository` for DCD/PDB reading.
    *   `INotesRepository` -> implemented by `JsonNotesRepository` for saving/loading user cluster annotations.
*   **Observer Pattern (Frontend):** Used in the frontend Javascript to allow decoupled UI components (Graph, Notes, Controls) to react to state changes in a central `PlaybackManager`.

## 3. Data Pipeline Algorithm (Backend)
1.  **Ingestion:** `MDTrajRepository` loads the DCD trajectory (`1haa-unbound-1.dcd`) and PDB topology (`1haa-hapep-solvated.pdb`).
2.  **Preprocessing:**
    *   Strip solvent atoms.
    *   Select `backbone` atoms using MDTraj's selection syntax.
    *   Superpose all frames to Frame 0 to remove rigid-body translation and rotation.
    *   Extract Cartesian coordinates and reshape into a flattened 2D array of shape `(n_frames, n_atoms * 3)`.
3.  **Dimensionality Reduction:**
    *   Pass the flattened array to the `IDimensionalityReduction` strategy (`PCAStrategy`).
    *   Fit and transform the data to extract the top 2 Principal Components (PC1, PC2).
    *   Returns an array of shape `(n_frames, 2)`.
4.  **Clustering:**
    *   Pass the `(n_frames, 2)` array to the `IClustering` strategy (`KMeansStrategy`, initialized with k=5 based on the optimal Davies-Bouldin score from the notebook).
    *   Obtain cluster labels of shape `(n_frames,)`.
5.  **Serialization:**
    *   Combine frame index, PC1, PC2, and Cluster Label into a structured JSON payload.
    *   Calculate Cluster Centroids in PCA space and append to the payload.
    *   Export to `src/web/data/pca_data.json` for frontend consumption.

## 4. Class & Interface Specification

### 4.1 Domain Layer (`src/domain/`)
*   `entities.py`:
    *   `class FrameData`: Properties: `frame_id: int`, `pc1: float`, `pc2: float`, `cluster_id: int`.
    *   `class ClusterInfo`: Properties: `cluster_id: int`, `centroid_pc1: float`, `centroid_pc2: float`, `note: str`.
*   `interfaces.py`:
    *   `class IDimensionalityReduction(ABC)`: `def reduce(self, data: np.ndarray) -> np.ndarray`
    *   `class IClustering(ABC)`: `def cluster(self, data: np.ndarray) -> np.ndarray`
    *   `class ITrajectoryRepository(ABC)`: `def load_trajectory(self, dcd_path: str, pdb_path: str) -> np.ndarray`
    *   `class INotesRepository(ABC)`: `def save_note(self, cluster_id: int, note: str)`

### 4.2 Application Layer (`src/application/`)
*   `pca_workflow.py`:
    *   `class PCAAnimationPipeline`:
        *   Dependencies (Injected via constructor): `repo: ITrajectoryRepository`, `dim_red: IDimensionalityReduction`, `clusterer: IClustering`.
        *   Method `execute(dcd_path, pdb_path, output_path)`: Orchestrates the pipeline algorithm described in section 3. Returns a success status or raises domain-specific exceptions.

### 4.3 Infrastructure Layer (`src/infrastructure/`)
*   `mdtraj_repo.py`: Implements `ITrajectoryRepository` using `mdtraj`. Handles MDTraj-specific exceptions.
*   `sklearn_strategies.py`: Implements `IDimensionalityReduction` with `sklearn.decomposition.PCA` and `IClustering` with `sklearn.cluster.KMeans`.

## 5. Frontend Architecture (Presentation Layer - `src/web/`)
*   **Technology Stack:** HTML5, CSS3, Vanilla JS (ES6 Modules), D3.js (chosen over Chart.js for high-performance rendering of 13k+ SVG/Canvas elements and custom animations).
*   **State Management (`state.js`):**
    *   `class PlaybackManager`: Holds global state (`currentFrame`, `playbackSpeed`, `timeRangeBounds`, `isPlaying`, `selectedCluster`). Emits events when state mutates.
*   **Components:**
    *   `GraphComponent (`pca_graph.js`)`: Subscribes to `PlaybackManager`. Renders the background scatter plot of all points. Renders an active, moving "playhead" point representing `currentFrame`. Optionally draws convex hulls around cluster groupings.
    *   `PlaybackControls (`controls.js`)`: Contains Play/Pause buttons, a timeline slider bounded by `timeRangeBounds`, and a dropdown for the `tempo` (speed multiplier). Mutates `PlaybackManager` state.
    *   `NotesPanel (`notes.js`)`: A text area that updates its content based on the `selectedCluster` (which changes automatically as the playhead enters new clusters, or via manual selection). Saves changes locally.
*   **Animation Loop:** Uses `window.requestAnimationFrame()` synced to the `tempo` multiplier to iteratively increment `currentFrame` and dispatch updates, ensuring smooth 60 FPS playback.

## 6. Data Exchange Schema (`pca_data.json`)
The contract between backend processing and frontend visualization.
```json
{
  "metadata": {
    "total_frames": 13761,
    "components": ["PC1", "PC2"],
    "k_clusters": 5
  },
  "clusters": [
    { "id": 0, "centroid": [1.25, -0.52] },
    { "id": 1, "centroid": [-0.88, 2.10] }
  ],
  "frames": [
    { "idx": 0, "pc1": 0.51, "pc2": 1.12, "cluster": 0 },
    { "idx": 1, "pc1": 0.54, "pc2": 1.15, "cluster": 0 }
  ]
}
```