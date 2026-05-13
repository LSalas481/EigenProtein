// A simple C Major scale across a few octaves for the user to select from.
const NOTE_SELECTION = [
    'C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3',
    'C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4',
    'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5',
];

export class NoteMapper {
    constructor(audioEngine, container) {
        this.audioEngine = audioEngine;
        this.container = container; // The main container to append the editor to
        this.noteAssignments = {};
        this.editor = null;

        this.loadAssignments();
    }

    loadAssignments() {
        const saved = localStorage.getItem('haPepNoteArrangement');
        if (saved) {
            this.noteAssignments = JSON.parse(saved);
        } else {
            // Create a default C-Major arpeggio arrangement if none is saved
            this.noteAssignments = {
                0: 'C4',
                1: 'E4',
                2: 'G4',
                3: 'C5',
                4: 'E5'
            };
        }
    }

    /** Drop note mappings for cluster ids that no longer exist after re-clustering. */
    syncClusterKeys(clusterIds) {
        const allowed = new Set((clusterIds || []).map(String));
        const next = {};
        for (const [k, v] of Object.entries(this.noteAssignments)) {
            if (allowed.has(k)) next[k] = v;
        }
        this.noteAssignments = next;
        this.saveAssignments();
    }

    /** Assign diatonic defaults for clusters that have no note after a re-run. */
    ensureDefaultNotesForClusters(clusterIds) {
        const defaults = [
            'C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4',
            'C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5',
        ];
        for (const id of (clusterIds || []).slice().sort((a, b) => a - b)) {
            const key = String(id);
            const cur = this.noteAssignments[key] ?? this.noteAssignments[id];
            if (cur == null || cur === '') {
                this.noteAssignments[key] = defaults[Number(id) % defaults.length];
            }
        }
        this.saveAssignments();
    }

    saveAssignments() {
        localStorage.setItem('haPepNoteArrangement', JSON.stringify(this.noteAssignments));
    }

    playNoteForCluster(clusterId, gainMultiplier = 1.0, duration = 0.4) {
        const noteName =
            this.noteAssignments[clusterId] ?? this.noteAssignments[String(clusterId)];
        if (noteName) {
            this.audioEngine.playNoteByName(noteName, gainMultiplier, duration);
        }
    }

    // --- UI Methods ---
    createEditUI(clusterData, screenPos) {
        // Remove any existing editor
        if (this.editor) {
            this.editor.remove();
        }

        const currentNote = this.noteAssignments[clusterData.id];

        const editorDiv = document.createElement('div');
        editorDiv.className = 'note-editor';
        // Position the editor near the click, but prevent it from going off-screen
        editorDiv.style.left = `${Math.min(screenPos.x, this.container.clientWidth - 150)}px`;
        editorDiv.style.top = `${Math.min(screenPos.y, this.container.clientHeight - 100)}px`;

        let optionsHtml = NOTE_SELECTION.map(note =>
            `<option value="${note}" ${note === currentNote ? 'selected' : ''}>${note}</option>`
        ).join('');

        editorDiv.innerHTML = `
            <label>Note for Cluster ${clusterData.id}</label>
            <select>
                <option value="">None</option>
                ${optionsHtml}
            </select>
        `;

        this.container.appendChild(editorDiv);
        this.editor = editorDiv;

        const select = editorDiv.querySelector('select');
        select.focus();

        // When a new note is chosen, update the assignment and close the editor
        select.addEventListener('change', (e) => {
            this.noteAssignments[clusterData.id] = e.target.value;
            this.saveAssignments();
            this.editor.remove();
            this.editor = null;
        });

        // Add a listener to close the editor if the user clicks away
        setTimeout(() => { // Use a timeout to prevent the same click that opened it from closing it
            const handleClickOutside = (e) => {
                if (this.editor && !this.editor.contains(e.target)) {
                    this.editor.remove();
                    this.editor = null;
                    document.removeEventListener('click', handleClickOutside);
                }
            };
            document.addEventListener('click', handleClickOutside);
        }, 50);
    }
}
