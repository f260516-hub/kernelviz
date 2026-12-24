import { ALGORITHMS } from './sched.js';
import { PAGING, findBeladyAnomaly } from './memory.js';
import { DISK, diskSchedule } from './disk.js';
import { isSafe, request } from './banker.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); Object.assign(e, props); for (const k of kids) e.append(k); return e; };
const COLORS = ['#2563eb', '#db2777', '#16a34a', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#dc2626', '#4f46e5', '#059669'];
const fmt = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(2));

// Tabs
for (const b of document.querySelectorAll('[role=tab]')) b.onclick = () => {
  for (const o of document.querySelectorAll('[role=tab]')) o.setAttribute('aria-selected', String(o === b));
  for (const t of document.querySelectorAll('.tab')) t.hidden = t.id !== `tab-${b.dataset.tab}`;
};

function bars(container, rows, unit = '') {
  container.replaceChildren();
  const max = Math.max(...rows.map((r) => r.value), 1e-9), min = Math.min(...rows.map((r) => r.value));
  const box = el('div', { className: 'bars' });
  for (const r of rows) {
    const bar = el('div', { className: r.value === min ? 'best' : '' }, el('span', { textContent: r.label }), el('span', {}, el('i', { style: `width:${Math.max(2, (r.value / max) * 100)}%` })), el('span', { textContent: fmt(r.value) + unit }));
    box.appendChild(bar);
  }
  container.appendChild(box);
}

// ---------- CPU ----------
let procs = [{ id: 'P1', arrival: 0, burst: 8, priority: 3 }, { id: 'P2', arrival: 1, burst: 4, priority: 1 }, { id: 'P3', arrival: 2, burst: 9, priority: 4 }, { id: 'P4', arrival: 3, burst: 5, priority: 2 }];
for (const [k, a] of Object.entries(ALGORITHMS)) $('cpu-alg').appendChild(el('option', { value: k, textContent: a.name }));
$('cpu-alg').value = 'srtf';

function renderProcs() {
  const tb = $('procs'); tb.replaceChildren();
  procs.forEach((p, i) => {
    const tr = el('tr');
    for (const f of ['id', 'arrival', 'burst', 'priority']) {
      const inp = el('input', { value: p[f], type: f === 'id' ? 'text' : 'number', min: f === 'burst' ? 1 : 0 });
      inp.oninput = () => { p[f] = f === 'id' ? inp.value || `P${i + 1}` : Math.max(f === 'burst' ? 1 : 0, Number(inp.value) || 0); runCPU(); };
      tr.appendChild(el('td', {}, inp));
    }
    const del = el('button', { textContent: '×', title: 'Remove' }); del.onclick = () => { procs.splice(i, 1); renderProcs(); runCPU(); };
    tr.appendChild(el('td', {}, del));
    tb.appendChild(tr);
  });
}

function runCPU() {
  if (!procs.length) return;
  const opts = { quantum: Number($('cpu-q').value) || 1, switchCost: Number($('cpu-cs').value) || 0, aging: Number($('cpu-aging').value) || 0 };
  const r = ALGORITHMS[$('cpu-alg').value].run(procs, opts);
  const g = $('gantt'); g.replaceChildren();
  const scale = Math.max(14, Math.min(40, 700 / r.makespan));
  const colorOf = (id) => COLORS[procs.findIndex((p) => p.id === id) % COLORS.length];
  for (const s of r.timeline) {
    const d = el('div', { className: 'slice' + (s.id === 'idle' ? ' idle' : s.id === 'cs' ? ' cs' : ''), textContent: s.id === 'cs' ? '⇄' : s.id === 'idle' ? '' : s.id });
    d.style.width = `${(s.end - s.start) * scale}px`;
    if (s.id !== 'idle' && s.id !== 'cs') d.style.background = colorOf(s.id);
    d.appendChild(el('small', { textContent: s.start }));
    g.appendChild(d);
  }
  g.appendChild(el('div', { className: 'slice', style: 'width:1px' }, el('small', { textContent: r.makespan })));
  const t = el('table');
  t.appendChild(el('thead', {}, el('tr', {}, ...['Process', 'Finish', 'Turnaround', 'Waiting', 'Response'].map((h) => el('th', { textContent: h })))));
  const tb = el('tbody');
  for (const p of r.perProcess) tb.appendChild(el('tr', {}, ...[p.id, p.finish, p.turnaround, p.waiting, p.response].map((v) => el('td', { textContent: v }))));
  tb.appendChild(el('tr', {}, el('td', { innerHTML: '<b>Average</b>' }), el('td'), ...[r.avgTurnaround, r.avgWaiting, r.avgResponse].map((v) => el('td', { textContent: fmt(v) }))));
  t.appendChild(tb);
  const m = $('cpu-metrics'); m.replaceChildren(t, el('p', { className: 'muted small', textContent: `CPU utilisation ${Math.round(r.utilization * 100)}%, throughput ${r.throughput.toFixed(3)} jobs per tick, ${r.contextSwitches} context switches.` }));
  bars($('cpu-compare'), Object.entries(ALGORITHMS).map(([k, a]) => ({ label: a.name, value: a.run(procs, opts).avgWaiting })), ' wait');
}

$('add-proc').onclick = () => { procs.push({ id: `P${procs.length + 1}`, arrival: procs.length, burst: 3, priority: 2 }); renderProcs(); runCPU(); };
$('rand-proc').onclick = () => {
  procs = Array.from({ length: 5 }, (_, i) => ({ id: `P${i + 1}`, arrival: Math.floor(Math.random() * 8), burst: 1 + Math.floor(Math.random() * 9), priority: 1 + Math.floor(Math.random() * 5) }));
  renderProcs(); runCPU();
};
for (const id of ['cpu-alg', 'cpu-q', 'cpu-cs', 'cpu-aging']) $(id).oninput = runCPU;

