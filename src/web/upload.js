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

        const kField = document.createElement('div');
        kField.className = 'upload-field upload-field--inline';

        const kLabel = document.createElement('label');
        kLabel.htmlFor = 'k-input';
        kLabel.textContent = 'K-Means Clusters (2–10)';

        const kInput = document.createElement('input');
        kInput.type = 'number';
        kInput.id = 'k-input';
        kInput.min = '2';
        kInput.max = '10';
        kInput.value = '5';

        kField.appendChild(kLabel);
        kField.appendChild(kInput);
        form.appendChild(kField);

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

        try {
            const res  = await fetch('/api/upload', { method: 'POST', body: fd });
            const body = await res.json();
            if (!res.ok) throw new Error(body.error || 'Server error ' + res.status);
            this._setStatus('Done! Loading visualization…', 'done');
            this.hide();
            await this.onSuccess();
        } catch (err) {
            this._setStatus('Error: ' + err.message, 'error');
            this.submitBtn.disabled = false;
        }
    }

    _setStatus(message, type) {
        this.statusEl.textContent = message;
        this.statusEl.className = 'upload-status upload-status--' + type;
    }

    show() { this.container.style.display = ''; }
    hide() { this.container.style.display = 'none'; }
}
