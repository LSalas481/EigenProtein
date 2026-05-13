/**
 * RMSD vs frame index scrubber, colored by cluster (same ordinal scale as PCA / protein).
 * Y-axis uses padded data extent so small RMSD drift is visible (not squashed to a flat line).
 */
export class RmsdTrack {
    constructor(containerId, frames, stateManager, colorScale, signal) {
        this.outer = document.getElementById(containerId);
        if (!this.outer) {
            throw new Error(
                `RmsdTrack: missing #${containerId} — ensure index.html includes the RMSD scrubber container.`,
            );
        }
        this.frames = frames;
        this.state = stateManager;
        this.colorScale = colorScale;
        this.signal = signal;

        this.margin = { top: 10, right: 14, bottom: 34, left: 52 };
        this.svg = null;
        this.gInner = null;
        this.xScale = null;
        this.yScale = null;
        this.playhead = null;
        this.n = frames.length;

        this.points = frames.map((f, i) => ({
            i,
            rmsd: typeof f.rmsd === 'number' && Number.isFinite(f.rmsd) ? f.rmsd : 0,
            cluster: f.cluster,
        }));

        this._onStateBound = (s) => this._onState(s);
        this._buildBound = () => this._build();

        requestAnimationFrame(() => requestAnimationFrame(this._buildBound));
    }

    _measureWidth() {
        const controls = this.outer.closest('#controls-container');
        const r = this.outer.getBoundingClientRect();
        if (r.width > 48) return Math.floor(r.width - 4);
        const cr = controls?.getBoundingClientRect();
        if (cr && cr.width > 120) {
            return Math.max(260, Math.floor(cr.width - 220));
        }
        return 400;
    }

    _yDomainFromValues(vals) {
        const finite = vals.filter((v) => Number.isFinite(v));
        if (!finite.length) return [0, 1];
        let yMin = d3.min(finite);
        let yMax = d3.max(finite);
        const span = yMax - yMin;
        // Tight min–max padding so small RMSD variation stays visible (no d3.nice() widening).
        if (span === 0 || !Number.isFinite(span)) {
            const m = Math.abs(yMin) || 1e-6;
            yMin -= 0.02 * m;
            yMax += 0.02 * m;
        } else {
            const pad = Math.max(span * 0.03, 1e-9);
            yMin -= pad;
            yMax += pad;
        }
        if (yMin < 0 && d3.min(finite) >= 0) yMin = 0;
        return [yMin, yMax];
    }

    _build() {
        this.outer.replaceChildren();

        const widthPx = this._measureWidth();
        const heightPx = 130;
        const { top, right, bottom, left } = this.margin;
        const innerW = Math.max(120, widthPx - left - right);
        const innerH = Math.max(56, heightPx - top - bottom);

        const vals = this.points.map((p) => p.rmsd);
        const [y0, y1] = this._yDomainFromValues(vals);

        this.xScale = d3
            .scaleLinear()
            .domain([0, Math.max(1, this.n - 1)])
            .range([0, innerW]);

        this.yScale = d3.scaleLinear().domain([y0, y1]).range([innerH, 0]);

        const strokeRaw = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
        const playheadStroke = strokeRaw && strokeRaw !== '' ? strokeRaw : '#007bff';
        const isDarkTheme = document.documentElement.getAttribute('data-theme') === 'dark';
        const axisMuted = isDarkTheme ? '#6e7681' : '#888';

        this.svg = d3
            .select(this.outer)
            .append('svg')
            .attr('width', widthPx)
            .attr('height', heightPx)
            .attr('viewBox', `0 0 ${widthPx} ${heightPx}`)
            .style('display', 'block')
            .style('max-width', '100%');

        this.gInner = this.svg
            .append('g')
            .attr('transform', `translate(${left},${top})`);

        this.gInner
            .append('g')
            .attr('transform', `translate(0,${innerH})`)
            .call(d3.axisBottom(this.xScale).ticks(Math.min(10, this.n)).tickFormat(d3.format('d')));

        const ySpan = y1 - y0;
        const yFmt =
            ySpan > 0 && ySpan < 0.05 ? d3.format('.4f') : ySpan > 0 && ySpan < 1 ? d3.format('.3f') : d3.format('.2f');
        this.gInner.append('g').call(d3.axisLeft(this.yScale).ticks(5).tickFormat(yFmt));

        this.gInner
            .append('text')
            .attr('x', innerW / 2)
            .attr('y', innerH + 26)
            .attr('text-anchor', 'middle')
            .style('font-size', '11px')
            .attr('fill', 'currentColor')
            .text('Frame index (downsampled)');

        this.gInner
            .append('text')
            .attr('transform', 'rotate(-90)')
            .attr('y', -left + 14)
            .attr('x', -innerH / 2)
            .attr('text-anchor', 'middle')
            .style('font-size', '11px')
            .attr('fill', 'currentColor')
            .text('RMSD (Å)');

        this.gInner
            .append('path')
            .datum(this.points)
            .attr('fill', 'none')
            .attr('stroke', axisMuted)
            .attr('stroke-width', 1.25)
            .attr('stroke-opacity', 0.45)
            .attr(
                'd',
                d3
                    .line()
                    .defined((d) => Number.isFinite(d.rmsd))
                    .x((d) => this.xScale(d.i))
                    .y((d) => this.yScale(d.rmsd)),
            );

        this.gInner
            .selectAll('circle.rmsd-pt')
            .data(this.points)
            .join('circle')
            .attr('class', 'rmsd-pt')
            .attr('cx', (d) => this.xScale(d.i))
            .attr('cy', (d) => this.yScale(d.rmsd))
            .attr('r', 2.8)
            .attr('fill', (d) => this.colorScale(d.cluster))
            .attr('stroke', '#222')
            .attr('stroke-width', 0.35);

        this.playhead = this.gInner
            .append('line')
            .attr('stroke', playheadStroke)
            .attr('stroke-width', 2)
            .attr('y1', 0)
            .attr('y2', innerH);

        const overlay = this.gInner
            .append('rect')
            .attr('width', innerW)
            .attr('height', innerH)
            .attr('fill', 'transparent')
            .style('cursor', 'crosshair');

        const setFromEvent = (ev) => {
            const [mx] = d3.pointer(ev, this.gInner.node());
            const idx = Math.round(this.xScale.invert(mx));
            this.state.setFrame(Math.max(0, Math.min(this.n - 1, idx)));
        };

        overlay.on('click', setFromEvent);
        let dragging = false;
        overlay.on('mousedown', (ev) => {
            dragging = true;
            setFromEvent(ev);
        });
        overlay.on('mousemove', (ev) => {
            if (dragging) setFromEvent(ev);
        });
        overlay.on('mouseup', () => {
            dragging = false;
        });
        overlay.on('mouseleave', () => {
            dragging = false;
        });

        if (this.signal) {
            this.signal.addEventListener('abort', () => {
                dragging = false;
            });
        }

        this.state.subscribe(this._onStateBound);
        this._onState({ currentFrame: this.state.currentFrame });

        this.setTheme(isDarkTheme);
    }

    _onState(s) {
        if (!this.playhead || !this.xScale) return;
        const x = this.xScale(s.currentFrame);
        this.playhead.attr('x1', x).attr('x2', x);
    }

    setTheme(isDark) {
        if (!this.svg) return;
        const axisColor = isDark ? '#8b949e' : '#444444';
        this.svg.selectAll('text').style('fill', axisColor);
        this.svg.selectAll('.domain, .tick line').style('stroke', axisColor);
    }
}
