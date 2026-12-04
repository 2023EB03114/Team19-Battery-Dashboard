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
let requestId = 0;
let modelsPromise;
function loadExample(i) {
  el("min_voltage_v").setCustomValidity("");
  el('preset').value = String(i);
  for (const key of Object.keys(labels)) el(key).value = inputs[i][key];
  for (const [key, config] of Object.entries(settings)) el(key).value = config[3];
}
function invalidate() {
  requestId++;
  el('calculate').disabled = false;
  el('result').hidden = true;
  el('status').textContent = 'Inputs changed. Calculate to refresh the results.';
  el('min_voltage_v').setCustomValidity('');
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
  const values = Object.fromEntries(Array.from(new FormData(form), ([key,value]) => [key, Number(value)]));
  if (values.min_voltage_v > values.avg_voltage_v) {
    el('min_voltage_v').setCustomValidity('Minimum voltage must be at or below average voltage.');
    el('min_voltage_v').reportValidity();
    el('status').textContent = 'Check the minimum and average voltages.';
    return;
  }
  el('result').hidden = true;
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
form.requestSubmit();
