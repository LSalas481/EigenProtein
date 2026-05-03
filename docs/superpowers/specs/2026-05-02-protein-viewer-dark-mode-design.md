# Protein Viewer + Dark Mode — Design Spec
_Date: 2026-05-02_

## Overview

Add a synchronized 3D protein viewer alongside the existing PCA scatter plot, and a manual dark/light mode toggle. The viewer shows the full non-solvent protein in cartoon/ribbon style and updates its conformation every animation frame in lockstep with the PCA playhead.

---

## Layout

60/40 horizontal split. PCA graph is the dominant left panel (60%), protein viewer is the secondary right panel (40%). A slim header bar sits above both panels and contains the app title and the dark mode toggle button (top-right, sun/moon icon). The existing controls strip (play, tempo, sound) remains below the panels unchanged.

```
┌─────────────────────────────────────────────────────┐
│  HA-Pep-1 PCA Sonification              [🌙 Dark]   │  ← header
├───────────────────────────────┬─────────────────────┤
│                               │                     │
│        PCA Scatter Plot       │   3D Protein View   │
│            (60%)              │       (40%)         │
│                               │                     │
├───────────────────────────────┴─────────────────────┤
│  ▶ Play   ●●●●● Tempo   🔇 Sound                    │  ← controls (unchanged)
└─────────────────────────────────────────────────────┘
```

---

## Backend

### Domain (`src/domain/interfaces.py`)

Add one method to `ITrajectoryRepository`:

```python
@abstractmethod
def load_protein_frames(self, dcd_path: str, pdb_path: str) -> tuple[np.ndarray, str]:
    """
    Returns:
        coords: np.ndarray of shape (n_frames, n_atoms, 3), unit Angstroms
        pdb_string: first-frame topology as PDB-format string
    """
```

### Infrastructure (`src/infrastructure/mdtraj_repo.py`)

Implement `load_protein_frames()` on `MDTrajRepository`:
- Load trajectory, strip solvent (same as `load_trajectory`)
- Superpose all frames to frame 0
- Multiply `traj.xyz` by 10 to convert nm → Å
- Serialize `traj[0]` to PDB string via `mdtraj.Trajectory.save_pdb` to a `StringIO` buffer
- Return `(traj.xyz * 10, pdb_string)`

### Application (`src/application/pca_workflow.py`)

`PCAAnimationPipeline.execute()` calls `repo.load_protein_frames()` and writes two additional files to the same output directory as `pca_data.json`:

**`protein_topology.pdb`** — first-frame PDB topology, written once. 3Dmol.js uses this to determine atom types, bonds, and secondary structure.

**`protein_frames.json`** — per-frame coordinates, downsampled with the same `downsample_factor = 2` as `pca_data.json`:

```json
{
  "metadata": {
    "n_atoms": 150,
    "n_frames": 6900,
    "downsampled_frames": 3450,
    "downsample_factor": 2,
    "unit": "angstrom"
  },
  "frames": [
    [x1, y1, z1, x2, y2, z2, ...],
    [...]
  ]
}
```

Flat arrays per frame (not nested `{x,y,z}` objects) minimize JSON size and allow O(1) frame indexing in JS via `data.frames[frameIdx]`.

---

## Frontend

### New file: `src/web/protein_viewer.js`

`ProteinViewer` class following the same subscriber pattern as `PCAGraph`:

```
ProteinViewer
  constructor(containerId, proteinData, pdbString, stateManager)
    → fetches nothing; receives pre-loaded data
    → calls init(pdbString), subscribes to stateManager

  init(pdbString)
    → creates $3Dmol viewer in container with transparent background
    → addModel(pdbString, 'pdb')
    → setStyle({}, {cartoon: {colorscheme: 'ssJmol'}})
      (ssJmol colours helices red, sheets yellow, coil white — standard)
    → zoomTo(), render()

  update(state)
    → reads proteinData.frames[state.currentFrame]
    → converts flat [x,y,z,...] to [{x,y,z}, ...]
    → model.setCoordinates(coords), viewer.render()

  setTheme(isDark)
    → viewer.setBackgroundColor(isDark ? '#0d1117' : '#ffffff')
    → viewer.render()
```

### Modified: `src/web/app.js`

Fetch all three data files in parallel:

```js
const [pcaData, proteinFrames, pdbText] = await Promise.all([
    fetch('./data/pca_data.json').then(r => r.json()),
    fetch('./data/protein_frames.json').then(r => r.json()),
    fetch('./data/protein_topology.pdb').then(r => r.text()),
]);
```

Instantiate `ProteinViewer(containerId, proteinFrames, pdbText, stateManager)` after `PCAGraph` and `Controls`. Export `graph` and `proteinViewer` references so `theme.js` can call `setTheme()` on both when the toggle fires.

### Modified: `src/web/index.html`

1. Add 3Dmol.js CDN in `<head>`:
   ```html
   <script src="https://3dmol.csb.pitt.edu/build/3Dmol-min.js"></script>
   ```
2. Add `<header>` bar with title and toggle button.
3. Wrap existing `#pca-container` and new `#protein-container` in a `.panels` flex row.

### Modified: `src/web/styles.css`

Replace all hardcoded colors with CSS custom properties. Light mode is the default:

```css
:root {
  --bg:          #ffffff;
  --surface:     #f5f5f5;
  --text:        #111111;
  --subtext:     #555555;
  --axis:        #444444;
  --border:      #dddddd;
  --header-bg:   #f0f0f0;
}

[data-theme="dark"] {
  --bg:          #0d1117;
  --surface:     #161b22;
  --text:        #e6edf3;
  --subtext:     #8b949e;
  --axis:        #8b949e;
  --border:      #30363d;
  --header-bg:   #161b22;
}
```

D3 axis tick labels and SVG text elements use `fill: var(--axis)`. On theme change, `PCAGraph.setTheme(isDark)` re-selects axis elements and updates their fill.

### New file: `src/web/theme.js`

Handles toggle state, `localStorage` persistence, and notifying components. Imported by `app.js`.

```js
const saved = localStorage.getItem('theme') ?? 'light';
document.documentElement.setAttribute('data-theme', saved);

toggleBtn.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('theme', next);
    toggleBtn.textContent = next === 'dark' ? '☀️ Light' : '🌙 Dark';
    graph.setTheme(next === 'dark');
    proteinViewer.setTheme(next === 'dark');
});
```

---

## Files Changed

| File | Change |
|------|--------|
| `src/domain/interfaces.py` | Add `load_protein_frames()` to `ITrajectoryRepository` |
| `src/infrastructure/mdtraj_repo.py` | Implement `load_protein_frames()` |
| `src/application/pca_workflow.py` | Export `protein_topology.pdb` + `protein_frames.json` |
| `src/web/index.html` | Header bar, 3Dmol.js CDN, `.panels` flex layout |
| `src/web/app.js` | Parallel fetches, wire `ProteinViewer` |
| `src/web/styles.css` | CSS custom properties, dark mode, layout |
| `src/web/pca_graph.js` | Add `setTheme(isDark)` method |
| `src/web/protein_viewer.js` | New file — `ProteinViewer` class |
| `src/web/theme.js` | New file — toggle logic, localStorage, component callbacks |
| `src/web/data/protein_topology.pdb` | Generated by pipeline |
| `src/web/data/protein_frames.json` | Generated by pipeline |

---

## Out of Scope

- Sidechain visibility toggle (cartoon style only)
- Zoom/rotation controls on the protein viewer (3Dmol.js built-in mouse controls are sufficient)
- Secondary-structure labeling in the viewer
