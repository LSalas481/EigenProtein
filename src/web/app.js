import { PlaybackManager } from './state.js';
import { PCAGraph } from './pca_graph.js';
import { Controls } from './controls.js';
import { AudioEngine } from './audio.js';
import { NoteMapper } from './note_mapper.js';
import { ProteinViewer } from './protein_viewer.js';
import { initTheme } from './theme.js';
import { RhythmEngine } from './rhythm_engine.js';

async function init() {
    try {
        const [pcaData, proteinFrames, pdbText] = await Promise.all([
            fetch('./data/pca_data.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
            fetch('./data/protein_frames.json').then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
            fetch('./data/protein_topology.pdb').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }),
        ]);

        const audioEngine = new AudioEngine();
        const noteMapper = new NoteMapper(audioEngine, document.getElementById('pca-container'));
        const rhythmEngine = new RhythmEngine(audioEngine, noteMapper);

        const stateManager = new PlaybackManager(pcaData, noteMapper, audioEngine, rhythmEngine);

        const graph = new PCAGraph('pca-container', pcaData, stateManager, noteMapper);
        const proteinViewer = new ProteinViewer('protein-container', proteinFrames, pdbText, stateManager);
        const controls = new Controls(stateManager, audioEngine);

        initTheme(graph, proteinViewer);

        stateManager.setFrame(0);

        console.log("HA-Pep-1 PCA Animation App Initialized", pcaData);
    } catch (err) {
        console.error("Failed to initialize app:", err);
    }
}

document.addEventListener("DOMContentLoaded", init);