// ---------- Memory ----------
for (const [k, a] of Object.entries(PAGING)) $('mem-alg').appendChild(el('option', { value: k, textContent: a.name }));
function runMem() {
  const refs = $('mem-refs').value.split(/[\s,]+/).filter(Boolean).map(Number).filter((x) => !Number.isNaN(x));
  const n = Math.max(1, Math.min(10, Number($('mem-frames').value) || 3));
  if (!refs.length) return;
  const r = PAGING[$('mem-alg').value].run(refs, n);
  $('mem-summary').textContent = `${r.faults} page faults, ${r.hits} hits (hit ratio ${Math.round(r.hitRatio * 100)}%)`;
  const t = $('mem-table'); t.replaceChildren();
  t.appendChild(el('tr', {}, el('th', { textContent: 'Ref' }), ...r.steps.map((s) => el('th', { textContent: s.page }))));
  for (let f = 0; f < n; f++) {
    t.appendChild(el('tr', {}, el('th', { textContent: `Frame ${f + 1}` }), ...r.steps.map((s, i) => {
      const v = s.frames[f];
      const isNew = !s.hit && v === s.page && (i === 0 || r.steps[i - 1].frames[f] !== v);
      return el('td', { textContent: v ?? '', className: isNew ? 'new' : '' });
    })));
  }
  t.appendChild(el('tr', {}, el('th', { textContent: '' }), ...r.steps.map((s) => el('td', { textContent: s.hit ? '✓' : '✗', className: s.hit ? 'hit' : 'miss' }))));
  bars($('mem-compare'), Object.entries(PAGING).map(([k, a]) => ({ label: a.name, value: a.run(refs, n).faults })), ' faults');
  const b = findBeladyAnomaly(refs);
  $('belady').textContent = b ? `Belady's anomaly in this string: FIFO has ${b.better} faults with ${b.frames - 1} frames but ${b.worse} with ${b.frames}. More memory, more faults.`
    : "Try 1 2 3 4 1 2 5 1 2 3 4 5 to see Belady's anomaly: FIFO can fault more when given more frames.";
}
for (const id of ['mem-refs', 'mem-frames', 'mem-alg']) $(id).oninput = runMem;

// ---------- Disk ----------
for (const [k, a] of Object.entries(DISK)) $('disk-alg').appendChild(el('option', { value: k, textContent: a.name }));
$('disk-alg').value = 'scan';
function runDisk() {
  const reqs = $('disk-q').value.split(/[\s,]+/).filter(Boolean).map(Number).filter((x) => !Number.isNaN(x));
  const head = Number($('disk-head').value) || 0, max = Number($('disk-max').value) || 199;
  const opts = { max, direction: $('disk-dir').value };
  const r = diskSchedule($('disk-alg').value, reqs, head, opts);
  $('disk-summary').textContent = `Total head movement: ${r.movement} cylinders. Order: ${[head, ...r.order].join(' → ')}`;
  const svg = $('disk-plot'); svg.replaceChildren();
  const NS = 'http://www.w3.org/2000/svg';
  const pts = [head, ...r.order];
  const X = (c) => 20 + (c / max) * 600, Y = (i) => 20 + (i / Math.max(1, pts.length - 1)) * 260;
  const mk = (name, attrs) => { const e = document.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); svg.appendChild(e); return e; };
  mk('line', { x1: 20, y1: 12, x2: 620, y2: 12, stroke: 'currentColor', opacity: 0.3 });
  mk('polyline', { points: pts.map((c, i) => `${X(c)},${Y(i)}`).join(' '), fill: 'none', stroke: '#2563eb', 'stroke-width': 2.5 });
  pts.forEach((c, i) => {
    mk('circle', { cx: X(c), cy: Y(i), r: 4, fill: i ? '#2563eb' : '#16a34a' });
    const t = mk('text', { x: X(c) + 6, y: Y(i) + 4, 'font-size': 11, fill: 'currentColor' }); t.textContent = c;
  });
  bars($('disk-compare'), Object.entries(DISK).map(([k, a]) => ({ label: a.name, value: diskSchedule(k, reqs, head, opts).movement })), ' cyl');
}
for (const id of ['disk-q', 'disk-head', 'disk-max', 'disk-alg', 'disk-dir']) $(id).oninput = runDisk;

// ---------- Banker ----------
const matrix = (s) => s.trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number));
function runBank() {
  try {
    const alloc = matrix($('bk-alloc').value), max = matrix($('bk-max').value), avail = matrix($('bk-avail').value)[0];
    const r = isSafe(avail, max, alloc);
    $('bk-result').textContent = r.safe ? `Safe. One safe order: ${r.sequence.map((i) => `P${i}`).join(' → ')}` : `Unsafe: processes ${alloc.map((_, i) => i).filter((i) => !r.sequence.includes(i)).map((i) => `P${i}`).join(', ')} may deadlock.`;
    return { alloc, max, avail };
  } catch { $('bk-result').textContent = 'Check the matrices: each row needs one number per resource type.'; return null; }
}
for (const id of ['bk-alloc', 'bk-max', 'bk-avail']) $(id).oninput = runBank;
$('bk-go').onclick = () => {
  const m = runBank(); if (!m) return;
  const p = Number($('bk-p').value), req = $('bk-req').value.trim().split(/\s+/).map(Number);
  const r = request(m.avail, m.max, m.alloc, p, req);
  $('bk-req-result').textContent = r.granted ? `Granted. The system stays safe: ${r.sequence.map((i) => `P${i}`).join(' → ')}` : `Refused: ${r.reason}.`;
};

renderProcs(); runCPU(); runMem(); runDisk(); runBank();
