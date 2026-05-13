const BPM = 120;
const BEAT = 60 / BPM; // 0.5s per beat

// Five rhythmic figures — one per cluster.
// semis: semitone offset from the cluster's root note (all diatonic: 0,2,4,7 = P1 M2 M3 P5)
// dur:   note sound duration in seconds
// gap:   silence after the note before the next event
const PATTERNS = [
    // Cluster 0 — Whole-beat root: grounded, patient, like a bass note
    [
        { semis: 0, dur: BEAT * 0.92, gap: BEAT * 0.08 },
    ],

    // Cluster 1 — Eighth-note pair, root + 5th: open, walking
    [
        { semis: 0, dur: BEAT * 0.44, gap: BEAT * 0.06 },
        { semis: 7, dur: BEAT * 0.44, gap: BEAT * 0.06 },
    ],

    // Cluster 2 — Syncopated dotted-eighth + sixteenth, root + M3: jazz energy
    [
        { semis: 0, dur: BEAT * 0.34, gap: BEAT * 0.02 },
        { semis: 4, dur: BEAT * 0.12, gap: BEAT * 0.02 },
    ],

    // Cluster 3 — Triplet root/M3/P5: waltz, rolling
    [
        { semis: 0, dur: BEAT * 0.28, gap: BEAT * 0.05 },
        { semis: 4, dur: BEAT * 0.28, gap: BEAT * 0.05 },
        { semis: 7, dur: BEAT * 0.28, gap: BEAT * 0.05 },
    ],

    // Cluster 4 — Sixteenth-note run P1/M2/M3/P5: driving, energetic
    [
        { semis: 0, dur: BEAT * 0.20, gap: BEAT * 0.05 },
        { semis: 2, dur: BEAT * 0.20, gap: BEAT * 0.05 },
        { semis: 4, dur: BEAT * 0.20, gap: BEAT * 0.05 },
        { semis: 7, dur: BEAT * 0.20, gap: BEAT * 0.05 },
    ],

    // Clusters 5–9 — shorter motifs so every cluster id has its own pattern slot (k up to 10)
    [{ semis: 0, dur: BEAT * 0.5, gap: BEAT * 0.1 }],
    [
        { semis: 0, dur: BEAT * 0.35, gap: BEAT * 0.05 },
        { semis: 4, dur: BEAT * 0.35, gap: BEAT * 0.05 },
    ],
    [
        { semis: 0, dur: BEAT * 0.25, gap: BEAT * 0.04 },
        { semis: 7, dur: BEAT * 0.25, gap: BEAT * 0.04 },
    ],
    [{ semis: 0, dur: BEAT * 0.4, gap: BEAT * 0.08 }, { semis: 2, dur: BEAT * 0.35, gap: BEAT * 0.07 }],
    [
        { semis: 0, dur: BEAT * 0.22, gap: BEAT * 0.04 },
        { semis: 4, dur: BEAT * 0.22, gap: BEAT * 0.04 },
        { semis: 7, dur: BEAT * 0.22, gap: BEAT * 0.04 },
    ],
];

export class RhythmEngine {
    constructor(audioEngine, noteMapper) {
        this.audio = audioEngine;
        this.noteMapper = noteMapper;
        this.currentCluster = 0;
        this.nextNoteTime = 0;
        this.noteIdx = 0;
        this.timerId = null;
    }

    start(cluster) {
        this.currentCluster = cluster;
        this.nextNoteTime = this.audio.audioCtx.currentTime;
        this.noteIdx = 0;
        this._startTimer();
    }

    changeCluster(cluster) {
        // Keep the beat grid — only swap the pattern
        this.currentCluster = cluster;
    }

    stop() {
        if (this.timerId) {
            clearInterval(this.timerId);
            this.timerId = null;
        }
    }

    _startTimer() {
        this.stop();
        // setInterval gives tighter timing than rAF for audio scheduling
        this.timerId = setInterval(() => this._pump(), 25);
    }

    _pump() {
        const lookahead = 0.1; // schedule notes up to 100ms ahead
        while (this.nextNoteTime < this.audio.audioCtx.currentTime + lookahead) {
            this._scheduleNote(this.nextNoteTime);
            this._advance();
        }
    }

    _scheduleNote(time) {
        if (this.audio.soundMode !== 'arrangement') return;
        const pattern = PATTERNS[this.currentCluster % PATTERNS.length];
        const spec = pattern[this.noteIdx % pattern.length];
        const baseName = this.noteMapper.noteAssignments[this.currentCluster];
        if (!baseName) return;
        const baseFreq = this.audio.getFreqForNote(baseName);
        if (!baseFreq) return;
        const freq = baseFreq * Math.pow(2, spec.semis / 12);
        this.audio.scheduleNote(freq, 0.65, spec.dur, time);
    }

    _advance() {
        const pattern = PATTERNS[this.currentCluster % PATTERNS.length];
        const spec = pattern[this.noteIdx % pattern.length];
        this.nextNoteTime += spec.dur + spec.gap;
        this.noteIdx = (this.noteIdx + 1) % pattern.length;
    }
}
