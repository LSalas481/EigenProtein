export class PCAGraph {
    constructor(containerId, data, stateManager, noteMapper, colorScale) {
        this.container = document.getElementById(containerId);
        this.data = data;
        this.state = stateManager;
        this.noteMapper = noteMapper;

        this.margin = {top: 20, right: 20, bottom: 40, left: 50};
        this.width = this.container.clientWidth - this.margin.left - this.margin.right;
        this.height = this.container.clientHeight - this.margin.top - this.margin.bottom;

        this.colorScale = colorScale;
        this.trailFill = 'black';
        this.trailStroke = 'white';

        this.init();
        this.state.subscribe(this.update.bind(this));
    }

    _buildTransitionMatrix() {
        const k = this.data.clusters.length;
        const counts = Array.from({length: k}, () => new Array(k).fill(0));
        const frames = this.data.frames;
        for (let i = 0; i < frames.length - 1; i++) {
            const from = frames[i].cluster;
            const to = frames[i + 1].cluster;
            if (from !== to) counts[from][to]++;
        }
        // Row-normalize to get conditional probabilities
        return counts.map(row => {
            const total = row.reduce((a, b) => a + b, 0);
            return total > 0 ? row.map(v => v / total) : row;
        });
    }

    init() {
        this.svg = d3.select(this.container).append("svg")
            .attr("width", this.width + this.margin.left + this.margin.right)
            .attr("height", this.height + this.margin.top + this.margin.bottom)
            .append("g")
            .attr("transform", `translate(${this.margin.left},${this.margin.top})`);

        // Arrowhead marker
        this.svg.append("defs").append("marker")
            .attr("id", "arrow")
            .attr("markerWidth", 8).attr("markerHeight", 6)
            .attr("refX", 8).attr("refY", 3)
            .attr("orient", "auto")
            .append("polygon")
            .attr("points", "0 0, 8 3, 0 6")
            .attr("fill", "#888");

        const pc1Extent = d3.extent(this.data.frames, d => d.pc1);
        const pc2Extent = d3.extent(this.data.frames, d => d.pc2);

        this.xScale = d3.scaleLinear().domain(pc1Extent).nice().range([0, this.width]);
        this.yScale = d3.scaleLinear().domain(pc2Extent).nice().range([this.height, 0]);

        this.svg.append("g")
            .attr("transform", `translate(0,${this.height})`)
            .call(d3.axisBottom(this.xScale));

        this.svg.append("g")
            .call(d3.axisLeft(this.yScale));

        this.svg.append("text")
            .attr("x", this.width / 2)
            .attr("y", this.height + this.margin.bottom - 5)
            .style("text-anchor", "middle")
            .text("PC1");

        this.svg.append("text")
            .attr("transform", "rotate(-90)")
            .attr("y", 0 - this.margin.left)
            .attr("x", 0 - (this.height / 2))
            .attr("dy", "1em")
            .style("text-anchor", "middle")
            .text("PC2");

        // Static background dots rendered to a Canvas overlay — avoids creating
        // thousands of SVG DOM nodes (1-2 s init cost) while keeping the SVG
        // layer for interactive elements (arrows, centroids, trail).
        const totalW   = this.width  + this.margin.left + this.margin.right;
        const totalH   = this.height + this.margin.top  + this.margin.bottom;
        const dpr      = window.devicePixelRatio || 1;
        const canvasEl = document.createElement('canvas');
        canvasEl.width  = totalW * dpr;
        canvasEl.height = totalH * dpr;
        canvasEl.style.cssText = `width:${totalW}px;height:${totalH}px;position:absolute;top:0;left:0;pointer-events:none`;
        this.container.style.position = 'relative';
        const svgEl = this.container.querySelector('svg');
        svgEl.style.cssText = 'position:absolute;top:0;left:0';
        this.container.insertBefore(canvasEl, svgEl);

        const ctx = canvasEl.getContext('2d');
        ctx.scale(dpr, dpr);
        ctx.save();
        ctx.translate(this.margin.left, this.margin.top);
        ctx.globalAlpha = 0.3;
        this.data.frames.forEach(d => {
            ctx.fillStyle = this.colorScale(d.cluster);
            ctx.beginPath();
            ctx.arc(this.xScale(d.pc1), this.yScale(d.pc2), 2, 0, Math.PI * 2);
            ctx.fill();
        });
        ctx.restore();

        this.drawTransitions();

        // Centroids with click handlers
        this.svg.append("g")
            .selectAll("path")
            .data(this.data.clusters)
            .enter()
            .append("path")
            .attr("d", d3.symbol().type(d3.symbolStar).size(250))
            .attr("class", "centroid")
            .style("fill", d => this.colorScale(d.id))
            .style("stroke", "black")
            .style("cursor", "pointer")
            .attr("transform", d => `translate(${this.xScale(d.centroid[0])},${this.yScale(d.centroid[1])})`)
            .on("click", (event, d) => {
                event.stopPropagation();
                const containerRect = this.container.getBoundingClientRect();
                const screenPos = {
                    x: event.clientX - containerRect.left,
                    y: event.clientY - containerRect.top,
                };
                this.noteMapper.createEditUI(d, screenPos);
            });

        this.trailGroup = this.svg.append("g");
        this.trailData = [];
    }

    drawTransitions() {
        const matrix = this._buildTransitionMatrix();
        const minProb = 0.05;

        const arrowData = [];
        this.data.clusters.forEach(from => {
            this.data.clusters.forEach(to => {
                const prob = matrix[from.id][to.id];
                if (prob >= minProb) {
                    arrowData.push({ from: from.id, to: to.id, prob });
                }
            });
        });

        const centroidPos = new Map(
            this.data.clusters.map(c => [c.id, {
                x: this.xScale(c.centroid[0]),
                y: this.yScale(c.centroid[1])
            }])
        );

        this.transitionGroup = this.svg.append("g");

        this.transitionArrows = this.transitionGroup.selectAll("path")
            .data(arrowData)
            .enter()
            .append("path")
            .attr("d", d => {
                const s = centroidPos.get(d.from);
                const t = centroidPos.get(d.to);
                const dx = t.x - s.x, dy = t.y - s.y;
                const len = Math.hypot(dx, dy) || 1;
                // Perpendicular offset to separate A→B from B→A arrows
                const bend = 25;
                const cx = (s.x + t.x) / 2 - (dy / len) * bend;
                const cy = (s.y + t.y) / 2 + (dx / len) * bend;
                // Shorten end so arrowhead lands before the centroid star
                const shrink = 12 / len;
                const ex = t.x - dx * shrink;
                const ey = t.y - dy * shrink;
                return `M ${s.x} ${s.y} Q ${cx} ${cy} ${ex} ${ey}`;
            })
            .attr("fill", "none")
            .attr("stroke", "#888")
            .attr("stroke-width", d => 1 + 4 * d.prob)
            .attr("marker-end", "url(#arrow)")
            .attr("opacity", 0.25);
    }

    update(state) {
        const maxDataIdx = this.data.frames.length - 1;
        const dataIdx = Math.min(state.currentFrame, maxDataIdx);

        const currentDataPoint = this.data.frames[dataIdx];
        if (!currentDataPoint) return;

        // Highlight arrows departing from the current cluster
        if (this.transitionArrows) {
            this.transitionArrows.attr("opacity", d =>
                d.from === currentDataPoint.cluster ? 0.85 : 0.15
            );
        }

        this.trailData.push(currentDataPoint);
        if (this.trailData.length > 20) {
            this.trailData.shift();
        }

        const trailSelection = this.trailGroup.selectAll("circle").data(this.trailData, d => d.idx);

        trailSelection.enter()
            .append("circle")
            .attr("cx", d => this.xScale(d.pc1))
            .attr("cy", d => this.yScale(d.pc2))
            .attr("r", 5)
            .style("fill", this.trailFill)
            .style("stroke", this.trailStroke)
            .style("stroke-width", 1.5)
            .merge(trailSelection)
            .style("opacity", (d, i) => (i + 1) / this.trailData.length);

        trailSelection.exit().remove();
    }

    setTheme(isDark) {
        this.trailFill = isDark ? 'white' : 'black';
        this.trailStroke = isDark ? 'black' : 'white';
        this.svg.selectAll('.centroid').style('stroke', isDark ? 'white' : 'black');
        const axisColor = isDark ? '#8b949e' : '#444444';
        this.svg.selectAll('text').style('fill', axisColor);
        this.svg.selectAll('.domain, .tick line').style('stroke', axisColor);
        const arrowColor = isDark ? '#6e7681' : '#888888';
        if (this.transitionGroup) {
            this.transitionGroup.selectAll('path').attr('stroke', arrowColor);
            this.svg.select('#arrow polygon').attr('fill', arrowColor);
        }
    }
}
