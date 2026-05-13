export class Controls {
    constructor(stateManager, audioEngine, signal) {
        this.state = stateManager;
        this.audioEngine = audioEngine;

        this.playBtn = document.getElementById('play-pause-btn');
        this.frameDisplay = document.getElementById('frame-display');
        this.tempoSelect = document.getElementById('tempo-select');
        this.soundModeSelect = document.getElementById('sound-mode-select');
        /** @deprecated kept only if an old index.html still ships #time-slider */
        this._legacySlider = document.getElementById('time-slider');

        if (!this.playBtn || !this.frameDisplay || !this.tempoSelect || !this.soundModeSelect) {
            console.error('Controls: missing required DOM nodes in #controls-container');
        }

        this.bindEvents(signal);
        this.state.subscribe(this.update.bind(this));
    }

    bindEvents(signal) {
        this.playBtn?.addEventListener('click', () => {
            this.audioEngine.resume();
            this.state.togglePlay();
        }, { signal });

        this.tempoSelect?.addEventListener('change', (e) => {
            this.state.setTempo(e.target.value);
        }, { signal });

        this.soundModeSelect?.addEventListener('change', (e) => {
            this.audioEngine.setSoundMode(e.target.value);
        }, { signal });

        this._legacySlider?.addEventListener('input', (e) => {
            this.state.setFrame(parseInt(e.target.value, 10));
        }, { signal });
    }

    update(state) {
        if (this.playBtn) this.playBtn.textContent = state.isPlaying ? 'Pause' : 'Play';
        if (this.frameDisplay) this.frameDisplay.textContent = state.currentFrame;
        if (this._legacySlider) {
            this._legacySlider.max = String(this.state.totalFrames - 1);
            this._legacySlider.value = String(state.currentFrame);
        }
    }
}
