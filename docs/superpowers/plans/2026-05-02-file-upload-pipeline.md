# File Upload Pipeline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let users upload their own PDB + DCD files via the web UI, run KMeans+PCA on the server, and immediately play the resulting animation — without restarting the server or editing `.env`.

**Architecture:** Replace `python -m http.server` with a FastAPI server (`src/web/server.py`) backed by `uvicorn`. The server serves static files via `StaticFiles` AND exposes a single `POST /api/upload` endpoint. The endpoint saves uploaded files to a temp directory, calls the existing `PCAAnimationPipeline.execute()`, overwrites the three data files in `src/web/data/`, and returns `{"status": "ok"}`. The frontend adds an `UploadPanel` component that shows a form when no data exists, posts to the endpoint, then re-fetches the data and boots the existing visualization code unchanged.

**Tech Stack:** Python 3, FastAPI, uvicorn, python-multipart, existing mdtraj/sklearn pipeline, Vanilla JS ES6 modules, no build step

---

## File Map

| Action   | Path                                    | Responsibility                                                         |
|----------|-----------------------------------------|------------------------------------------------------------------------|
| Create   | `src/web/server.py`                     | FastAPI app: static file serving + `POST /api/upload` handler          |
| Create   | `tests/__init__.py`                     | Makes `tests/` a package                                               |
| Create   | `tests/test_server.py`                  | Tests for the upload endpoint (starlette TestClient + mocks)           |
| Create   | `src/web/upload.js`                     | `UploadPanel` — form, submit, progress display (DOM-safe)              |
| Modify   | `src/web/index.html`                    | Add `<div id="upload-container">` above `<main>`                       |
| Modify   | `src/web/app.js`                        | Show upload panel when no data; init viz after upload succeeds         |
| Modify   | `src/web/styles.css`                    | Styles for the upload panel                                            |
| Modify   | `run.sh`                                | Start `server.py` via uvicorn instead of `python -m http.server 8000`  |
| Modify   | `CLAUDE.md`                             | Add `fastapi uvicorn python-multipart` to dependency list              |

---

## Task 1: Create the FastAPI server

**Files:**
- Create: `src/web/server.py`
- Create: `tests/__init__.py`
- Create: `tests/test_server.py` (import-only stub)

FastAPI note: defining the endpoint as a regular `def` (not `async def`) causes FastAPI/anyio to run it automatically in a thread pool, so the long-running `pipeline.execute()` call never blocks the event loop.

- [ ] **Step 1: Write an import-check test**

```bash
touch tests/__init__.py
```

Create `tests/test_server.py`:

```python
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

import unittest
from src.web.server import app

class TestServerImport(unittest.TestCase):
    def test_app_exists(self):
        self.assertIsNotNone(app)

if __name__ == '__main__':
    unittest.main()
```

- [ ] **Step 2: Run test to confirm it fails**

```bash
python -m pytest tests/test_server.py::TestServerImport::test_app_exists -v
```

Expected: `ModuleNotFoundError: No module named 'src.web.server'`

- [ ] **Step 3: Install FastAPI dependencies**

```bash
pip install fastapi uvicorn python-multipart --user
```

- [ ] **Step 4: Create `src/web/server.py`**

```python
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
```

- [ ] **Step 5: Run import test to confirm it passes**

```bash
python -m pytest tests/test_server.py::TestServerImport::test_app_exists -v
```

Expected: `PASSED`

- [ ] **Step 6: Commit**

```bash
git add src/web/server.py tests/__init__.py tests/test_server.py
git commit -m "feat: add FastAPI server with /api/upload endpoint"
```

---

## Task 2: Write tests for upload validation logic

**Files:**
- Modify: `tests/test_server.py`

