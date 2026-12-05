'use strict';
const [inputs, examples, limits] = data;
const el = id => document.getElementById(id);
const form = el('form');
const labels = {
  cycle_count:'Cycle count', temperature_c:'Temperature (°C)', discharge_current_a:'Discharge current (A)',
  avg_voltage_v:'Average voltage (V)', min_voltage_v:'Minimum voltage (V)',
  internal_resistance_ohm:'Internal resistance (Ω)', load_power_w:'Load power (W)', rated_capacity_ah:'Rated capacity (Ah)'
};
const settings = {
  efficiency:['Efficiency (fraction)', 0.01, 1, 0.90],
  requirement:['Required runtime (min)', 0, null, 45]
};
const names = ['New battery','Monitor candidate','Deteriorated battery','Replacement rule test (simulated)'];
const fixed = (x, places = 2) => Number(x).toFixed(places);
function healthBand(soh) {
  const band = soh >= 90 ? 'normal' : soh >= 80 ? 'monitor' : soh >= 65 ? 'inspect' : 'replace';
  return band;
}
function badge(node, band) {
  node.className = 'badge ' + band;
  node.textContent = band[0].toUpperCase() + band.slice(1);
}
function numberField(container, key, label, min, max, value) {
  const field = document.createElement('div');
  const caption = document.createElement('label');
  caption.htmlFor = key;
  caption.textContent = label;
  const input = document.createElement('input');
  Object.assign(input, {id:key, name:key, type:'number', required:true, step:key === 'cycle_count' ? '1' : 'any', min:String(min), value:String(value)});
  if (max !== null) input.max = String(max);
  field.append(caption, input);
  el(container).append(field);
}
Object.entries(labels).forEach(([key,label]) => numberField('fields', key, label, ...limits[key], inputs[1][key]));
Object.entries(settings).forEach(([key,args]) => numberField('settings', key, ...args));
examples.forEach((record, i) => {
  const option = new Option(names[i], String(i));
  el('preset').add(option);
  const row = el('cases').insertRow();
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.textContent = names[i];
  trigger.addEventListener('click', () => {
    loadExample(i);
    el('preset').focus();
    form.requestSubmit();
  });
  row.insertCell().append(trigger);
  const pill = document.createElement('span');
  badge(pill, healthBand(Number(record.predicted_soh_percent)));
  row.insertCell().append(pill);
  for (const [key, unit] of [
    ['predicted_soh_percent','%'],['predicted_capacity_ah',' Ah'],
    ['formula_backup_time_min',' min'],['ml_backup_time_min',' min']
  ]) row.insertCell().textContent = fixed(record[key], key === 'predicted_capacity_ah' ? 4 : 2) + unit;
});
const trainingRanges = {
  "cycle_count": [
    0.0,
    1000.0
  ],
  "temperature_c": [
    15.0,
    35.0
  ],
  "discharge_current_a": [
    0.25,
    4.0
  ],
  "avg_voltage_v": [
    3.3900355555555555,
    3.6892499500000002
  ],
  "min_voltage_v": [
    3.141458,
    3.6776748250000004
  ],
  "internal_resistance_ohm": [
    0.025,
    0.08575
  ],
  "load_power_w": [
    0.87363750625,
    14.434112
  ],
  "rated_capacity_ah": [
    0.74,
    5.0
  ]
};
let comparisonCurrent;
let comparisonPinned;
const compareMeasures = [
  ['Discharge current', 'discharge_current_a', ' A', 4],
  ['Load power', 'load_power_w', ' W', 4],
  ['Required runtime', 'requirement', ' min', 2],
  ['Predicted capacity', 'capacity', ' Ah', 4],
  ['State of health', 'soh', '%', 2, ' pp'],
  ['Formula runtime (M4)', 'formula', ' min', 2],
  ['Random Forest runtime (M6)', 'forest', ' min', 2],
  ['Runtime margin', 'margin', ' min', 2]
];

