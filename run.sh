#!/bin/bash
# HA-Pep-1 PCA Sonification Run Script

if command -v /Users/liamsalas/miniforge3/envs/MD-Analysis/bin/python &> /dev/null; then
    PYTHON_EXEC=/Users/liamsalas/miniforge3/envs/MD-Analysis/bin/python
else
    echo "Conda environment python not found, falling back to system python3."
    PYTHON_EXEC=python3
fi

$PYTHON_EXEC -m pip install mdtraj scikit-learn numpy python-dotenv fastapi uvicorn python-multipart --user --quiet

echo "Step 1: Pre-running pipeline from .env (optional)..."
if [ -f ".env" ]; then
    $PYTHON_EXEC run_pipeline.py
    if [ $? -ne 0 ]; then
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

$PYTHON_EXEC src/web/server.py
