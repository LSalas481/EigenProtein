export class UploadPanel {
    constructor(containerId, onSuccess) {
        this.container = document.getElementById(containerId);
        this.onSuccess = onSuccess;
        this.statusEl = null;
        this.submitBtn = null;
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
        input.required = true;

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

    _render() {
        const panel = document.createElement('div');
        panel.className = 'upload-panel';

        const title = document.createElement('h2');
        title.textContent = 'Load Trajectory';
        panel.appendChild(title);

        const hint = document.createElement('p');
        hint.className = 'upload-hint';
        hint.textContent = 'Upload a PDB topology file and a DCD trajectory file to begin.';
        panel.appendChild(hint);

        const form = document.createElement('form');
        form.id = 'upload-form';

        form.appendChild(this._makeFileField('pdb-input', 'PDB Topology File', '.pdb'));
        form.appendChild(this._makeFileField('dcd-input', 'DCD Trajectory File', '.dcd'));

        // Clustering type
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
                document.getElementById('k-label').textContent = clusterLabels[sel.value];
            });
            return sel;
        }));

        // k clusters — label text tracks clustering type selection
        const kField = this._makeInlineField('k-input', clusterLabels['kmeans'], (id) => {
            const input = document.createElement('input');
            input.type = 'number';
            input.id = id;
            input.min = '2';
            input.max = '10';
            input.value = '5';
            return input;
        });
        kField.querySelector('label').id = 'k-label';
        form.appendChild(kField);

        // Random state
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

        this.statusEl = document.createElement('div');
        this.statusEl.className = 'upload-status upload-status--hidden';
        panel.appendChild(this.statusEl);

        this.container.appendChild(panel);

        form.addEventListener('submit', e => this._handleSubmit(e));
    }

    async _handleSubmit(e) {
        e.preventDefault();

        const pdb = document.getElementById('pdb-input').files[0];
        const dcd = document.getElementById('dcd-input').files[0];
        const k   = document.getElementById('k-input').value;
        const clusteringType = document.getElementById('clustering-type').value;
        const randomState    = document.getElementById('random-state').value;

        if (!pdb || !dcd) {
            this._setStatus('Please select both a PDB and a DCD file.', 'error');
            return;
        }

        this.submitBtn.disabled = true;
        this._setStatus('Running pipeline — this may take several minutes…', 'running');

        const fd = new FormData();
        fd.append('pdb_file', pdb);
        fd.append('dcd_file', dcd);
        fd.append('k_clusters', k);
        fd.append('clustering_type', clusteringType);
        fd.append('random_state', randomState);

        try {
            const res  = await fetch('/api/upload', { method: 'POST', body: fd });
            const body = await res.json();
            if (!res.ok) throw new Error(body.error || 'Server error ' + res.status);
            // Server returns immediately with a job_id; poll for completion.
            await this._pollUntilDone(body.job_id);
            this._setStatus('Done! Loading visualization…', 'done');
            this.hide();
            await this.onSuccess();
        } catch (err) {
            this.show();
            this._setStatus('Error: ' + err.message, 'error');
        }
    }

    async _pollUntilDone(jobId) {
        while (true) {
            await new Promise(r => setTimeout(r, 2000));
            const r   = await fetch(`/api/status/${jobId}`);
            const job = await r.json();
            if (job.status === 'done')  return;
            if (job.status === 'error') throw new Error(job.error ?? 'Pipeline failed');
            this._setStatus(`Running: ${job.progress ?? '…'}`, 'running');
        }
    }

    _setStatus(message, type) {
        this.statusEl.textContent = message;
        this.statusEl.className = 'upload-status upload-status--' + type;
    }

    show() {
        this.container.style.display = '';
        this.submitBtn.disabled = false;
        this._setStatus('', 'hidden');
    }
    hide() { this.container.style.display = 'none'; }
}
