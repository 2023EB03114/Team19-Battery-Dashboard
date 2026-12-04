'use strict';

(() => {
  const dataset = document.getElementById('holdout-dataset');
  const battery = document.getElementById('holdout-battery');
  const search = document.getElementById('holdout-record');
  const status = document.getElementById('holdout-status');
  const table = document.getElementById('holdout-rows');
  const download = document.getElementById('holdout-download');
  const caseButton = document.getElementById('holdout-nasa-case');
  const columns = ['record_id', 'battery_id', 'recorded_runtime_min', 'm4_runtime_min',
    'm6_runtime_min', 'm4_signed_error_min', 'm6_signed_error_min'];
  let datasets;
  let visibleRows = [];

  const target = document.getElementById('holdout-target');
  const targetStatus = document.getElementById('holdout-target-status');
  const targetTable = document.getElementById('holdout-target-table');
  const targetRows = document.getElementById('holdout-target-rows');
  const decisionRules = [
    ['M4 formula', row => row[3]],
    ['M6 Random Forest', row => row[4]],
    ['Lower of M4 and M6', row => Math.min(row[3], row[4])]
  ];

  function renderTargetAudit() {
    const threshold = target.valueAsNumber;
    const valid = Number.isFinite(threshold) && threshold >= 0;
    targetTable.hidden = !valid || !visibleRows.length;
    targetRows.replaceChildren();
    if (targetTable.hidden) {
      targetStatus.textContent = valid ? 'No matching records to evaluate.' : 'Enter a non-negative target in minutes.';
      return;
    }

    const observedMet = visibleRows.filter(row => row[2] >= threshold).length;
    targetStatus.textContent = observedMet + ' of ' + visibleRows.length
      + ' matching records met the ' + threshold + ' min target.';
    for (const [label, estimate] of decisionRules) {
      const counts = [0, 0, 0, 0];
      for (const row of visibleRows) {
        const predictedMet = estimate(row) >= threshold;
        const recordedMet = row[2] >= threshold;
        const index = 2 * Number(!predictedMet) + Number(!recordedMet);
        counts[index]++;
      }
      const tr = document.createElement('tr');
      const heading = document.createElement('th');
      heading.scope = 'row';
      heading.textContent = label;
      tr.append(heading);
      for (const count of counts) {
        const td = document.createElement('td');
        td.textContent = count;
        tr.append(td);
      }
      targetRows.append(tr);
    }
  }

  function renderErrorPlot() {
    const figure = document.getElementById('holdout-error-figure');
    const canvas = document.getElementById('holdout-error-plot');
    const context = canvas.getContext('2d');
    figure.hidden = !context || !visibleRows.length;
    if (figure.hidden) return;

    const left = 84;
    const right = canvas.width - 24;
    const top = 24;
    const bottom = canvas.height - 48;
    const zero = (top + bottom) / 2;
    let maxError = 1;
    const totals = [0, 0];
    for (const row of visibleRows) {
      maxError = Math.max(maxError, Math.abs(row[5]), Math.abs(row[6]));
      totals[0] += row[5];
      totals[1] += row[6];
    }
    const x = index => visibleRows.length === 1 ? (left + right) / 2
      : left + (right - left) * index / (visibleRows.length - 1);
    const y = error => zero - (zero - top) * (error / maxError);

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.font = '15px system-ui';
    for (const error of [maxError, maxError / 2, 0, -maxError / 2, -maxError]) {
      context.strokeStyle = error === 0 ? '#334155' : '#cbd5e1';
      context.beginPath();
      context.moveTo(left, y(error));
      context.lineTo(right, y(error));
      context.stroke();
      context.fillStyle = '#1e293b';
      context.textAlign = 'right';
      context.fillText(error.toFixed(2), left - 8, y(error) + 5);
    }
    context.textAlign = 'center';
    context.fillText('Matching records in export order', (left + right) / 2, canvas.height - 14);
    context.save();
    context.translate(18, zero);
    context.rotate(-Math.PI / 2);
    context.fillText('Signed error (min)', 0, 0);
    context.restore();
    visibleRows.forEach((row, index) => {
      context.fillStyle = '#155fad';
      context.beginPath();
      context.arc(x(index) - 2, y(row[5]), 2.5, 0, 2 * Math.PI);
      context.fill();
      context.fillStyle = '#b45309';
      context.fillRect(x(index), y(row[6]) - 2, 4, 4);
    });
    const signedMean = i => (totals[i] / visibleRows.length).toFixed(2);
    document.getElementById('holdout-error-text').textContent =
      visibleRows.length + ' plotted records. Mean signed error: M4 ' + signedMean(0)
      + ' min, M6 ' + signedMean(1) + ' min.';
  }

  function render() {
    const query = search.value.trim().toLowerCase();
    visibleRows = datasets[dataset.value].filter(row =>
      (!battery.value || row[1] === battery.value) && row[0].toLowerCase().includes(query)
    );
    const fragment = document.createDocumentFragment();
    for (const row of visibleRows.slice(0, 25)) {
      const tr = document.createElement('tr');
      for (const value of row) {
        const cell = document.createElement('td');
        cell.textContent = typeof value === 'number' ? value.toFixed(2) : value;
        tr.append(cell);
      }
      fragment.append(tr);
    }
    table.replaceChildren(fragment);
    download.disabled = !visibleRows.length;
    renderErrorPlot();
    renderTargetAudit();
    if (!visibleRows.length) {
      status.textContent = 'No records match these filters.';
      return;
    }
    const mae = index => (visibleRows.reduce((total, row) => total + Math.abs(row[index]), 0) / visibleRows.length).toFixed(2);
    status.textContent = 'Showing ' + Math.min(25, visibleRows.length) + ' of ' + visibleRows.length
      + ' matching records. Filtered MAE: M4 ' + mae(5) + ' min, M6 ' + mae(6) + ' min.';
  }

  function changeDataset() {
    const ids = [...new Set(datasets[dataset.value].map(row => row[1]))].sort();
    battery.replaceChildren(new Option('All batteries', ''), ...ids.map(id => new Option(id, id)));
    search.value = '';
    render();
  }

  fetch('heldout-runtime.json').then(response => {
    if (!response.ok) throw new Error('Held-out results unavailable');
    return response.json();
  }).then(data => {
    datasets = data;
    changeDataset();
    dataset.disabled = battery.disabled = search.disabled = caseButton.disabled = false;
    target.disabled = false;
    target.addEventListener('input', renderTargetAudit);
    dataset.addEventListener('change', changeDataset);
    battery.addEventListener('change', render);
    search.addEventListener('input', render);
    caseButton.addEventListener('click', () => {
      dataset.value = 'NASA';
      changeDataset();
      battery.value = 'B0007';
      search.value = 'NASA_B0007_0020';
      render();
    });
    download.addEventListener('click', () => {
      downloadCapstoneCsv('Team19_' + dataset.value + '_heldout_runtime.csv', ['dataset', ...columns],
        visibleRows.map(row => [dataset.value, ...row]));
    });
  }).catch(() => {
    status.textContent = 'Held-out results could not be loaded. Reload this page to try again.';
    targetStatus.textContent = 'Held-out results could not be loaded.';
  });
})();
