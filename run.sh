#!/bin/bash

# HA-Pep-1 PCA Sonification Run Script

echo "Step 1: Running backend analysis pipeline..."
# Find a python executable, preferring the one from the conda env used during development
if command -v /Users/liamsalas/miniforge3/envs/MD-Analysis/bin/python &> /dev/null
then
    PYTHON_EXEC=/Users/liamsalas/miniforge3/envs/MD-Analysis/bin/python
else
    echo "Conda environment python not found, falling back to system's python3."
    PYTHON_EXEC=python3
fi

# Ensure dependencies are installed
$PYTHON_EXEC -m pip install mdtraj scikit-learn numpy python-dotenv --user

# Run the pipeline
$PYTHON_EXEC run_pipeline.py
if [ $? -ne 0 ]; then
    echo "Backend pipeline failed. Aborting."
    exit 1
fi
echo "Backend pipeline finished successfully."
echo ""

echo "Step 2: Starting web server for the frontend..."
echo "Navigate to http://localhost:8000 in your browser."
echo "Press Ctrl+C to stop the server."
echo ""

# Change to the web directory to serve files from there
cd src/web

# Open the browser (works on macOS, and often on Linux)


# Start the server in the foreground so the script stays alive
$PYTHON_EXEC -m http.server 8000
