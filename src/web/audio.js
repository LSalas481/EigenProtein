// Note names and their corresponding MIDI pitch numbers
const NOTE_MAP = {
    'C3': 48, 'D3': 50, 'E3': 52, 'F3': 53, 'G3': 55, 'A3': 57, 'B3': 59,
    'C4': 60, 'D4': 62, 'E4': 64, 'F4': 65, 'G4': 67, 'A4': 69, 'B4': 71,
    'C5': 72, 'D5': 74, 'E5': 76, 'F5': 77, 'G5': 79, 'A5': 81, 'B5': 83,
};

function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
}

export class AudioEngine {
    constructor() {
        this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        this.isSuspended = this.audioCtx.state === 'suspended';
        this.soundMode = 'none';
    }

    resume() {
        if (this.isSuspended && this.audioCtx.state === 'suspended') {
            this.audioCtx.resume();
            this.isSuspended = false;
        }
    }
    
    setSoundMode(mode) {
        this.soundMode = mode;
    }

    getFreqForNote(noteName) {
        const midi = NOTE_MAP[noteName];
        return midi !== undefined ? midiToFreq(midi) : null;
    }

    scheduleNote(freq, gainMultiplier, duration, startTime) {
        if (this.soundMode !== 'arrangement') return;
        const peakGain = 0.5 * Math.max(0.1, Math.min(1.0, gainMultiplier));

        const gain = this.audioCtx.createGain();
        gain.connect(this.audioCtx.destination);
        gain.gain.setValueAtTime(0, startTime);
        gain.gain.linearRampToValueAtTime(peakGain, startTime + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);

        const osc = this.audioCtx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, startTime);
        osc.connect(gain);
        osc.start(startTime);
        osc.stop(startTime + duration + 0.05);
    }

    playNoteByName(noteName, gainMultiplier = 1.0, duration = 0.4) {
        if (this.isSuspended || this.soundMode !== 'arrangement') return;
        const freq = this.getFreqForNote(noteName);
        if (!freq) return;
        this.scheduleNote(freq, gainMultiplier, duration, this.audioCtx.currentTime);
    }
}
