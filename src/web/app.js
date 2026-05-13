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
        const [pcaData, meta, binBuffer, pdbText] = await Promise.all([
            fetch('./data/pca_data.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
            fetch('./data/protein_frames_meta.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
            fetch('./data/protein_frames.bin').then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }),
            fetch('./data/protein_topology.pdb').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }),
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

    const colorScale    = d3.scaleOrdinal(d3.schemeCategory10);
    const stateManager  = new PlaybackManager(pcaData, noteMapper, audioEngine, rhythmEngine);
    activeStateManager  = stateManager;
    const graph         = new PCAGraph('pca-container', pcaData, stateManager, noteMapper, colorScale);
    const proteinViewer = new ProteinViewer('protein-container', proteinFrames, pdbText, stateManager, colorScale);
    const controls      = new Controls(stateManager, audioEngine, signal);

    initTheme(graph, proteinViewer, signal);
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
