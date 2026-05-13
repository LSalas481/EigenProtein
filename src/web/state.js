export class PlaybackManager {
    constructor(data, noteMapper, audioEngine, rhythmEngine = null) {
        this.frames = data.frames;
        this.totalFrames = this.frames.length;
        this.noteMapper = noteMapper;
        this.audioEngine = audioEngine;
        this.rhythmEngine = rhythmEngine;

        this.currentFrame = 0;
        this.tempo = 5;
        this.isPlaying = false;
        this.animationRef = null;
        this.listeners = [];

        // Centroid lookup + max distance for gain normalization
        this.centroids = new Map(data.clusters.map(c => [c.id, c.centroid]));
        this.maxCentroidDist = Math.max(...this.frames.map(f => {
            const c = this.centroids.get(f.cluster);
            return c ? Math.hypot(f.pc1 - c[0], f.pc2 - c[1]) : 0;
        }));

        // Angular velocity of trajectory direction: ω = |v × a| / |v|²
        // Peaks at conformational turning points; zero during straight-line traversal
        this.angularVelocity = this._computeAngularVelocity();
        this.curvaturePeaks = this._precomputePeaks(this.angularVelocity, 8);

        const sorted = this.angularVelocity.filter(v => v > 0).sort((a, b) => a - b);
        this.curvatureThreshold = sorted[Math.floor(sorted.length * 0.85)] ?? 0;
        this.maxAngularVelocity = sorted[sorted.length - 1] ?? 1;

        this.lastCurvatureNote = -100;
    }

    // ω_t = |v_x·a_y − v_y·a_x| / (|v|² + ε)
    // Uses central differences for v and a to minimise discretisation noise.
    _computeAngularVelocity() {
        const n = this.frames.length;
        const omega = new Float32Array(n);
        const eps = 1e-9;
        for (let t = 1; t < n - 1; t++) {
            const vx = (this.frames[t + 1].pc1 - this.frames[t - 1].pc1) / 2;
            const vy = (this.frames[t + 1].pc2 - this.frames[t - 1].pc2) / 2;
            const ax = this.frames[t + 1].pc1 - 2 * this.frames[t].pc1 + this.frames[t - 1].pc1;
            const ay = this.frames[t + 1].pc2 - 2 * this.frames[t].pc2 + this.frames[t - 1].pc2;
            omega[t] = Math.abs(vx * ay - vy * ax) / (vx * vx + vy * vy + eps);
        }
        return omega;
    }

    // Precompute strict local maxima over ±windowSize frames so animate() can check in O(1)
    _precomputePeaks(omega, windowSize) {
        const n = omega.length;
        const peaks = new Uint8Array(n);
        for (let t = windowSize; t < n - windowSize; t++) {
            let isPeak = true;
            for (let d = 1; d <= windowSize; d++) {
                if (omega[t - d] >= omega[t] || omega[t + d] >= omega[t]) {
                    isPeak = false;
                    break;
                }
            }
            peaks[t] = isPeak ? 1 : 0;
        }
        return peaks;
    }

    subscribe(callback) {
        this.listeners.push(callback);
    }

    notify() {
        const frame = this.frames[this.currentFrame];
        this.listeners.forEach(cb => cb({
            currentFrame: this.currentFrame,
            cluster: frame ? frame.cluster : null,
            isPlaying: this.isPlaying,
        }));
    }

    _playTransitionNote(frameIdx) {
        const frame = this.frames[frameIdx];
        const centroid = this.centroids.get(frame.cluster);
        const dist = centroid ? Math.hypot(frame.pc1 - centroid[0], frame.pc2 - centroid[1]) : 0;
        const gainMultiplier = 0.3 + 0.5 * (1 - Math.min(dist / (this.maxCentroidDist || 1), 1));
        const dssp = frame.dssp || { helix: 0.5 };
        const duration = 0.2 + 0.6 * dssp.helix;
        this.noteMapper.playNoteForCluster(frame.cluster, gainMultiplier, duration);
    }

    _playCurvatureNote(frameIdx) {
        const frame = this.frames[frameIdx];
        const omega = this.angularVelocity[frameIdx];
        const range = this.maxAngularVelocity - this.curvatureThreshold + 1e-9;
        const normalised = Math.min((omega - this.curvatureThreshold) / range, 1);
        // Softer and shorter than a full transition note
        const gainMultiplier = 0.2 + 0.35 * normalised;
        const dssp = frame.dssp || { helix: 0.3 };
        const duration = 0.12 + 0.25 * dssp.helix;
        this.noteMapper.playNoteForCluster(frame.cluster, gainMultiplier, duration);
    }

    setFrame(frame) {
        if (frame >= 0 && frame < this.totalFrames) {
            this.currentFrame = frame;
            this.notify();
        }
    }

    setTempo(tempo) {
        this.tempo = parseInt(tempo, 10);
    }

    togglePlay() {
        this.isPlaying = !this.isPlaying;
        if (this.isPlaying) {
            if (this.audioEngine.soundMode === 'arrangement') {
                if (this.rhythmEngine) {
                    this.rhythmEngine.start(this.frames[this.currentFrame].cluster);
                } else {
                    this._playTransitionNote(this.currentFrame);
                }
            }
            this.animate();
        } else {
            if (this.animationRef) cancelAnimationFrame(this.animationRef);
            if (this.rhythmEngine) this.rhythmEngine.stop();
        }
        this.notify();
    }

    animate() {
        if (!this.isPlaying) return;

        const oldFrame = this.currentFrame;
        this.currentFrame = (this.currentFrame + this.tempo) % this.totalFrames;

        if (this.audioEngine.soundMode === 'arrangement') {
            const oldCluster = this.frames[oldFrame].cluster;
            const newCluster = this.frames[this.currentFrame].cluster;

            if (oldCluster !== newCluster) {
                // Conformational state transition → swap rhythm pattern (or play transition note)
                if (this.rhythmEngine) {
                    this.rhythmEngine.changeCluster(newCluster);
                } else {
                    this._playTransitionNote(this.currentFrame);
                }
                this.lastCurvatureNote = this.currentFrame;
            } else if (
                this.curvaturePeaks[this.currentFrame] &&
                this.angularVelocity[this.currentFrame] > this.curvatureThreshold &&
                (this.currentFrame - this.lastCurvatureNote) > 25
            ) {
                // Intra-state turning point → soft ornament note
                this._playCurvatureNote(this.currentFrame);
                this.lastCurvatureNote = this.currentFrame;
            }
        }

        this.notify();
        this.animationRef = requestAnimationFrame(() => this.animate());
    }
}