function showCoverage(values) {
  const rows = Object.entries(trainingRanges).map(([key, [low, high]]) => {
    const value = values[key];
    const outside = value < low || value > high;
    const tr = document.createElement('tr');
    for (const text of [labels[key], value, low + ' to ' + high, outside ? 'Outside observed range' : 'Within range']) {
      const td = document.createElement('td');
      td.textContent = text;
      tr.append(td);
    }
    return {tr, outside};
  });
  const outside = rows.filter(row => row.outside).length;
  el('coverage-rows').replaceChildren(...rows.map(row => row.tr));
  el('coverage-summary').textContent = outside
    ? 'Model coverage · ' + outside + ' of 8 inputs outside observed ranges'
    : 'Model coverage · Within observed individual input ranges';
  el('coverage-details').open = outside > 0;
}

function renderComparison() {
  el('pin-scenario').disabled = !comparisonCurrent;
  el('clear-scenario').disabled = !comparisonPinned;
  el('comparison-table').hidden = !comparisonPinned;
  el('comparison-status').textContent = comparisonPinned
    ? (comparisonCurrent ? 'Comparing the pinned and current predictions.' : 'Scenario A is pinned. Calculate Scenario B to compare.')
    : (comparisonCurrent ? 'Pin the current result to start a comparison.' : 'Calculate a prediction to pin it for comparison.');
  const rows = compareMeasures.map(([label, key, unit, digits, deltaUnit]) => {
    const tr = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = label;
    tr.append(heading);
    const a = comparisonPinned?.[key];
    const b = comparisonCurrent?.[key];
    const change = a === undefined || b === undefined ? undefined : b - a;
    const values = [a, b, change];
    values.forEach((value, index) => {
      const cell = document.createElement('td');
      cell.textContent = value === undefined ? '—' : fixed(value, digits) + (index === 2 && deltaUnit ? deltaUnit : unit);
      tr.append(cell);
    });
    return tr;
  });
  el('comparison-rows').replaceChildren(...rows);
}

el('pin-scenario').addEventListener('click', () => {
  comparisonPinned = comparisonCurrent;
  renderComparison();
});
el('clear-scenario').addEventListener('click', () => {
  comparisonPinned = undefined;
  renderComparison();
  if (comparisonCurrent) el('pin-scenario').focus();
});

let requestId = 0;
let modelsPromise;
function loadExample(i) {
  el("min_voltage_v").setCustomValidity("");
  el('preset').value = String(i);
  for (const key of Object.keys(labels)) el(key).value = inputs[i][key];
  for (const [key, config] of Object.entries(settings)) el(key).value = config[3];
}
function invalidate() {
  el('prediction-report').hidden = true;
  requestId++;
  el('calculate').disabled = false;
  el('result').hidden = true;
  comparisonCurrent = undefined;
  renderComparison();
  el('status').textContent = 'Inputs changed. Calculate to refresh the results.';
  el('min_voltage_v').setCustomValidity('');
}
const scenarioKeys = [...Object.keys(labels), ...Object.keys(settings)];

function restoreScenario() {
  const params = new URL(window.location.href).searchParams;
  if (!params.has('scenario')) return;
  const status = el('scenario-load-status');
  status.hidden = false;
  const rawValues = scenarioKeys.map(key => params.getAll(key));
  const complete = params.get('scenario') === '1' && rawValues.every(
    entries => entries.length === 1 && entries[0].trim() && Number.isFinite(Number(entries[0]))
  );
  if (complete) {
    scenarioKeys.forEach((key, index) => { el(key).value = String(Number(rawValues[index][0])); });
    if (form.checkValidity() && Number(el('min_voltage_v').value) <= Number(el('avg_voltage_v').value)) {
      el('preset').value = 'shared';
      status.textContent = 'Shared scenario loaded. The prediction uses the current dashboard models.';
      return;
    }
  }
  loadExample(1);
  status.textContent = 'This scenario link contains incomplete or invalid inputs. The Monitor example was loaded instead.';
}

