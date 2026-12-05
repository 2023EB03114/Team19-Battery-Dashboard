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
  let orderedRows = [];
  let page = 0;
  const pageSize = 25;
  const sort = document.getElementById('holdout-sort');
  const previous = document.getElementById('holdout-previous');
  const next = document.getElementById('holdout-next');
  const pageStatus = document.getElementById('holdout-page');
  const errorColumns = {m4: 5, m6: 6};

  const view = document.getElementById('holdout-view');
  const capacityStatus = document.getElementById('holdout-capacity-status');
  const capacityColumns = ['record_id', 'battery_id', 'measured_capacity_ah', 'predicted_capacity_ah',
    'capacity_signed_error_ah', 'reference_soh_pct', 'predicted_soh_pct', 'soh_signed_error_pp'];
  let capacityData;

  function capacityRow([record, batteryId]) {
    const [actual, predicted, referenceSoh, predictedSoh] = capacityData[dataset.value][record];
    return [record, batteryId, actual, predicted, predicted - actual,
      referenceSoh, predictedSoh, predictedSoh - referenceSoh];
  }

  function renderCapacitySummary() {
    const showCapacity = view.value === 'capacity';
    capacityStatus.hidden = !showCapacity;
    if (!showCapacity) return;
    if (!visibleRows.length) {
      capacityStatus.textContent = 'No matching records.';
      return;
    }
    let capacityError = 0;
    let sohError = 0;
    for (const row of visibleRows) {
      const values = capacityRow(row);
      capacityError += Math.abs(values[4]);
      sohError += Math.abs(values[7]);
    }
    capacityStatus.textContent = 'Filtered MAE: capacity '
      + (capacityError / visibleRows.length).toFixed(4) + ' Ah, state of health '
      + (sohError / visibleRows.length).toFixed(3) + ' percentage points. Signed errors are predicted minus reference values.';
  }

  const target = document.getElementById('holdout-target');
  const targetStatus = document.getElementById('holdout-target-status');
  const targetTable = document.getElementById('holdout-target-table');
  const targetRows = document.getElementById('holdout-target-rows');
  const decisionRules = [
    ['M4 formula', row => row[3]],
    ['M6 Random Forest', row => row[4]],
    ['Lower of M4 and M6', row => Math.min(row[3], row[4])]
  ];

  const share = document.getElementById('holdout-share');
  const sharePanel = document.getElementById('holdout-share-panel');
  const shareUrl = document.getElementById('holdout-share-url');
  const shareStatus = document.getElementById('holdout-share-status');

  function updateShareControl() {
    sharePanel.hidden = true;
    share.disabled = !visibleRows.length || !Number.isFinite(target.valueAsNumber) || target.valueAsNumber < 0;
  }

  async function copyEvidenceLink() {
    const url = new URL(window.location.href);
    url.search = '';
    url.searchParams.set('dataset', dataset.value);
    if (battery.value) url.searchParams.set('battery', battery.value);
    if (search.value.trim()) url.searchParams.set('record', search.value.trim());
    url.searchParams.set('target', String(target.valueAsNumber));
    if (view.value === 'capacity') url.searchParams.set('view', 'capacity');
    if (Object.hasOwn(errorColumns, sort.value)) url.searchParams.set('sort', sort.value);
    url.hash = 'heldout-explorer';
    shareUrl.value = url.href;
    sharePanel.hidden = false;
    shareStatus.textContent = '';
    try {
      await navigator.clipboard.writeText(url.href);
      shareStatus.textContent = 'Evidence link copied.';
    } catch {
      shareUrl.focus();
      shareUrl.select();
      shareStatus.textContent = 'Copy the selected link to share this view.';
    }
  }

  function restoreEvidenceView() {
    const params = new URL(window.location.href).searchParams;
    const requestedDataset = params.get('dataset');
    const requestedSort = params.get('sort');
    if (Object.hasOwn(errorColumns, requestedSort)) sort.value = requestedSort;
    if (Object.hasOwn(datasets, requestedDataset)) dataset.value = requestedDataset;
    const ids = populateBatteries();
    const requestedBattery = params.get('battery');
    if (ids.includes(requestedBattery)) battery.value = requestedBattery;
    search.value = params.get('record') ?? '';
    const rawTarget = params.get('target');
    const requestedTarget = Number(rawTarget);
    if (rawTarget?.trim() && Number.isFinite(requestedTarget) && requestedTarget >= 0) {
      target.value = String(requestedTarget);
    }
    render();
  }

  function maeTableRow(label, values) {
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = label;
    row.append(heading);
    for (const value of values) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    return row;
  }

  function calculateMetrics(pairs) {
    const count = pairs.length;
    const mean = pairs.reduce((sum, [actual]) => sum + actual, 0) / count;
    let absolute = 0;
    let squared = 0;
    let relative = 0;
    let signed = 0;
    let variance = 0;
    let zeroReference = false;
    for (const [actual, predicted] of pairs) {
      const error = predicted - actual;
      absolute += Math.abs(error);
      squared += error ** 2;
      signed += error;
      variance += (actual - mean) ** 2;
      if (actual === 0) zeroReference = true;
      else relative += Math.abs(error / actual);
    }
    const hasVariation = count > 1 && pairs.some(([actual]) => actual !== pairs[0][0]);
    return [
      absolute / count, Math.sqrt(squared / count), zeroReference ? null : 100 * relative / count,
      signed / count, hasVariation ? 1 - squared / variance : null
    ];
  }

  function renderFilteredMetrics() {
    const details = document.getElementById('holdout-filtered-metrics');
    const rows = document.getElementById('holdout-filtered-metric-rows');
    const exportButton = document.getElementById('holdout-metrics-download');
    details.hidden = !visibleRows.length;
    exportButton.disabled = details.hidden;
    if (details.hidden) {
      rows.replaceChildren();
      exportButton.onclick = null;
      return;
    }

    const metrics = [
      ['M4 formula runtime', 'min', visibleRows.map(row => [row[2], row[3]])],
      ['M6 Random Forest runtime', 'min', visibleRows.map(row => [row[2], row[4]])]
    ];
    if (capacityData) {
      const values = visibleRows.map(row => capacityData[dataset.value][row[0]]);
      metrics.push(
        ['M5 capacity', 'Ah', values.map(row => [row[0], row[1]])],
        ['M5-derived state of health', 'pp', values.map(row => [row[2], row[3]])]
      );
    }
    const digits = {min: 3, Ah: 4, pp: 3};
    const results = metrics.map(([label, unit, pairs]) => [label, unit, calculateMetrics(pairs)]);
    rows.replaceChildren(...results.map(([label, unit, values]) => {
      const precision = [digits[unit], digits[unit], 2, digits[unit], 5];
      const cells = values.map((value, index) =>
        value === null || !Number.isFinite(value) ? 'N/A' : value.toFixed(precision[index])
      );
      return maeTableRow(label, [unit, ...cells]);
    }));
    const recordFilter = search.value.trim();
    exportButton.onclick = () => {
      const filters = [dataset.value, battery.value || 'All batteries',
        recordFilter ? 'Contains: ' + recordFilter : '', visibleRows.length];
      downloadCapstoneCsv('Team19_' + dataset.value + '_heldout_metrics.csv',
        ['dataset', 'battery_filter', 'record_filter', 'matching_records', 'model_and_target',
          'error_unit', 'mae', 'rmse', 'mape_percent', 'signed_bias', 'r_squared'],
        results.map(([label, unit, values]) => [
          ...filters, label, unit,
          ...values.map(value => value === null || !Number.isFinite(value) ? 'N/A' : value)
        ]));
    };
    document.getElementById('holdout-metric-count').textContent = dataset.value + ' · '
      + visibleRows.length.toLocaleString() + ' matching records'
      + (capacityData ? '.' : ' · capacity and SOH metrics appear when those records load.');
  }

  function renderBatteryMae() {
    const details = document.getElementById('holdout-battery-mae');
    const weightingRows = document.getElementById('holdout-weighting-rows');
    const batteryRows = document.getElementById('holdout-battery-mae-rows');
    details.hidden = !visibleRows.length;
    if (details.hidden) {
      weightingRows.replaceChildren();
      batteryRows.replaceChildren();
      return;
    }

    const groups = new Map();
    const total = {m4: 0, m6: 0};
    for (const row of visibleRows) {
      const batteryId = row[1];
      if (!groups.has(batteryId)) groups.set(batteryId, {records: 0, m4: 0, m6: 0});
      const group = groups.get(batteryId);
      const m4 = Math.abs(row[5]);
      const m6 = Math.abs(row[6]);
      group.records++;
      group.m4 += m4;
      group.m6 += m6;
      total.m4 += m4;
      total.m6 += m6;
    }
    const batteryMeans = {m4: 0, m6: 0};
    const rows = [...groups.keys()].sort().map(batteryId => {
      const {records, m4, m6} = groups.get(batteryId);
      batteryMeans.m4 += m4 / records;
      batteryMeans.m6 += m6 / records;
      return maeTableRow(batteryId, [records, (m4 / records).toFixed(3), (m6 / records).toFixed(3)]);
    });
    batteryRows.replaceChildren(...rows);
    weightingRows.replaceChildren(
      maeTableRow('Equal weight per record', [(total.m4 / visibleRows.length).toFixed(3), (total.m6 / visibleRows.length).toFixed(3)]),
      maeTableRow('Equal weight per battery', [(batteryMeans.m4 / groups.size).toFixed(3), (batteryMeans.m6 / groups.size).toFixed(3)])
    );
    document.getElementById('holdout-battery-count').textContent =
      visibleRows.length + ' matching records across ' + groups.size + ' battery ' + (groups.size === 1 ? 'group.' : 'groups.');
  }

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

  function renderRuntimeComparisonPlot() {
    const figure = document.getElementById('holdout-runtime-comparison');
    const canvas = document.getElementById('holdout-comparison-plot');
    const context = canvas.getContext('2d');
    figure.hidden = !context || !visibleRows.length;
    if (figure.hidden) return;

    const left = 78;
    const top = 22;
    const size = 344;
    const bottom = top + size;
    let maxRuntime = 1;
    for (const row of visibleRows) {
      maxRuntime = Math.max(maxRuntime, row[2], row[3], row[4]);
    }
    const unit = 10 ** Math.floor(Math.log10(maxRuntime));
    const axisMax = Math.ceil(maxRuntime * 1.05 / unit * 2) * unit / 2;
    const x = value => left + size * (value / axisMax);
    const y = value => bottom - size * (value / axisMax);

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.font = '15px system-ui';
    for (let i = 0; i <= 4; i++) {
      const value = axisMax * i / 4;
      context.strokeStyle = '#cbd5e1';
      context.beginPath();
      context.moveTo(x(value), top);
      context.lineTo(x(value), bottom);
      context.moveTo(left, y(value));
      context.lineTo(left + size, y(value));
      context.stroke();
      context.fillStyle = '#1e293b';
      context.textAlign = 'center';
      context.fillText(value.toLocaleString(undefined, {maximumFractionDigits: 2}), x(value), bottom + 20);
      context.textAlign = 'right';
      context.fillText(value.toLocaleString(undefined, {maximumFractionDigits: 2}), left - 8, y(value) + 5);
    }
    context.strokeStyle = '#334155';
    context.setLineDash([6, 4]);
    context.beginPath();
    context.moveTo(left, bottom);
    context.lineTo(left + size, top);
    context.stroke();
    context.setLineDash([]);
    context.textAlign = 'center';
    context.fillText('Recorded runtime (min)', left + size / 2, bottom + 46);
    context.save();
    context.translate(18, top + size / 2);
    context.rotate(-Math.PI / 2);
    context.fillText('Predicted runtime (min)', 0, 0);
    context.restore();

    context.globalAlpha = 0.7;
    for (const row of visibleRows) {
      context.fillStyle = '#155fad';
      context.beginPath();
      context.arc(x(row[2]), y(row[3]), 3, 0, 2 * Math.PI);
      context.fill();
      context.strokeStyle = '#b45309';
      context.strokeRect(x(row[2]) - 4, y(row[4]) - 4, 8, 8);
    }
    context.globalAlpha = 1;
    const summary = document.getElementById('holdout-comparison-text');
    if (visibleRows.length === 1) {
      const [id, , actual, m4, m6] = visibleRows[0];
      summary.textContent = id + ' · Recorded: ' + actual.toFixed(2) + ' min · M4: '
        + m4.toFixed(2) + ' min · M6: ' + m6.toFixed(2) + ' min.';
    } else {
      summary.textContent = visibleRows.length + ' matching records, with two predictions per record. Filter by record ID to isolate a discharge.';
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

  function renderPage() {
    const showCapacity = view.value === 'capacity';
    document.getElementById('holdout-runtime-head').hidden = showCapacity;
    document.getElementById('holdout-capacity-head').hidden = !showCapacity;
    const start = page * pageSize;
    const end = Math.min(start + pageSize, orderedRows.length);
    const fragment = document.createDocumentFragment();
    for (const record of orderedRows.slice(start, end)) {
      const row = showCapacity ? capacityRow(record) : record;
      const tr = document.createElement('tr');
      for (const [index, value] of row.entries()) {
        const cell = document.createElement('td');
        cell.textContent = typeof value === 'number' ? value.toFixed(showCapacity && index < 5 ? 4 : 2) : value;
        tr.append(cell);
      }
      fragment.append(tr);
    }
    table.replaceChildren(fragment);
    previous.disabled = page === 0;
    next.disabled = end >= orderedRows.length;
    pageStatus.textContent = orderedRows.length
      ? 'Rows ' + (start + 1) + '–' + end + ' of ' + orderedRows.length
      : 'No matching rows';
  }

  function sortMatchingRows() {
    const column = errorColumns[sort.value];
    orderedRows = column === undefined ? visibleRows : [...visibleRows].sort(
      (a, b) => Math.abs(b[column]) - Math.abs(a[column])
    );
    page = 0;
    renderPage();
  }

  function render() {
    const query = search.value.trim().toLowerCase();
    visibleRows = datasets[dataset.value].filter(row =>
      (!battery.value || row[1] === battery.value) && row[0].toLowerCase().includes(query)
    );
    sortMatchingRows();
    download.disabled = !visibleRows.length;
    updateShareControl();
    renderRuntimeComparisonPlot();
    renderErrorPlot();
    renderTargetAudit();
    renderBatteryMae();
    renderFilteredMetrics();
    renderCapacitySummary();
    if (!visibleRows.length) {
      status.textContent = 'No records match these filters.';
      return;
    }
    const mae = index => (visibleRows.reduce((total, row) => total + Math.abs(row[index]), 0) / visibleRows.length).toFixed(2);
    status.textContent = visibleRows.length + ' matching records. Filtered MAE: M4 ' + mae(5) + ' min, M6 ' + mae(6) + ' min.';
  }

  function populateBatteries() {
    const ids = [...new Set(datasets[dataset.value].map(row => row[1]))].sort();
    battery.replaceChildren(new Option('All batteries', ''), ...ids.map(id => new Option(id, id)));
    return ids;
  }

  function changeDataset() {
    populateBatteries();
    search.value = '';
    render();
  }

  fetch('heldout-runtime.json').then(response => {
    if (!response.ok) throw new Error('Held-out results unavailable');
    return response.json();
  }).then(data => {
    datasets = data;
    restoreEvidenceView();
    dataset.disabled = battery.disabled = search.disabled = caseButton.disabled = false;
    target.disabled = sort.disabled = false;
    sort.addEventListener('change', () => {
      sortMatchingRows();
      updateShareControl();
    });
    previous.addEventListener('click', () => {
      page--;
      renderPage();
    });
    next.addEventListener('click', () => {
      page++;
      renderPage();
    });
    target.addEventListener('input', () => {
      updateShareControl();
      renderTargetAudit();
    });
    share.addEventListener('click', copyEvidenceLink);
    view.addEventListener('change', () => {
      renderPage();
      renderCapacitySummary();
      updateShareControl();
    });
    fetch('heldout-capacity.json').then(response => {
      if (!response.ok) throw new Error('Capacity results unavailable');
      return response.json();
    }).then(data => {
      const aligned = Object.entries(datasets).every(([name, rows]) => rows.every(([record]) =>
        Array.isArray(data[name]?.[record]) && data[name][record].length === 4 && data[name][record].every(Number.isFinite)
      ));
      if (!aligned) throw new Error('Capacity results are not aligned');
      capacityData = data;
      renderFilteredMetrics();
      view.disabled = false;
      if (new URL(window.location.href).searchParams.get('view') === 'capacity') {
        view.value = 'capacity';
        renderPage();
        renderCapacitySummary();
      }
    }).catch(() => {
      capacityStatus.hidden = false;
      capacityStatus.textContent = 'Capacity and state-of-health records could not be loaded.';
    });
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
      const showCapacity = view.value === 'capacity';
      const suffix = showCapacity ? 'capacity_soh' : 'runtime';
      downloadCapstoneCsv('Team19_' + dataset.value + '_heldout_' + suffix + '.csv',
        ['dataset', ...(showCapacity ? capacityColumns : columns)],
        orderedRows.map(row => [dataset.value, ...(showCapacity ? capacityRow(row) : row)]));
    });
  }).catch(() => {
    status.textContent = 'Held-out results could not be loaded. Reload this page to try again.';
    targetStatus.textContent = 'Held-out results could not be loaded.';
  });
})();
