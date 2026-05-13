@echo off
setlocal enabledelayedexpansion

where uv >nul 2>&1
if %ERRORLEVEL% neq 0 (
    echo ERROR: uv is required but not installed. >&2
    echo Install uv: https://docs.astral.sh/uv/getting-started/installation/ >&2
    exit /b 1
)

if not exist "pyproject.toml" (
    echo ERROR: pyproject.toml not found. >&2
    exit /b 1
)

echo Syncing dependencies into local .venv via uv...
if exist "uv.lock" (
    uv sync --frozen
) else (
    uv sync
)

echo Step 1: Pre-running pipeline from .env (optional)...
if exist ".env" (
    uv run python run_pipeline.py
    if !ERRORLEVEL! neq 0 (
        echo Pipeline failed. You can still upload files via the web UI.
    ) else (
        echo Pipeline finished successfully.
    )
) else (
    echo .env not found — skipping pre-run. Upload PDB + DCD via the web UI.
)

echo.
echo Step 2: Starting web server on http://localhost:8000
echo Press Ctrl+C to stop.
echo.

uv run python src\web\server.py
