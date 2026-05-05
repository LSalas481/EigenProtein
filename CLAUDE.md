# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Running the Project

```bash
./run.sh          # Full pipeline: backend analysis + start web server on :8000
```

The script prefers the conda environment at `~/miniforge3/envs/MD-Analysis/`. To run steps individually:

```bash
# Backend only (generates src/web/data/pca_data.json)
python run_pipeline.py

# Frontend only (after pca_data.json exists)
python src/web/server.py
```

**Dependencies:** `mdtraj scikit-learn numpy python-dotenv fastapi uvicorn python-multipart`

**Configuration:** All file paths are set in `.env`:
- `DCD_PATH` — trajectory file (DCD format)
- `PDB_PATH` — topology file (PDB format)
- `OUTPUT_PATH` — where to write `pca_data.json` (typically `src/web/data/pca_data.json`)

## Architecture: Onion (Clean) Architecture

The Python backend enforces strict layered dependency: `domain` ← `application` ← `infrastructure`. The domain layer has zero external imports.

```
src/
├── domain/         # Pure Python, no external imports
│   ├── entities.py         # FrameData, ClusterInfo dataclasses
│   └── interfaces.py       # ABCs: ITrajectoryRepository, IDimensionalityReduction, IClustering
├── application/
│   └── pca_workflow.py     # PCAAnimationPipeline.execute() — orchestrates the pipeline
├── infrastructure/         # Concrete implementations of domain interfaces
│   ├── mdtraj_repo.py      # MDTrajRepository (ITrajectoryRepository)
│   └── sklearn_strategies.py  # PCAStrategy, KMeansStrategy
└── web/                    # Vanilla JS ES6 modules, no build step, D3.js via CDN
    ├── index.html
    ├── app.js              # Entry point: fetches pca_data.json, wires components
    ├── state.js            # PlaybackManager — central state + Observer pattern
    ├── pca_graph.js        # D3.js scatter plot + animated playhead trail
    ├── controls.js         # Play/pause/tempo UI
    ├── audio.js            # AudioEngine — Web Audio API, triangle-wave oscillator
    └── note_mapper.js      # Cluster→note assignments, persisted to localStorage
```

## Pipeline Order (Non-Obvious)

Clustering happens **before** PCA: KMeans runs on the high-dimensional 3D backbone coordinates, then PCA projects those coordinates to 2D for visualization. Cluster centroids are then calculated in the 2D PCA space purely for display. This avoids information loss from projecting first.

## Frontend Key Decisions

- **No build toolchain** — served directly by `python -m http.server`. All JS uses ES6 `import`/`export`.
- **D3.js** (not Chart.js) — chosen for performant rendering of ~13k points and custom animation.
- **PlaybackManager** uses the Observer pattern: `subscribe(callback)` / `notify()`. Components call `state.subscribe(this.update.bind(this))` in their constructors.
- **Sonification**: `AudioEngine` plays notes only when `soundMode === 'arrangement'`. Note-to-cluster mappings are user-editable via clicking cluster centroids on the graph; saved to `localStorage`.
- **Frame downsampling**: the pipeline exports every 2nd frame (`downsample_factor = 2`); `pca_data.json` metadata includes `downsample_factor` and `downsampled_frames`.

## Extending the Pipeline

To add a new dimensionality reduction or clustering algorithm, implement the relevant ABC in `src/domain/interfaces.py` and add the concrete class to `src/infrastructure/`. Wire it in `run_pipeline.py`. The `PCAAnimationPipeline` in `application/` requires no changes.
