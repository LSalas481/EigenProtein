#!/usr/bin/env bash
# HA-Pep-1 PCA Sonification Run Script (UV-managed, local .venv)
set -euo pipefail

if ! command -v uv >/dev/null 2>&1; then
    echo "ERROR: uv is required but not installed." >&2
    echo "Install uv: https://docs.astral.sh/uv/getting-started/installation/" >&2
    exit 1
fi

if [[ ! -f "pyproject.toml" ]]; then
    echo "ERROR: pyproject.toml not found." >&2
    exit 1
fi

echo "Syncing dependencies into local .venv via uv..."
if [[ -f "uv.lock" ]]; then
    uv sync --frozen
else
    uv sync
fi

echo "Step 1: Pre-running pipeline from .env (optional)..."
if [ -f ".env" ]; then
    if ! uv run python run_pipeline.py; then
        echo "Pipeline failed. You can still upload files via the web UI."
    else
        echo "Pipeline finished successfully."
    fi
else
    echo ".env not found — skipping pre-run. Upload PDB + DCD via the web UI."
fi

echo ""
echo "Step 2: Starting web server on http://localhost:8000"
echo "Press Ctrl+C to stop."
echo ""

uv run python src/web/server.py
