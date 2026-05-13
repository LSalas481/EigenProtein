import os
import sys
import tempfile
import threading
import uuid

from fastapi import FastAPI, File, Form, UploadFile
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.requests import Request

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', '..'))

from src.infrastructure.mdtraj_repo import MDTrajRepository
from src.infrastructure.sklearn_strategies import PCAStrategy, KMeansStrategy, BisectingKMeansStrategy
from src.infrastructure.cluster_metrics import davies_bouldin_sweep
from src.application.pca_workflow import PCAAnimationPipeline

import shutil

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, 'data')
UPLOAD_DIR = os.path.join(DATA_DIR, 'uploads')

os.makedirs(UPLOAD_DIR, exist_ok=True)
# Clear the uploads/ directory on server startup to prevent disk space leaks over time.
for filename in os.listdir(UPLOAD_DIR):
    filepath = os.path.join(UPLOAD_DIR, filename)
    try:
        if os.path.isfile(filepath) or os.path.islink(filepath):
            os.unlink(filepath)
        elif os.path.isdir(filepath):
            shutil.rmtree(filepath)
    except Exception as e:
        pass

app = FastAPI()


@app.middleware("http")
async def disable_static_asset_cache(request: Request, call_next):
    """Avoid stale frontend/data assets after each re-run."""
    response = await call_next(request)
    if request.url.path.startswith("/api"):
        return response
    path = request.url.path
    if (
        path.endswith(".js")
        or path.endswith(".css")
        or path.endswith(".html")
        or path.endswith(".json")
        or path.endswith(".bin")
        or path.endswith(".pdb")
        or path in ("/", "/index.html")
    ):
        response.headers["Cache-Control"] = "no-store, max-age=0, must-revalidate"
        response.headers["Pragma"] = "no-cache"
        response.headers["Expires"] = "0"
    return response


# API routes must be defined before the static-files mount so FastAPI
# matches /api/* before passing requests to StaticFiles.
import random as _random

CLUSTERERS = {"kmeans", "bisecting"}

# In-memory job store: job_id -> {status, progress, error}
# CPython's GIL makes single-key dict reads/writes effectively atomic for
# the single-producer (pipeline thread) / single-consumer (HTTP handler) pattern here.
_jobs: dict[str, dict] = {}

# Latest successful upload file paths (session-local); used when POST /api/upload omits files.
_cache_lock = threading.Lock()
_upload_cache: dict[str, str | None] = {"pdb": None, "dcd": None}


def _parse_seed(random_state: str) -> tuple[int | None, JSONResponse | None]:
    seed = _random.randint(0, 2**31) if random_state.strip() == "" else None
    if seed is None:
        try:
            seed = int(random_state)
        except (TypeError, ValueError):
            return None, JSONResponse(status_code=400, content={"error": "random_state must be an integer"})
    return seed, None


def _validate_clustering(clustering_type: str) -> JSONResponse | None:
    if clustering_type not in CLUSTERERS:
        return JSONResponse(
            status_code=400,
            content={"error": f"clustering_type must be one of {sorted(CLUSTERERS)}"},
        )
    return None


def _parse_standardize(val: str | None) -> bool:
    if val is None:
        return False
    return str(val).strip().lower() in ("1", "true", "yes", "on")


async def _resolve_trajectory_paths(
    pdb_file: UploadFile | None,
    dcd_file: UploadFile | None,
    job_id: str,
) -> tuple[str, str] | JSONResponse:
    if pdb_file is not None and dcd_file is not None:
        job_dir = os.path.join(UPLOAD_DIR, job_id)
        os.makedirs(job_dir, exist_ok=True)
        pdb_path = os.path.join(job_dir, "topology.pdb")
        dcd_path = os.path.join(job_dir, "trajectory.dcd")

        with open(pdb_path, "wb") as f_out:
            shutil.copyfileobj(pdb_file.file, f_out)
        with open(dcd_path, "wb") as f_out:
            shutil.copyfileobj(dcd_file.file, f_out)

        return pdb_path, dcd_path

    if pdb_file is None and dcd_file is None:
        with _cache_lock:
            cached_pdb = _upload_cache.get("pdb")
            cached_dcd = _upload_cache.get("dcd")
        if not cached_pdb or not cached_dcd or not os.path.exists(cached_pdb) or not os.path.exists(cached_dcd):
            return JSONResponse(
                status_code=400,
                content={"error": "No trajectory cached; upload PDB and DCD or select files first."},
            )
        return cached_pdb, cached_dcd

    return JSONResponse(
        status_code=400,
        content={"error": "Provide both PDB and DCD files, or omit both to reuse the last upload."},
    )


