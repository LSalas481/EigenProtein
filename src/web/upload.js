export class UploadPanel {
    constructor(containerId, onSuccess) {
        this.container = document.getElementById(containerId);
        this.onSuccess = onSuccess;
        this.statusEl = null;
        this.submitBtn = null;
        this.dbBtn = null;
        this.dbChartEl = null;
        this._render();
    }

    _makeFileField(inputId, labelText, acceptExt) {
        const field = document.createElement('div');
        field.className = 'upload-field';

        const label = document.createElement('label');
        label.htmlFor = inputId;
        label.textContent = labelText;

        const input = document.createElement('input');
        input.type = 'file';
        input.id = inputId;
        input.accept = acceptExt;
        input.required = false;

        field.appendChild(label);
        field.appendChild(input);
        return field;
    }

    _makeInlineField(id, labelText, inputFn) {
        const field = document.createElement('div');
        field.className = 'upload-field upload-field--inline';

        const label = document.createElement('label');
        label.htmlFor = id;
        label.textContent = labelText;

        const input = inputFn(id);

        field.appendChild(label);
        field.appendChild(input);
        return field;
    }

    _renderDbChart(scores) {
        if (!this.dbChartEl || !scores?.length) return;
        this.dbChartEl.classList.remove('upload-status--hidden');
        this.dbChartEl.replaceChildren();

        const title = document.createElement('h3');
        title.className = 'db-score-chart-title';
        title.textContent = 'Davies–Bouldin index (lower is better)';
        this.dbChartEl.appendChild(title);

        const inner = document.createElement('div');
        inner.className = 'db-score-chart-inner';
        this.dbChartEl.appendChild(inner);

        const draw = () => {
            inner.replaceChildren();
            const host = this.dbChartEl.closest('.upload-panel') || this.container;
            const w = Math.max(400, Math.min(880, (host?.clientWidth || 520) - 32));
            const h = 220;
            const margin = { top: 18, right: 20, bottom: 44, left: 52 };

            const data = scores
                .map((d) => ({
                    k: Number(d.k),
                    db: Number(d.davies_bouldin),
                }))
                .filter((d) => Number.isFinite(d.k) && Number.isFinite(d.db))
                .sort((a, b) => a.k - b.k);

            if (!data.length) return;

            const dbVals = data.map((d) => d.db);
            let yMin = d3.min(dbVals);
            let yMax = d3.max(dbVals);
            const span = yMax - yMin;
            if (span === 0 || !Number.isFinite(span)) {
                const m = Math.abs(yMin) || 1;
                yMin -= 0.08 * m;
                yMax += 0.08 * m;
            } else {
                const pad = Math.max(span * 0.15, 1e-6);
                yMin -= pad;
                yMax += pad;
            }
            if (yMin < 0 && d3.min(dbVals) >= 0) yMin = 0;

            const strokeRaw = getComputedStyle(document.documentElement).getPropertyValue('--primary').trim();
            const stroke = strokeRaw && strokeRaw !== '' ? strokeRaw : '#007bff';

            const svg = d3
                .select(inner)
                .append('svg')
                .attr('width', w)
                .attr('height', h)
                .attr('viewBox', `0 0 ${w} ${h}`)
                .style('display', 'block')
                .style('max-width', '100%');

            const ks = data.map((d) => d.k);
            const x = d3
                .scalePoint()
                .domain(ks)
                .range([margin.left, w - margin.right])
                .padding(0.35);

            const y = d3
                .scaleLinear()
                .domain([yMin, yMax])
                .nice()
                .range([h - margin.bottom, margin.top]);

            const line = d3
                .line()
                .defined((d) => Number.isFinite(d.db))
                .x((d) => x(d.k))
                .y((d) => y(d.db));

            svg.append('g')
                .attr('class', 'db-score-grid')
                .attr('transform', `translate(${margin.left},0)`)
                .call(
                    d3
                        .axisLeft(y)
                        .ticks(5)
                        .tickSize(-(w - margin.left - margin.right))
                        .tickFormat(d3.format('.3f')),
                )
                .call((g) => g.select('.domain').remove())
                .call((g) => g.selectAll('.tick line').attr('stroke-opacity', 0.12));

            svg.append('g')
                .attr('transform', `translate(0,${h - margin.bottom})`)
                .call(d3.axisBottom(x).tickFormat(d3.format('d')))
                .call((g) => g.selectAll('text').attr('dy', '0.71em'));

            svg.append('text')
                .attr('x', w / 2)
                .attr('y', h - 8)
                .attr('text-anchor', 'middle')
                .style('font-size', '12px')
                .attr('fill', 'currentColor')
                .text('k (number of clusters)');

            svg.append('text')
                .attr('transform', 'rotate(-90)')
                .attr('y', 16)
                .attr('x', -(margin.top + (h - margin.top - margin.bottom) / 2))
                .attr('text-anchor', 'middle')
                .style('font-size', '12px')
                .attr('fill', 'currentColor')
                .text('Davies–Bouldin');

            svg.append('path')
                .datum(data)
                .attr('fill', 'none')
                .attr('stroke', stroke)
                .attr('stroke-width', 2.5)
                .attr('stroke-linecap', 'round')
                .attr('stroke-linejoin', 'round')
                .attr('d', line);

            svg.selectAll('circle.db-pt')
                .data(data)
                .join('circle')
                .attr('class', 'db-pt')
                .attr('cx', (d) => x(d.k))
                .attr('cy', (d) => y(d.db))
                .attr('r', 5)
                .attr('fill', stroke)
                .attr('stroke', '#fff')
                .attr('stroke-width', 1.2);

            svg.selectAll('text.db-val')
                .data(data)
                .join('text')
                .attr('class', 'db-val')
                .attr('x', (d) => x(d.k))
                .attr('y', (d) => y(d.db) - 10)
                .attr('text-anchor', 'middle')
                .style('font-size', '10px')
                .attr('fill', 'currentColor')
                .text((d) => d.db.toFixed(3));
        };

        requestAnimationFrame(() => requestAnimationFrame(draw));
    }

    _render() {
        const panel = document.createElement('div');
        panel.className = 'upload-panel upload-panel--wide';

        const title = document.createElement('h2');
        title.textContent = 'Load Trajectory';
        panel.appendChild(title);

        const hint = document.createElement('p');
        hint.className = 'upload-hint';
        hint.textContent =
            'Select PDB + DCD for a new run, or leave files empty after a successful load to reuse the last trajectory and only change clustering.';
        panel.appendChild(hint);

        const form = document.createElement('form');
        form.id = 'upload-form';
        form.setAttribute('novalidate', 'true');

        form.appendChild(this._makeFileField('pdb-input', 'PDB Topology File', '.pdb'));
        form.appendChild(this._makeFileField('dcd-input', 'DCD Trajectory File', '.dcd'));

        const clusterLabels = { kmeans: 'K-Means Clusters (2–10)', bisecting: 'Bisecting K-Means Clusters (2–10)' };

        form.appendChild(this._makeInlineField('clustering-type', 'Clustering Algorithm', (id) => {
            const sel = document.createElement('select');
            sel.id = id;
            [['kmeans', 'K-Means'], ['bisecting', 'Bisecting K-Means']].forEach(([val, txt]) => {
                const opt = document.createElement('option');
                opt.value = val;
                opt.textContent = txt;
                sel.appendChild(opt);
            });
            sel.addEventListener('change', () => {
                const lab = document.getElementById('k-label');
                if (lab) lab.textContent = clusterLabels[sel.value];
            });
            return sel;
        }));

        const kField = this._makeInlineField('k-input', clusterLabels.kmeans, (id) => {
            const input = document.createElement('input');
            input.type = 'number';
            input.id = id;
            input.min = '2';
            input.max = '10';
            input.value = '5';
            return input;
        });
        kField.querySelector('label').id = 'k-label';

        const kRow = document.createElement('div');
        kRow.className = 'upload-k-row';
        kRow.appendChild(kField);

        this.dbBtn = document.createElement('button');
        this.dbBtn.type = 'button';
        this.dbBtn.className = 'upload-secondary-btn';
        this.dbBtn.textContent = 'See DB Score';
        this.dbBtn.addEventListener('click', () => this._handleDbScore());
        kRow.appendChild(this.dbBtn);
        form.appendChild(kRow);

        const stdRow = document.createElement('div');
        stdRow.className = 'upload-field upload-standardize-row';
        const stdCb = document.createElement('input');
        stdCb.type = 'checkbox';
        stdCb.id = 'standardize-input';
        const stdLbl = document.createElement('label');
        stdLbl.htmlFor = 'standardize-input';
        stdLbl.className = 'upload-standardize-label';
        stdLbl.textContent =
            'Min–max scale backbone features per dimension ([0,1]) for clustering, PCA, and Davies–Bouldin (optional; RMSD always raw Å)';
        stdRow.appendChild(stdCb);
        stdRow.appendChild(stdLbl);
        form.appendChild(stdRow);

        form.appendChild(this._makeInlineField('random-state', 'Random State (blank = random)', (id) => {
            const input = document.createElement('input');
            input.type = 'number';
            input.id = id;
            input.min = '0';
            input.placeholder = 'random';
            input.style.width = '7rem';
            return input;
        }));

        this.submitBtn = document.createElement('button');
        this.submitBtn.type = 'submit';
        this.submitBtn.id = 'upload-submit-btn';
        this.submitBtn.textContent = 'Generate Simulation';
        form.appendChild(this.submitBtn);

        panel.appendChild(form);

        this.dbChartEl = document.createElement('div');
        this.dbChartEl.id = 'db-score-chart';
        this.dbChartEl.className = 'db-score-chart upload-status--hidden';
        this.dbChartEl.setAttribute('aria-label', 'Davies-Bouldin score plot');
        panel.appendChild(this.dbChartEl);

        this.statusEl = document.createElement('div');
        this.statusEl.className = 'upload-status upload-status--hidden';
        panel.appendChild(this.statusEl);

        this.container.appendChild(panel);

        form.addEventListener('submit', (e) => this._handleSubmit(e));
    }

    async _handleSubmit(e) {
        e.preventDefault();

        const pdb = document.getElementById('pdb-input')?.files[0];
        const dcd = document.getElementById('dcd-input')?.files[0];
        const k = document.getElementById('k-input').value;
        const clusteringType = document.getElementById('clustering-type').value;
        const randomState = document.getElementById('random-state').value;

        this.submitBtn.disabled = true;
        this._setStatus('Running pipeline — this may take several minutes…', 'running');

        const fd = new FormData();
        if (pdb && dcd) {
            fd.append('pdb_file', pdb);
            fd.append('dcd_file', dcd);
        }
        fd.append('k_clusters', k);
        fd.append('clustering_type', clusteringType);
        fd.append('random_state', randomState);
        fd.append('standardize', document.getElementById('standardize-input')?.checked ? 'true' : 'false');

        try {
            const res = await fetch('/api/upload', { method: 'POST', body: fd });
            const body = await res.json();
            if (!res.ok) throw new Error(body.error || 'Server error ' + res.status);
            await this._pollUntilDone(body.job_id);
            this._setStatus('Done! Loading visualization…', 'done');
            this.hide();
            await this.onSuccess();
        } catch (err) {
            this.show();
            this._setStatus('Error: ' + err.message, 'error');
        } finally {
            this.submitBtn.disabled = false;
        }
    }

    async _handleDbScore() {
        const pdb = document.getElementById('pdb-input')?.files[0];
        const dcd = document.getElementById('dcd-input')?.files[0];
        const clusteringType = document.getElementById('clustering-type').value;
        const randomState = document.getElementById('random-state').value;

        if (this.dbBtn) this.dbBtn.disabled = true;
        this._setStatus('Computing Davies–Bouldin scores for k = 2…10…', 'running');

        const fd = new FormData();
        if (pdb && dcd) {
            fd.append('pdb_file', pdb);
            fd.append('dcd_file', dcd);
        }
        fd.append('clustering_type', clusteringType);
        fd.append('random_state', randomState);
        fd.append('standardize', document.getElementById('standardize-input')?.checked ? 'true' : 'false');

        try {
            const res = await fetch('/api/db-scores', { method: 'POST', body: fd });
            const body = await res.json();
            if (!res.ok) throw new Error(body.error || 'Server error ' + res.status);
            const job = await this._pollUntilDoneWithScores(body.job_id);
            if (!job.scores) throw new Error('No scores in job response');
            this._renderDbChart(job.scores);
            this._setStatus('DB sweep complete.', 'done');
        } catch (err) {
            this._setStatus('Error: ' + err.message, 'error');
        } finally {
            if (this.dbBtn) this.dbBtn.disabled = false;
        }
    }

    async _pollUntilDone(jobId) {
        while (true) {
            await new Promise((r) => setTimeout(r, 2000));
            const r = await fetch(`/api/status/${jobId}`);
            const job = await r.json();
            if (job.status === 'done') return job;
            if (job.status === 'error') throw new Error(job.error ?? 'Pipeline failed');
            this._setStatus(`Running: ${job.progress ?? '…'}`, 'running');
        }
    }

    async _pollUntilDoneWithScores(jobId) {
        while (true) {
            await new Promise((r) => setTimeout(r, 1500));
            const r = await fetch(`/api/status/${jobId}`);
            const job = await r.json();
            if (job.status === 'done') return job;
            if (job.status === 'error') throw new Error(job.error ?? 'DB sweep failed');
            this._setStatus(`DB sweep: ${job.progress ?? '…'}`, 'running');
        }
    }

    _setStatus(message, type) {
        this.statusEl.textContent = message;
        this.statusEl.className = 'upload-status upload-status--' + type;
    }

    show() {
        this.container.style.display = '';
        if (this.submitBtn) this.submitBtn.disabled = false;
        this._setStatus('', 'hidden');
    }

    hide() {
        this.container.style.display = 'none';
    }
}
