# Deployment Guide

This project is a Python + static-web app with a FastAPI server. It runs on macOS, Linux, and Windows (WSL/PowerShell) with UV-managed environments.

## 1) Prerequisites

- Python 3.10+
- [uv](https://docs.astral.sh/uv/getting-started/installation/)
- Browser with ES module support

## 2) Setup

```bash
uv sync
```

Windows PowerShell:

```powershell
uv sync
```

## 3) Configuration

Create `.env` (or copy from your current one) with:

```env
DCD_PATH="../Simulation-Files/your-trajectory.dcd"
PDB_PATH="../Simulation-Files/your-topology.pdb"
OUTPUT_PATH="src/web/data/pca_data.json"
```

Notes:

- Paths may be relative to the repository root.
- `.env` is optional for web-upload-only usage.

## 4) Run Modes

### Recommended one-command flow

```bash
./run.sh
```

`run.sh`:

- requires `uv`
- syncs dependencies from `pyproject.toml` into local `.venv`
- attempts optional pre-run from `.env`
- starts the FastAPI server on `http://localhost:8000`

### Backend only

```bash
uv run python run_pipeline.py
```

### Server only

```bash
uv run python src/web/server.py
```

## 5) Deployment Readiness Checks

Before shipping, verify:

- [ ] `uv run pytest tests -q` passes
- [ ] App starts without local-user absolute paths
- [ ] Upload flow works with new files and cached rerun
- [ ] Clustering method / `k` changes refresh visualization outputs
- [ ] RMSD track updates and scrubs correctly
- [ ] DB-score plot renders from `POST /api/db-scores`

## 6) Troubleshooting

- **PermissionError on `.env` paths**: update `DCD_PATH`/`PDB_PATH` to readable paths on this machine.
- **Stale frontend behavior**: hard refresh browser, then retry (the app serves assets with no-store headers).
- **Missing optional pre-run files**: start server anyway and upload trajectory files through the UI.