def _run_db_scores_worker(
    pdb_path: str,
    dcd_path: str,
    clustering_type: str,
    seed: int,
    job_id: str,
    *,
    feature_scaling: str = "none",
) -> None:
    try:
        _jobs[job_id]["progress"] = "Loading trajectory for DB scores…"

        def progress(msg: str):
            _jobs[job_id]["progress"] = msg

        progress("Computing Davies–Bouldin sweep (k=2…10)…")
        repo = MDTrajRepository()
        positions = repo.load_trajectory(dcd_path, pdb_path)
        scores = davies_bouldin_sweep(
            positions, clustering_type, seed, feature_scaling=feature_scaling
        )

        _jobs[job_id].update({"status": "done", "scores": scores})
    except Exception as exc:
        _jobs[job_id].update({"status": "error", "error": str(exc)})


@app.post("/api/upload")
async def upload(
    pdb_file: UploadFile | None = File(None),
    dcd_file: UploadFile | None = File(None),
    k_clusters: str = Form("5"),
    clustering_type: str = Form("kmeans"),
    random_state: str = Form(""),
    standardize: str = Form("false"),
):
    try:
        k = int(k_clusters)
    except (TypeError, ValueError):
        return JSONResponse(status_code=400, content={"error": "k_clusters must be an integer"})

    if not 2 <= k <= 10:
        return JSONResponse(status_code=400, content={"error": "k_clusters must be between 2 and 10"})

    err = _validate_clustering(clustering_type)
    if err:
        return err

    seed, err = _parse_seed(random_state)
    if err:
        return err

    job_id = str(uuid.uuid4())
    resolved = await _resolve_trajectory_paths(pdb_file, dcd_file, job_id)
    if isinstance(resolved, JSONResponse):
        return resolved
    pdb_path, dcd_path = resolved
    std = _parse_standardize(standardize)

    _jobs[job_id] = {"status": "running", "progress": "Initializing…"}

    def run_pipeline():
        try:
            output_path = os.path.join(DATA_DIR, 'pca_data.json')
            clusterer = (
                KMeansStrategy(n_clusters=k, random_state=seed)
                if clustering_type == "kmeans"
                else BisectingKMeansStrategy(n_clusters=k, random_state=seed)
            )
            pipeline = PCAAnimationPipeline(
                repo=MDTrajRepository(),
                dim_red=PCAStrategy(n_components=2, random_state=seed),
                clusterer=clusterer,
            )
            pipeline.execute(
                dcd_path, pdb_path, output_path,
                progress_cb=lambda msg: _jobs[job_id].update({"progress": msg}),
                feature_scaling=("min_max" if std else "none"),
            )
            with _cache_lock:
                _upload_cache["pdb"] = pdb_path
                _upload_cache["dcd"] = dcd_path
            _jobs[job_id]["status"] = "done"
        except Exception as exc:
            _jobs[job_id].update({"status": "error", "error": str(exc)})

    threading.Thread(target=run_pipeline, daemon=True).start()
    return {"job_id": job_id}


@app.post("/api/db-scores")
async def db_scores(
    pdb_file: UploadFile | None = File(None),
    dcd_file: UploadFile | None = File(None),
    clustering_type: str = Form("kmeans"),
    random_state: str = Form(""),
    standardize: str = Form("false"),
):
    err = _validate_clustering(clustering_type)
    if err:
        return err

    seed, err = _parse_seed(random_state)
    if err:
        return err

    job_id = str(uuid.uuid4())
    resolved = await _resolve_trajectory_paths(pdb_file, dcd_file, job_id)
    if isinstance(resolved, JSONResponse):
        return resolved
    pdb_path, dcd_path = resolved
    std = _parse_standardize(standardize)
    fscale = "min_max" if std else "none"

    _jobs[job_id] = {"status": "running", "progress": "Initializing DB sweep…"}

    threading.Thread(
        target=_run_db_scores_worker,
        args=(pdb_path, dcd_path, clustering_type, seed, job_id),
        kwargs={"feature_scaling": fscale},
        daemon=True,
    ).start()
    return {"job_id": job_id}


@app.get("/api/status/{job_id}")
def get_status(job_id: str):
    job = _jobs.get(job_id)
    if not job:
        return JSONResponse(status_code=404, content={"error": "unknown job"})
    return job


# Serve all static files (JS, CSS, HTML, data/) at the root.
# html=True makes requests for "/" return index.html automatically.
app.mount("/", StaticFiles(directory=BASE_DIR, html=True), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
