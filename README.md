# HA-Pep-1 PCA Sonification

An interactive visualization and **sonification** of a molecular dynamics (MD) trajectory of the **HA-Pep-1** peptide. The pipeline clusters the peptide's conformational states from full-atom dynamics, projects them into 2D via PCA, and renders the result as a synchronized triple view: a PCA scatter "map," a live 3D cartoon of the protein, and an audio arrangement that lets you *hear* the peptide move between conformational basins.

## Vision

Molecular dynamics produces tens of thousands of frames of high-dimensional motion that are hard to reason about visually alone. By coupling **dimensionality reduction** (spatial intuition), **clustering** (state identification), and **sonification** (temporal perception), the project aims to make conformational dynamics **legible to multiple senses at once** — useful for teaching, exploratory analysis, and outreach.

## Project Background

- **System:** HA-Pep-1 peptide, simulated unbound in solvent.
- **Input:** A DCD trajectory and a solvated PDB topology.
- **Clustering in app:** The upload UI supports K-Means or Bisecting K-Means with `k=2..10`, optional Davies–Bouldin sweep, and optional min-max feature scaling.
- **Trajectory size:** ~13.7k frames; the pipeline downsamples by a factor of 2 for frontend performance.

## Architecture

The Python backend follows **Onion (Clean) Architecture** with strict inward-only dependencies: `domain` ← `application` ← `infrastructure`. The domain layer has zero external imports.

```
src/
├── domain/                     # Pure Python, framework-agnostic
│   ├── entities.py             # FrameData, ClusterInfo dataclasses
│   └── interfaces.py           # ITrajectoryRepository, IDimensionalityReduction, IClustering
├── application/
│   └── pca_workflow.py         # PCAAnimationPipeline.execute() — pipeline orchestrator
├── infrastructure/             # Concrete adapters
│   ├── mdtraj_repo.py          # MDTraj loading, superposition, DSSP
│   └── sklearn_strategies.py   # PCAStrategy, KMeansStrategy
└── web/                        # Vanilla JS ES6 modules; no build step
    ├── index.html
    ├── styles.css
    ├── app.js                  # Entry: fetches data, wires components
    ├── state.js                # PlaybackManager (Observer pattern)
    ├── pca_graph.js            # D3.js scatter + animated playhead trail
    ├── protein_viewer.js       # 3Dmol.js cartoon view, synced to playhead
    ├── controls.js             # Play/pause, tempo, sound-mode UI
    ├── audio.js                # AudioEngine — Web Audio triangle-wave synth
    ├── rhythm_engine.js        # Per-cluster rhythmic motifs at 120 BPM
    ├── note_mapper.js          # Cluster → note assignments (localStorage)
    └── theme.js                # Dark/light theme toggle (localStorage)
```

### Design patterns

- **Strategy** — `IDimensionalityReduction` and `IClustering` make algorithms swappable (e.g. drop in tSNE/UMAP or Bisecting K-Means without touching the application layer).
- **Repository** — `ITrajectoryRepository` hides MDTraj behind an interface.
- **Observer (frontend)** — A central `PlaybackManager` emits state changes; `PCAGraph`, `ProteinViewer`, `Controls`, and `RhythmEngine` subscribe and react independently.

### Pipeline order (non-obvious)

Clustering runs **before** PCA. K-Means is fit to the high-dimensional aligned backbone coordinates, then PCA projects those same coordinates to 2D for display, and centroids are computed in 2D space *only for visualization*. This avoids losing structural information by projecting first.

The pipeline emits three artifacts into `src/web/data/`:

| File | Contents |
|---|---|
| `pca_data.json` | Per-frame `{idx, pc1, pc2, cluster, dssp:{helix,sheet,coil}}` plus cluster centroids and metadata |
| `protein_frames_meta.json` | Metadata for binary coordinates (atom count, frame count, units) |
| `protein_frames.bin` | Flattened float32 atom coordinates per (downsampled) frame, in Ångström |
| `protein_topology.pdb` | Topology string for the 3Dmol viewer |

### Frontend behavior

- **Triple-synced view.** The PCA scatter, the 3D cartoon (3Dmol.js), and the audio arrangement all advance together driven by `requestAnimationFrame`.
- **D3.js, no build step.** Chosen over Chart.js for performant rendering of ~13k points and custom animation. ES6 modules are served directly.
- **Sonification.**
  - `AudioEngine` is a triangle-wave Web Audio synth covering MIDI notes C3–B5.
  - `note_mapper.js` lets you click a cluster centroid on the graph to **reassign its note**; mappings persist in `localStorage`.
  - `rhythm_engine.js` defines five rhythmic motifs (one per cluster) keyed at 120 BPM — e.g. cluster 0 plays a grounded whole-beat root, cluster 2 plays a syncopated dotted-eighth + sixteenth on root + M3, etc. Audio only plays when the sound mode is set to `arrangement`.
- **Theming.** `theme.js` toggles dark/light and propagates to both the D3 graph and the 3Dmol viewer.

## Prerequisites

- [uv](https://docs.astral.sh/uv/getting-started/installation/)
- Python 3.x (managed by uv)

```bash
uv --version
```

`run.sh` is machine-agnostic and UV-first. It syncs dependencies into a local `.venv` using `uv sync`, then runs all commands through `uv run`.

## Configuration

Paths live in `.env` at the project root:

| Variable | Description |
|---|---|
| `DCD_PATH` | Input DCD trajectory file |
| `PDB_PATH` | Input PDB topology file |
| `OUTPUT_PATH` | Where `pca_data.json` is written (typically `src/web/data/pca_data.json`) |

A default `.env` is included.

## How to Run

First time only:

```bash
chmod +x run.sh
```

Full pipeline (backend analysis + web server):

```bash
./run.sh
```

Then open <http://localhost:8000>. `Ctrl+C` to stop.

### Running steps individually

```bash
# Backend only — regenerates pca_data.json, protein_frames_meta.json, protein_frames.bin, protein_topology.pdb
uv run python run_pipeline.py

# Frontend/API server only — assumes data files already exist
uv run python src/web/server.py

# Tests
uv run pytest tests -q
```

## Extending the Pipeline

To add a new dimensionality reduction or clustering algorithm:

1. Implement the matching ABC in `src/domain/interfaces.py`.
2. Add the concrete class under `src/infrastructure/`.
3. Wire it into the constructor call in `run_pipeline.py`.

`PCAAnimationPipeline` requires no changes — that's the point of the strategy interfaces.

## Deployment Readiness

The repository is now portable across machines:

- No hardcoded absolute user paths are required to run.
- Dependency management is centralized in `pyproject.toml` (UV-managed local `.venv`).
- `run.sh` uses `uv sync` + `uv run` to avoid global environment pollution.
- Runtime input paths come from `.env` (`DCD_PATH`, `PDB_PATH`, `OUTPUT_PATH`) or upload UI files.

### Quick deployment checklist

1. Install UV.
2. Clone the repo and `cd` into it.
3. Run `./run.sh` (it creates/syncs `.venv` automatically).
4. Or manually run `uv sync`.
5. Optionally set `.env` for pre-run backend generation.
6. Start app: `./run.sh` or `uv run python src/web/server.py`.
7. Open [http://localhost:8000](http://localhost:8000).

For a fuller operator-oriented guide, see `DEPLOYMENT.md`.