FastAPI note: missing required `File(...)` parameters return **422** (FastAPI's built-in validation), not 400. Only our custom validation (k range, non-integer k) returns 400. Tests use `fastapi.testclient.TestClient`, which wraps `requests`-style API.

- [ ] **Step 1: Replace `tests/test_server.py` with full test suite**

```python
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

import unittest
from unittest.mock import patch
from fastapi.testclient import TestClient

from src.web.server import app

client = TestClient(app)

def _post(pdb=None, dcd=None, k="5"):
    files = {}
    if pdb is not None:
        files["pdb_file"] = ("topology.pdb", pdb, "application/octet-stream")
    if dcd is not None:
        files["dcd_file"] = ("trajectory.dcd", dcd, "application/octet-stream")
    data = {}
    if k is not None:
        data["k_clusters"] = k
    return client.post("/api/upload", files=files if files else None, data=data)

class TestUploadValidation(unittest.TestCase):
    def test_missing_both_files_returns_422(self):
        # FastAPI returns 422 for missing required File parameters
        res = _post()
        self.assertEqual(res.status_code, 422)

    def test_missing_dcd_returns_422(self):
        res = _post(pdb=b"ATOM  ")
        self.assertEqual(res.status_code, 422)

    def test_missing_pdb_returns_422(self):
        res = _post(dcd=b"DRMS")
        self.assertEqual(res.status_code, 422)

    def test_k_too_small_returns_400(self):
        res = _post(pdb=b"ATOM  ", dcd=b"DRMS", k="1")
        self.assertEqual(res.status_code, 400)
        self.assertIn("k_clusters", res.json()["error"])

    def test_k_too_large_returns_400(self):
        res = _post(pdb=b"ATOM  ", dcd=b"DRMS", k="11")
        self.assertEqual(res.status_code, 400)

    def test_k_not_integer_returns_400(self):
        res = _post(pdb=b"ATOM  ", dcd=b"DRMS", k="abc")
        self.assertEqual(res.status_code, 400)

    @patch("src.web.server.PCAAnimationPipeline")
    def test_successful_upload_returns_200(self, MockPipeline):
        MockPipeline.return_value.execute.return_value = None
        res = _post(pdb=b"ATOM  ", dcd=b"DRMS", k="5")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["status"], "ok")
        MockPipeline.return_value.execute.assert_called_once()

    @patch("src.web.server.PCAAnimationPipeline")
    def test_pipeline_exception_returns_500(self, MockPipeline):
        MockPipeline.return_value.execute.side_effect = RuntimeError("bad traj")
        res = _post(pdb=b"ATOM  ", dcd=b"DRMS", k="5")
        self.assertEqual(res.status_code, 500)
        self.assertIn("bad traj", res.json()["error"])

if __name__ == "__main__":
    unittest.main()
```

- [ ] **Step 2: Run all 8 tests — all should pass**

```bash
python -m pytest tests/test_server.py -v
```

Expected:
```
PASSED tests/test_server.py::TestUploadValidation::test_missing_both_files_returns_422
PASSED tests/test_server.py::TestUploadValidation::test_missing_dcd_returns_422
PASSED tests/test_server.py::TestUploadValidation::test_missing_pdb_returns_422
PASSED tests/test_server.py::TestUploadValidation::test_k_too_small_returns_400
PASSED tests/test_server.py::TestUploadValidation::test_k_too_large_returns_400
PASSED tests/test_server.py::TestUploadValidation::test_k_not_integer_returns_400
PASSED tests/test_server.py::TestUploadValidation::test_successful_upload_returns_200
PASSED tests/test_server.py::TestUploadValidation::test_pipeline_exception_returns_500
```

- [ ] **Step 3: Commit**

```bash
git add tests/test_server.py
git commit -m "test: upload endpoint validation and mock pipeline tests"
```

---

## Task 3: Create the UploadPanel frontend component

**Files:**
- Create: `src/web/upload.js`

This component builds its DOM using `document.createElement` and `textContent` (no string-interpolated HTML) to prevent XSS. It fires an async callback after a successful upload.

- [ ] **Step 1: Create `src/web/upload.js`**

```javascript
export class UploadPanel {
    constructor(containerId, onSuccess) {
        this.container = document.getElementById(containerId);
        this.onSuccess = onSuccess;
        this.statusEl = null;
        this.submitBtn = null;
        this._render();
    }

    _makeFileField(inputId, labelText, acceptExt) {
        const field = document.createElement('div');
        field.className = 'upload-field';

        const label = document.createElement('label');
        label.htmlFor = inputId;
        label.textContent = labelText;

        const input = document.createElement('input');
        input.type = 'file';
        input.id = inputId;
        input.accept = acceptExt;
        input.required = true;

        field.appendChild(label);
        field.appendChild(input);
        return field;
    }

    _render() {
        const panel = document.createElement('div');
        panel.className = 'upload-panel';

        const title = document.createElement('h2');
        title.textContent = 'Load Trajectory';
        panel.appendChild(title);

        const hint = document.createElement('p');
        hint.className = 'upload-hint';
        hint.textContent = 'Upload a PDB topology file and a DCD trajectory file to begin.';
        panel.appendChild(hint);

        const form = document.createElement('form');
        form.id = 'upload-form';

        form.appendChild(this._makeFileField('pdb-input', 'PDB Topology File', '.pdb'));
        form.appendChild(this._makeFileField('dcd-input', 'DCD Trajectory File', '.dcd'));

        const kField = document.createElement('div');
        kField.className = 'upload-field upload-field--inline';

        const kLabel = document.createElement('label');
        kLabel.htmlFor = 'k-input';
        kLabel.textContent = 'K-Means Clusters (2–10)';

        const kInput = document.createElement('input');
        kInput.type = 'number';
        kInput.id = 'k-input';
        kInput.min = '2';
        kInput.max = '10';
        kInput.value = '5';

        kField.appendChild(kLabel);
        kField.appendChild(kInput);
        form.appendChild(kField);

        this.submitBtn = document.createElement('button');
        this.submitBtn.type = 'submit';
        this.submitBtn.id = 'upload-submit-btn';
        this.submitBtn.textContent = 'Run Analysis';
        form.appendChild(this.submitBtn);

        panel.appendChild(form);

        this.statusEl = document.createElement('div');
        this.statusEl.className = 'upload-status upload-status--hidden';
        panel.appendChild(this.statusEl);

        this.container.appendChild(panel);

        form.addEventListener('submit', e => this._handleSubmit(e));
    }

    async _handleSubmit(e) {
        e.preventDefault();

        const pdb = document.getElementById('pdb-input').files[0];
        const dcd = document.getElementById('dcd-input').files[0];
        const k   = document.getElementById('k-input').value;

        if (!pdb || !dcd) {
            this._setStatus('Please select both a PDB and a DCD file.', 'error');
            return;
        }

        this.submitBtn.disabled = true;
        this._setStatus('Running pipeline — this may take several minutes…', 'running');

        const fd = new FormData();
        fd.append('pdb_file', pdb);
        fd.append('dcd_file', dcd);
        fd.append('k_clusters', k);

        try {
            const res  = await fetch('/api/upload', { method: 'POST', body: fd });
            const body = await res.json();
            if (!res.ok) throw new Error(body.error || 'Server error ' + res.status);
            this._setStatus('Done! Loading visualization…', 'done');
            this.hide();
            await this.onSuccess();
        } catch (err) {
            this._setStatus('Error: ' + err.message, 'error');
            this.submitBtn.disabled = false;
        }
    }

    _setStatus(message, type) {
        this.statusEl.textContent = message;
        this.statusEl.className = 'upload-status upload-status--' + type;
    }

    show() { this.container.style.display = ''; }
    hide() { this.container.style.display = 'none'; }
}
```

- [ ] **Step 2: Verify file syntax is valid JavaScript**

```bash
node --check src/web/upload.js && echo "syntax OK"
```

Expected: `syntax OK`

- [ ] **Step 3: Commit**

```bash
git add src/web/upload.js
git commit -m "feat: add UploadPanel component (DOM-safe, no string-interpolated HTML)"
```

---

## Task 4: Update index.html to add the upload container

**Files:**
- Modify: `src/web/index.html`

- [ ] **Step 1: Add `<div id="upload-container">` between `<header>` and `<main>`**

In `src/web/index.html`, find:

```html
    </header>
    <main>
```

Replace with:

```html
    </header>
    <div id="upload-container"></div>
    <main>
```

- [ ] **Step 2: Verify the HTML parses cleanly**

```bash
python3 -c "
from html.parser import HTMLParser
class V(HTMLParser): pass
with open('src/web/index.html') as f:
    V().feed(f.read())
print('HTML OK')
"
```

Expected: `HTML OK`

- [ ] **Step 3: Commit**

```bash
git add src/web/index.html
git commit -m "feat: add upload-container anchor to index.html"
```

---

## Task 5: Update app.js — conditional upload panel / visualization

**Files:**
- Modify: `src/web/app.js`

Logic: try to fetch the three data files. If any fail (404), show the upload panel. After a successful upload the panel calls a callback which re-fetches and boots the visualization. If data was already present at page load, hide the panel immediately and boot the visualization directly.

- [ ] **Step 1: Overwrite `src/web/app.js`**

```javascript
import { PlaybackManager } from './state.js';
import { PCAGraph }        from './pca_graph.js';
import { Controls }        from './controls.js';
import { AudioEngine }     from './audio.js';
import { NoteMapper }      from './note_mapper.js';
import { ProteinViewer }   from './protein_viewer.js';
import { initTheme }       from './theme.js';
import { RhythmEngine }    from './rhythm_engine.js';
import { UploadPanel }     from './upload.js';

async function tryFetchData() {
    try {
        const [pcaData, proteinFrames, pdbText] = await Promise.all([
            fetch('./data/pca_data.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
            fetch('./data/protein_frames.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
            fetch('./data/protein_topology.pdb').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }),
        ]);
        return { pcaData, proteinFrames, pdbText };
    } catch {
        return null;
    }
}

async function initVisualization(pcaData, proteinFrames, pdbText) {
    document.getElementById('controls-container').style.display = '';
    document.querySelector('.panels').style.display = '';

    const audioEngine  = new AudioEngine();
    const noteMapper   = new NoteMapper(audioEngine, document.getElementById('pca-container'));
    const rhythmEngine = new RhythmEngine(audioEngine, noteMapper);

    const stateManager  = new PlaybackManager(pcaData, noteMapper, audioEngine, rhythmEngine);
    const graph         = new PCAGraph('pca-container', pcaData, stateManager, noteMapper);
    const proteinViewer = new ProteinViewer('protein-container', proteinFrames, pdbText, stateManager);
    const controls      = new Controls(stateManager, audioEngine);

    initTheme(graph, proteinViewer);
    stateManager.setFrame(0);

    console.log('PCA Animation initialized', pcaData.metadata);
}

async function init() {
    document.getElementById('controls-container').style.display = 'none';
    document.querySelector('.panels').style.display = 'none';

    const uploadPanel = new UploadPanel('upload-container', async () => {
        const data = await tryFetchData();
        if (data) await initVisualization(data.pcaData, data.proteinFrames, data.pdbText);
    });

    const data = await tryFetchData();
    if (data) {
        uploadPanel.hide();
        await initVisualization(data.pcaData, data.proteinFrames, data.pdbText);
    } else {
        uploadPanel.show();
    }
}

document.addEventListener('DOMContentLoaded', init);
```

- [ ] **Step 2: Verify no syntax errors**

```bash
node --check src/web/app.js && echo "syntax OK"
```

Expected: `syntax OK`

- [ ] **Step 3: Commit**

```bash
git add src/web/app.js
git commit -m "feat: show upload panel when no data present, init viz after upload"
```

---

## Task 6: Add upload panel styles

**Files:**
- Modify: `src/web/styles.css`

- [ ] **Step 1: Append styles at the end of `src/web/styles.css`**

Open `src/web/styles.css` and add at the very end:

```css
/* Upload Panel */
#upload-container {
    display: flex;
    justify-content: center;
    padding: 2rem 1rem;
}

.upload-panel {
    background: var(--bg-secondary, #1e1e1e);
    border: 1px solid var(--border-color, #333);
    border-radius: 8px;
    padding: 2rem;
    max-width: 480px;
    width: 100%;
}

.upload-panel h2 {
    margin: 0 0 0.5rem;
    font-size: 1.25rem;
}

.upload-hint {
    margin: 0 0 1.5rem;
    font-size: 0.9rem;
    opacity: 0.7;
}

.upload-field {
    display: flex;
    flex-direction: column;
    margin-bottom: 1rem;
    gap: 0.3rem;
}

.upload-field--inline {
    flex-direction: row;
    align-items: center;
    gap: 1rem;
}

.upload-field--inline input {
    width: 5rem;
}

.upload-field label {
    font-size: 0.85rem;
    font-weight: 600;
    opacity: 0.9;
}

#upload-submit-btn {
    margin-top: 0.5rem;
    padding: 0.6rem 1.4rem;
    font-size: 1rem;
    cursor: pointer;
    border-radius: 4px;
    border: none;
    background: var(--accent-color, #4a90d9);
    color: #fff;
}

#upload-submit-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
}

.upload-status {
    margin-top: 1rem;
    padding: 0.6rem 0.8rem;
    border-radius: 4px;
    font-size: 0.9rem;
}

.upload-status--hidden  { display: none; }

.upload-status--running {
    background: var(--bg-secondary, #2a2a2a);
    border-left: 3px solid #f0a500;
}

.upload-status--done {
    background: var(--bg-secondary, #2a2a2a);
    border-left: 3px solid #4caf50;
}

.upload-status--error {
    background: var(--bg-secondary, #2a2a2a);
    border-left: 3px solid #e53935;
}
```

- [ ] **Step 2: Commit**

```bash
git add src/web/styles.css
git commit -m "feat: upload panel styles"
```

---

## Task 7: Update run.sh and CLAUDE.md

**Files:**
- Modify: `run.sh`
- Modify: `CLAUDE.md`

- [ ] **Step 1: Replace the entire content of `run.sh`**

```bash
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
```

- [ ] **Step 2: Update `CLAUDE.md` dependency line**

In `CLAUDE.md`, find:

```
**Dependencies:** `mdtraj scikit-learn numpy python-dotenv`
```

Replace with:

```
**Dependencies:** `mdtraj scikit-learn numpy python-dotenv fastapi uvicorn python-multipart`
```

- [ ] **Step 3: Update `CLAUDE.md` frontend-only run command**

In `CLAUDE.md`, find:

```
# Frontend only (after pca_data.json exists)
cd src/web && python -m http.server 8000
```

Replace with:

```
# Frontend only (after pca_data.json exists)
python src/web/server.py
```

- [ ] **Step 4: Make run.sh executable**

```bash
chmod +x run.sh
```

- [ ] **Step 5: Verify FastAPI is importable**

```bash
python -c "from src.web.server import app; print('server OK')"
```

Expected: `server OK`

- [ ] **Step 6: Commit**

```bash
git add run.sh CLAUDE.md
git commit -m "feat: switch to FastAPI/uvicorn server, make pre-run pipeline optional"
```

---

## Task 8: End-to-end smoke test

Verify the full stack: static serving, validation errors, and a mocked-pipeline success.

- [ ] **Step 1: Start the server in the background**

```bash
python src/web/server.py &
SERVER_PID=$!
sleep 2
```

- [ ] **Step 2: Verify index.html is served**

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:8000/
```

Expected: `200`

- [ ] **Step 3: Verify k validation returns 400**

```bash
curl -s -X POST http://localhost:8000/api/upload \
  -F "pdb_file=@/dev/null;filename=t.pdb" \
  -F "dcd_file=@/dev/null;filename=t.dcd" \
  -F "k_clusters=99" | python3 -m json.tool
```

Expected:
```json
{"error": "k_clusters must be between 2 and 10"}
```

- [ ] **Step 4: Verify missing-files returns 422**

```bash
curl -s -X POST http://localhost:8000/api/upload \
  -F "k_clusters=5" | python3 -m json.tool
```

Expected: JSON body with `"detail"` key (FastAPI 422 validation error).

- [ ] **Step 5: Stop the server**

```bash
kill $SERVER_PID
```

- [ ] **Step 6: Run all tests**

```bash
python -m pytest tests/ -v
```

Expected: 8 tests pass.

- [ ] **Step 7: Final commit**

```bash
git add .
git commit -m "chore: smoke-test confirms upload endpoint and static serving"
```

---

## Self-Review

### Spec coverage

| Requirement                         | Task          |
|-------------------------------------|---------------|
| Upload PDB file via UI              | Task 3, 1     |
| Upload DCD file via UI              | Task 3, 1     |
| Run K-means clustering after upload | Task 1 (server calls `KMeansStrategy` via existing pipeline) |
| Play animation after upload         | Task 5 (`onSuccess` calls `initVisualization`) |
| PCA + animation sync preserved      | No changes to `state.js`, `pca_graph.js`, `protein_viewer.js` |
| Validation (k range, missing files) | Task 1 (400 for bad k, 422 for missing files) + Task 2 (tests) |
| Error feedback in UI                | Task 3 (`_setStatus` shows server error message) |
| Pre-existing `.env` workflow kept   | Task 7 (`run.sh` runs pipeline only if `.env` exists) |

### Placeholder scan

No TBDs, no "add appropriate error handling" without code, no "similar to Task N" shortcuts. Every code block is complete and runnable.

### Type consistency

- `UploadPanel(containerId: string, onSuccess: async () => void)` — constructed in Task 3, used in Task 5.
- `tryFetchData()` returns `{ pcaData, proteinFrames, pdbText } | null` — both call sites in Task 5 match.
- `initVisualization(pcaData, proteinFrames, pdbText)` — signature matches both call sites in Task 5.
- `server.py` imports `PCAAnimationPipeline`, `MDTrajRepository`, `PCAStrategy`, `KMeansStrategy` — all exist at their import paths in the current codebase.
- `UploadPanel._setStatus(message, type)` uses `this.statusEl` set during `_render()` — consistent across all call sites in Task 3.
- Tests patch `src.web.server.PCAAnimationPipeline` — matches the import name in `server.py`.
