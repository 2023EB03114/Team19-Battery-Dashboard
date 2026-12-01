'use strict';
const samples = data[1];
const names = ['New battery','Monitor candidate','Deteriorated battery','Replacement rule test (simulated)'];
const find = id => document.getElementById(id);
function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text ?? '';
  return node;
}
function bars(target, max, series) {
  samples.forEach((sample, i) => {
    const row = element('div','chart-row');
    row.append(element('h3','',names[i]));
    series.forEach(([key, style, label, unit]) => {
      const value = Number(sample[key]);
      const line = element('div','bar-line');
      const track = element('span','track');
      const fill = element('span','fill ' + (style ?? sample.soh_band));
      fill.style.width = String(100 * value / max) + '%';
      track.setAttribute('aria-hidden','true');
      track.append(fill);
      line.append(track, element('span','bar-value',label(sample) + ' ' + value.toFixed(2) + unit));
      row.append(line);
    });
    find(target).append(row);
  });
}
bars('health-chart',130,[['predicted_soh_percent',null,s => s.soh_band,'%']]);
bars('runtime-chart',300,[
  ['formula_backup_time_min','formula-key',() => 'M4',' min'],
  ['ml_backup_time_min','forest-key',() => 'M6',' min']
]);
const monitor = samples[1];
const formulaNumerator = 60 * Number(monitor.predicted_capacity_ah) * Number(data[0][1].avg_voltage_v) * 0.90;
const x = watts => 56 + (watts - 1) * 70;
const y = minutes => 242 - minutes * .63;
const ns = 'http://www.w3.org/2000/svg';
function svg(tag, attributes = {}, text = '') {
  const node = document.createElementNS(ns,tag);
  for (const [key,value] of Object.entries(attributes)) node.setAttribute(key,value);
  node.textContent = text;
  return node;
}
const chart = svg('svg',{viewBox:'0 0 575 300',class:'diagram curve',role:'img','aria-label':'Formula runtime decreases from about 343 minutes at one watt to 43 minutes at eight watts.'});
for (const time of [0,100,200,300]) {
  chart.append(svg('line',{x1:56,x2:546,y1:y(time),y2:y(time),class:'gridline'}),svg('text',{x:48,y:y(time)+5,'text-anchor':'end'},time));
}
for(let watts=1;watts<=8;watts++) chart.append(svg('text',{x:x(watts),y:263,'text-anchor':'middle'},watts));
chart.append(svg('text',{x:56,y:17},'Runtime (min)'),svg('text',{x:300,y:290,'text-anchor':'middle'},'Load (W)'));
const path = Array.from({length:71},(_,i)=> {
  const watts=1+i/10;
  return x(watts)+','+y(formulaNumerator/watts);
}).join(' ');
const marker = svg('circle',{r:6,class:'curve-point'});
chart.append(svg('polyline',{points:path,class:'curve-path'}),marker);
find('curve').append(chart);
function renderLoad() {
  const watts=Number(find('load-slider').value);
  const time=formulaNumerator/watts;
  marker.setAttribute('cx',x(watts));
  marker.setAttribute('cy',y(time));
  find('load-result').textContent=watts.toFixed(2)+' W · '+time.toFixed(2)+' min (M4)';
}
find('load-slider').value = Number(data[0][1].load_power_w).toFixed(2);
find('load-slider').addEventListener('input',renderLoad);
renderLoad();
