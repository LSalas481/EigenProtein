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
