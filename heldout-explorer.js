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
  });
})();