async function copyScenario(values) {
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set('scenario', '1');
  for (const key of scenarioKeys) url.searchParams.set(key, String(values[key]));
  url.hash = 'predict';
  const field = el('scenario-share-url');
  const status = el('scenario-share-status');
  field.value = url.href;
  el('scenario-share-panel').hidden = false;
  status.textContent = '';
  try {
    await navigator.clipboard.writeText(url.href);
    status.textContent = 'Scenario link copied.';
  } catch {
    field.focus();
    field.select();
    status.textContent = 'Copy the selected link to share the scenario.';
  }
}

function getModels() {
  modelsPromise ??= fetch('models.json').then(response => {
    if (!response.ok) throw new Error('Model response failed');
    return response.json();
  }).catch(error => {
    modelsPromise = undefined;
    throw error;
  });
  return modelsPromise;
}
const verifyExamples = el('verify-examples');
verifyExamples.addEventListener('click', async () => {
  const status = el('verification-status');
  const table = el('verification-table');
  verifyExamples.disabled = true;
  table.hidden = true;
  status.textContent = 'Checking the four saved inputs…';
  try {
    const models = await getModels();
    const tolerance = 1e-6;
    const keys = ['predicted_capacity_ah', 'predicted_soh_percent', 'formula_backup_time_min', 'ml_backup_time_min'];
    let passed = 0;
    const rows = examples.map((example, index) => {
      const values = Object.fromEntries(Object.keys(labels).map(key => [key, Number(inputs[index][key])]));
      const predicted = predict(values, models, 0.90);
      const differences = keys.map((key, column) => Math.abs(predicted[column] - Number(example[key])));
      const matches = differences.every(value => Number.isFinite(value) && value <= tolerance);
      if (matches) passed++;
      const row = document.createElement('tr');
      const heading = document.createElement('th');
      heading.scope = 'row';
      heading.textContent = names[index];
      row.append(heading);
      const cells = differences.map(value => Number.isFinite(value) ? value.toExponential(3) : 'N/A');
      for (const text of [...cells, matches ? 'Pass' : 'Mismatch']) {
        const cell = document.createElement('td');
        cell.textContent = text;
        row.append(cell);
      }
      return row;
    });
    el('verification-rows').replaceChildren(...rows);
    table.hidden = false;
    status.textContent = passed + ' of ' + examples.length + ' examples matched within tolerance.';
  } catch {
    status.textContent = 'The check could not run. Reload the page and try again.';
  } finally {
    verifyExamples.disabled = false;
  }
});

function fillPrintTable(id, entries) {
  const rows = entries.map(([label, value]) => {
    const row = document.createElement('tr');
    const heading = document.createElement('th');
    heading.scope = 'row';
    heading.textContent = label;
    const cell = document.createElement('td');
    cell.textContent = value;
    row.append(heading, cell);
    return row;
  });
  el(id).replaceChildren(...rows);
}

el('prediction-print').addEventListener('click', () => window.print());

