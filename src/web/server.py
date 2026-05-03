import os
import sys
import tempfile

from fastapi import FastAPI, File, Form, UploadFile
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..'))

from src.infrastructure.mdtraj_repo import MDTrajRepository
from src.infrastructure.sklearn_strategies import PCAStrategy, KMeansStrategy
from src.application.pca_workflow import PCAAnimationPipeline

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, 'data')

app = FastAPI()

# API route must be defined before the static-files mount so FastAPI
# matches /api/upload before passing requests to StaticFiles.
@app.post("/api/upload")
def upload(
    pdb_file: UploadFile = File(...),
    dcd_file: UploadFile = File(...),
    k_clusters: str = Form("5"),
):
    try:
        k = int(k_clusters)
    except (TypeError, ValueError):
        return JSONResponse(status_code=400, content={"error": "k_clusters must be an integer"})

    if not 2 <= k <= 10:
        return JSONResponse(status_code=400, content={"error": "k_clusters must be between 2 and 10"})

    with tempfile.TemporaryDirectory() as tmpdir:
        pdb_path = os.path.join(tmpdir, 'topology.pdb')
        dcd_path = os.path.join(tmpdir, 'trajectory.dcd')

        with open(pdb_path, 'wb') as f:
            f.write(pdb_file.file.read())
        with open(dcd_path, 'wb') as f:
            f.write(dcd_file.file.read())

        output_path = os.path.join(DATA_DIR, 'pca_data.json')
        pipeline = PCAAnimationPipeline(
            repo=MDTrajRepository(),
            dim_red=PCAStrategy(n_components=2),
            clusterer=KMeansStrategy(n_clusters=k),
        )
        try:
            pipeline.execute(dcd_path, pdb_path, output_path)
        except Exception as exc:
            return JSONResponse(status_code=500, content={"error": str(exc)})

    return {"status": "ok"}

# Serve all static files (JS, CSS, HTML, data/) at the root.
# html=True makes requests for "/" return index.html automatically.
app.mount("/", StaticFiles(directory=BASE_DIR, html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
