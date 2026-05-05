export class Controls {
    constructor(stateManager, audioEngine, signal) {
        this.state = stateManager;
        this.audioEngine = audioEngine;
        
        this.playBtn = document.getElementById("play-pause-btn");
        this.slider = document.getElementById("time-slider");
        this.frameDisplay = document.getElementById("frame-display");
        this.tempoSelect = document.getElementById("tempo-select");
        this.soundModeSelect = document.getElementById("sound-mode-select");
        
        this.slider.max = this.state.totalFrames - 1;
        
        this.bindEvents(signal);
        this.state.subscribe(this.update.bind(this));
    }

    bindEvents(signal) {
        this.playBtn.addEventListener("click", () => {
            this.audioEngine.resume();
            this.state.togglePlay();
        }, { signal });

        this.slider.addEventListener("input", (e) => {
            this.state.setFrame(parseInt(e.target.value, 10));
        }, { signal });

        this.tempoSelect.addEventListener("change", (e) => {
            this.state.setTempo(e.target.value);
        }, { signal });

        this.soundModeSelect.addEventListener("change", (e) => {
            this.audioEngine.setSoundMode(e.target.value);
        }, { signal });
    }

    update(state) {
        this.playBtn.textContent = state.isPlaying ? "Pause" : "Play";
        if (!state.isPlaying) {
            this.slider.value = state.currentFrame;
        } else {
            // Update slider smoothly during playback
            this.slider.value = state.currentFrame;
        }
        this.frameDisplay.textContent = state.currentFrame;
    }
}
