const LERP_FACTOR = 0.3;

export class ProteinViewer {
    constructor(containerId, proteinData, pdbString, stateManager, colorScale) {
        this.container = document.getElementById(containerId);
        this.proteinData = proteinData;
        this.atoms = null;
        this.currentPos = null;
        this.viewer = null;
        this.colorScale = colorScale;
        this.currentColor = null;

        if (proteinData.frames.length !== stateManager.totalFrames) {
            console.warn(
                `Frame count mismatch: protein=${proteinData.frames.length}, pca=${stateManager.totalFrames}`
            );
        }

        this.init(pdbString);
        stateManager.subscribe(this.update.bind(this));
    }

    init(pdbString) {
        this.viewer = $3Dmol.createViewer(this.container, {
            backgroundColor: 'white',
        });
        const model = this.viewer.addModel(pdbString, 'pdb');
        this.viewer.setStyle({}, { cartoon: { colorscheme: 'ssJmol' } });
        this.viewer.zoomTo();
        this.viewer.render();
        this.atoms = model.selectedAtoms({});

        // Seed current positions from the PDB so the first frame has no discontinuity
        this.currentPos = new Float32Array(this.atoms.length * 3);
        for (let i = 0; i < this.atoms.length; i++) {
            this.currentPos[i * 3]     = this.atoms[i].x;
            this.currentPos[i * 3 + 1] = this.atoms[i].y;
            this.currentPos[i * 3 + 2] = this.atoms[i].z;
        }
    }

    update(state) {
        const target = this.proteinData.frames[state.currentFrame];
        if (!target || !this.atoms) return;

        const n = Math.min(this.atoms.length, target.length / 3);
        for (let i = 0; i < n; i++) {
            const b = i * 3;
            this.currentPos[b]     += LERP_FACTOR * (target[b]     - this.currentPos[b]);
            this.currentPos[b + 1] += LERP_FACTOR * (target[b + 1] - this.currentPos[b + 1]);
            this.currentPos[b + 2] += LERP_FACTOR * (target[b + 2] - this.currentPos[b + 2]);
            this.atoms[i].x = this.currentPos[b];
            this.atoms[i].y = this.currentPos[b + 1];
            this.atoms[i].z = this.currentPos[b + 2];
        }
        // setStyle must precede render() every frame: 3Dmol caches the cartoon
        // spline mesh and only rebuilds it when setStyle is called, so render()
        // alone re-draws stale geometry and the protein appears frozen.
        const targetColor = this.colorScale(state.cluster);
        if (!this.currentColor) {
            this.currentColor = targetColor;
        } else {
            this.currentColor = d3.interpolateRgb(this.currentColor, targetColor)(LERP_FACTOR);
        }
        this.viewer.setStyle({}, { cartoon: { color: this.currentColor } });
        this.viewer.render();
    }

    setTheme(isDark) {
        this.viewer.setBackgroundColor(isDark ? '#0d1117' : '#ffffff');
        this.viewer.render();
    }
}