function showResults([capacity, soh, formula, forest], values) {
  const required = values.requirement;
  const band = healthBand(soh);
  badge(el('band'), band);
  el('health-box').className = 'health ' + band;
  el('soh').textContent = fixed(soh) + '%';
  el('capacity').textContent = fixed(capacity, 4) + ' Ah';
  el('formula').textContent = fixed(formula) + ' min';
  el('forest').textContent = fixed(forest) + ' min';
  const lower = Math.min(formula, forest);
  const margin = lower - required;
  el('lower').textContent = fixed(lower) + ' min';
  el('runtime').classList.toggle('short', margin < 0);
  el('verdict').textContent = margin >= 0 ? 'Runtime target met' : 'Runtime target not met';
  el('margin').textContent = fixed(Math.abs(margin)) + (margin >= 0 ? ' min of headroom' : ' min short') + ' against the ' + required + ' min requirement.';
  el('note').hidden = soh <= 100;
  el('note').textContent = 'The predicted capacity exceeds the entered rating. Check that the rated capacity matches the battery.';
  el('calculation-soh').textContent = fixed(capacity, 4) + ' Ah ÷ ' + values.rated_capacity_ah
    + ' Ah × 100 ≈ ' + fixed(soh) + '%.';
  el('calculation-formula').textContent = fixed(capacity, 4) + ' Ah × ' + values.avg_voltage_v
    + ' V × ' + values.efficiency + ' ÷ ' + values.load_power_w + ' W × 60 ≈ ' + fixed(formula) + ' min.';
  el('calculation-margin').textContent = fixed(lower) + ' min − ' + required
    + ' min ≈ ' + fixed(margin) + ' min.';
  el('prediction-download').onclick = () => {
    downloadCapstoneCsv('Team19_scenario_prediction.csv',
      ['result_type', ...Object.keys(values), 'predicted_capacity_ah', 'predicted_soh_percent',
        'health_band', 'm4_runtime_min', 'm6_runtime_min', 'lower_runtime_min', 'runtime_margin_min'],
      [['Scenario prediction', ...Object.values(values), capacity, soh, band, formula, forest, lower, margin]]);
  };
  el('scenario-share-panel').hidden = true;
  el('scenario-share').onclick = () => copyScenario(values);
  showCoverage(values);
  comparisonCurrent = {...values, capacity, soh, formula, forest, margin};
  renderComparison();
  fillPrintTable('print-inputs', [
    ...Object.entries(labels).map(([key, label]) => [label, values[key]]),
    ...Object.entries(settings).map(([key, [label]]) => [label, values[key]])
  ]);
  fillPrintTable('print-results', [
    ['Predicted capacity (M5)', el('capacity').textContent],
    ['Predicted SOH', el('soh').textContent],
    ['Health band', el('band').textContent],
    ['Formula runtime (M4)', el('formula').textContent],
    ['Random Forest runtime (M6)', el('forest').textContent],
    ['Lower runtime estimate', el('lower').textContent],
    ['Runtime target', el('verdict').textContent],
    ['Runtime margin', fixed(margin) + ' min']
  ]);
  el('prediction-report').hidden = false;
  el('result').hidden = false;
}
form.addEventListener('input', invalidate);
el('preset').addEventListener('change', event => {
  loadExample(Number(event.target.value));
  form.requestSubmit();
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  const id = ++requestId;
  el('prediction-report').hidden = true;
  const values = Object.fromEntries(Array.from(new FormData(form), ([key,value]) => [key, Number(value)]));
  if (values.min_voltage_v > values.avg_voltage_v) {
    el('min_voltage_v').setCustomValidity('Minimum voltage must be at or below average voltage.');
    el('min_voltage_v').reportValidity();
    el('status').textContent = 'Check the minimum and average voltages.';
    return;
  }
  el('result').hidden = true;
  comparisonCurrent = undefined;
  renderComparison();
  el('calculate').disabled = true;
  el('status').textContent = 'Calculating prediction…';
  try {
    const models = await getModels();
    if (id !== requestId) return;
    const prediction = predict(values, models, values.efficiency);
    if (!prediction.every(Number.isFinite)) throw new Error('Non-finite prediction');
    showResults(prediction, values);
    el('status').textContent = 'Prediction calculated.';
  } catch {
    if (id === requestId) el('status').textContent = 'Prediction unavailable. Serve this folder over HTTP and check that models.json is alongside index.html.';
  } finally {
    if (id === requestId) el('calculate').disabled = false;
  }
});

const walkthrough = {
  'demo-monitor': {},
  'demo-requirement': {requirement: 180},
  'demo-higher-load': {discharge_current_a: 0.80, load_power_w: 3.07}
};
for (const [id, changes] of Object.entries(walkthrough)) {
  el(id).addEventListener('click', () => {
    loadExample(1);
    for (const [key, value] of Object.entries(changes)) el(key).value = value;
    el('result-title').focus();
    form.requestSubmit();
  });
}

loadExample(1);
restoreScenario();
form.requestSubmit();
