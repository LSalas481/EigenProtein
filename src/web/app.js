import { PlaybackManager } from './state.js?v=20260216';
import { PCAGraph }        from './pca_graph.js?v=20260216';
import { Controls }        from './controls.js?v=20260216';
import { AudioEngine }     from './audio.js?v=20260216';
import { NoteMapper }      from './note_mapper.js?v=20260216';
import { ProteinViewer }   from './protein_viewer.js?v=20260216';
import { initTheme }       from './theme.js?v=20260216';
import { RhythmEngine }    from './rhythm_engine.js?v=20260216';
import { UploadPanel }     from './upload.js?v=20260216';
import { RmsdTrack }       from './rmsd_track.js?v=20260216';

/** Enough distinct colors for k ≤ 10; explicit domain so cluster id i always maps to range[i]. */
function makeClusterColorScale(pcaData) {
    const ids = (pcaData.clusters || []).map((c) => c.id).sort((a, b) => a - b);
    const k = ids.length;
    if (k === 0) return d3.scaleOrdinal(d3.schemeCategory10);
    const palette = [...d3.schemeCategory10, ...d3.schemeSet3, ...d3.schemeDark2];
    const range = palette.slice(0, k);
    return d3.scaleOrdinal().domain(ids).range(range);
}

async function tryFetchData() {
    try {
        const bust = `?t=${Date.now()}`;
        const [pcaData, meta, binBuffer, pdbText] = await Promise.all([
            fetch(`./data/pca_data.json${bust}`, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
            fetch(`./data/protein_frames_meta.json${bust}`, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
            fetch(`./data/protein_frames.bin${bust}`, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }),
            fetch(`./data/protein_topology.pdb${bust}`, { cache: 'no-store' }).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }),
        ]);
        // Build zero-copy Float32Array views — no JSON.parse for the large coordinate data.
        const rawFloats       = new Float32Array(binBuffer);
        const nFloatsPerFrame = meta.n_atoms * 3;
        const proteinFrames   = {
            metadata: meta,
            frames: Array.from({ length: meta.downsampled_frames }, (_, i) =>
                rawFloats.subarray(i * nFloatsPerFrame, (i + 1) * nFloatsPerFrame)
            ),
        };
        return { pcaData, proteinFrames, pdbText };
    } catch {
        return null;
    }
}

function hideViz() {
    document.querySelector('main').style.display = 'none';
}

let activeStateManager = null;
let activeController   = null;

function teardownVisualization() {
    if (activeController) { activeController.abort(); activeController = null; }
    if (activeStateManager) {
        if (activeStateManager.isPlaying) activeStateManager.togglePlay();
        activeStateManager = null;
    }
    document.getElementById('pca-container').replaceChildren();
    document.getElementById('protein-container').replaceChildren();
    const rmsdRoot = document.getElementById('rmsd-track-root');
    if (rmsdRoot) rmsdRoot.replaceChildren();
    hideViz();
}

async function initVisualization(pcaData, proteinFrames, pdbText) {
    document.querySelector('main').style.display = '';

    const controller   = new AbortController();
    activeController   = controller;
    const { signal }   = controller;

    const audioEngine  = new AudioEngine();
    const noteMapper   = new NoteMapper(audioEngine, document.getElementById('pca-container'));
    const rhythmEngine = new RhythmEngine(audioEngine, noteMapper);

    const colorScale    = makeClusterColorScale(pcaData);
    const stateManager  = new PlaybackManager(pcaData, noteMapper, audioEngine, rhythmEngine);
    activeStateManager  = stateManager;
    const graph         = new PCAGraph('pca-container', pcaData, stateManager, noteMapper, colorScale);
    const proteinViewer = new ProteinViewer('protein-container', proteinFrames, pdbText, stateManager, colorScale);
    const rmsdTrack     = new RmsdTrack('rmsd-track-root', pcaData.frames, stateManager, colorScale, signal);
    const controls      = new Controls(stateManager, audioEngine, signal);

    const kIds = (pcaData.clusters || []).map((c) => c.id);
    noteMapper.syncClusterKeys(kIds);
    noteMapper.ensureDefaultNotesForClusters(kIds);

    initTheme(graph, proteinViewer, signal, rmsdTrack);
    stateManager.setFrame(0);

    console.log('PCA Animation initialized', pcaData.metadata);
}

let uploadPanel;

async function init() {
    hideViz();

    uploadPanel = new UploadPanel('upload-container', async () => {
        const data = await tryFetchData();
        if (!data) throw new Error('Could not load visualization data after upload');
        await initVisualization(data.pcaData, data.proteinFrames, data.pdbText);
    });

    uploadPanel.show();
}

document.addEventListener('DOMContentLoaded', () => {
    init();

    document.getElementById('load-sim-btn').addEventListener('click', () => {
        try { teardownVisualization(); } catch (e) { console.error('teardown error:', e); }
        uploadPanel.show();
    });
});
