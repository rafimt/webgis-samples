/* Utility Dashboard — Georgetown (TX) water & wastewater network. Leaflet + Chart.js, no backend.
   Data: ../utility/*.geojson (EPSG:4326). Add a layer by adding an entry to LAYERS below. */
const $ = s => document.querySelector(s);
const app = $('#app');
const isMobile = () => matchMedia('(max-width:820px)').matches;
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const title = s => String(s).toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
const LBL = { 'Shape.STLength()': 'Length (ft)', GISOBJID: 'Asset ID', ST_Name: 'Street', ZONENAME: 'Zone', DIAMETER: 'Diameter (in)', INSTALLDATE: 'Install date', TRANSMISS: 'Transmission main', FH_MFG_DT: 'Mfg year', MNFCTR: 'Manufacturer', EAM_CAT: 'Category', CITYID: 'City ID', LOCDESC: 'Location', WATERTYPE: 'Water type', MAINSHAPE: 'Shape', EARZ_PH: 'Phase', Pressure_Zone: 'Pressure zone', HGL: 'HGL (ft)', GRND_EL_HI: 'Ground elev. high', GRND_EL_LO: 'Ground elev. low' };
const NOFMT = /(^|_)(id|dt)$|year|^GISOBJID$|^CITYID$|^OBJECTID$|^WO_Num$|^ZONEID$/i;
const prettify = k => LBL[k] || (/^[A-Z0-9_.()]+$/.test(k) ? title(String(k).replace(/_/g, ' ')) : String(k).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim());
const isUrl = v => typeof v === 'string' && /^https?:\/\/\S+$/.test(v);
const fmt = (k, v) => v == null || v === '' ? '' : typeof v === 'number' ? (NOFMT.test(k) ? String(v) : v.toLocaleString(undefined, { maximumFractionDigits: k === 'Shape.STLength()' ? 0 : 2 })) : String(v).trim();
const cell = (k, v) => isUrl(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener">link ↗</a>` : esc(fmt(k, v));
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } } };
let toastT; function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3500); }

/* ---------- styling helpers ---------- */
const PAL = ['#2a6fdb', '#e8554c', '#2fa36b', '#f0a030', '#8d6bd1', '#20a8a0', '#c75fa6', '#9a7b4f'], UNK = '#9aa3b2', GREYS = new Set(['Unknown', 'Unassigned', 'Other']);
const DORDER = ['≤4"', '5–6"', '7–8"', '9–12"', '13–20"', '>20"', 'Unknown'];
const dBin = d => typeof d !== 'number' ? 'Unknown' : d <= 4 ? '≤4"' : d <= 6 ? '5–6"' : d <= 8 ? '7–8"' : d <= 12 ? '9–12"' : d <= 20 ? '13–20"' : '>20"';
const WGT = { '≤4"': 1, '5–6"': 1.2, '7–8"': 1.6, '9–12"': 2.2, '13–20"': 3, '>20"': 4, Unknown: 1 };
const MATN = { 'POLYVINYL CHLORIDE': 'PVC', 'DUCTILE IRON': 'Ductile iron', 'CAST IRON': 'Cast iron', 'GALVANIZED PIPE': 'Galvanized', 'ASBESTOS CEMENT': 'Asbestos cement', 'VITRIFIED CLAY': 'Vitrified clay' };
const matFn = p => !p.MATERIAL || p.MATERIAL === 'UNKNOWN' ? 'Unknown' : MATN[p.MATERIAL] || title(p.MATERIAL);
const ownFn = p => !p.OWNER ? 'Unknown' : p.OWNER === 'GEORGETOWN UTILITY SYSTEMS' ? 'GUS' : title(p.OWNER);
const mfTop = new Set();
const ageFn = p => { const y = p.FH_MFG_DT; return typeof y !== 'number' || y < 1900 || y > 2030 ? 'Unknown' : y < 1980 ? '<1980' : Math.floor(y / 10) * 10 + 's'; };
const O = {
  diam: c => ({ id: 'diam', label: 'Diameter', fn: p => dBin(p.DIAMETER), order: DORDER, colors: { ...c, Unknown: UNK } }),
  mat: { id: 'mat', label: 'Material', fn: matFn },
  zone: { id: 'zone', label: 'Pressure zone', fn: p => p.ZONENAME || 'Unassigned' }
};
const DBLUE = { '≤4"': '#a6c8e6', '5–6"': '#7fb5df', '7–8"': '#4a9bd8', '9–12"': '#1f6fbf', '13–20"': '#0b3d82', '>20"': '#7a1fa2' };
const DORNG = { '≤4"': '#fdd0a2', '5–6"': '#fdae6b', '7–8"': '#fd8d3c', '9–12"': '#e6550d', '13–20"': '#a63603', '>20"': '#7f2704' };
const LAYERS = [
  { key: 'mains', name: 'Water mains', file: 'water_mains.geojson', geom: 'line', len: 'Shape.STLength()', visible: false, opacity: 1,
    opts: [O.diam(DBLUE), O.mat, O.zone, { id: 'wtype', label: 'Water type', fn: p => p.WATERTYPE ? title(p.WATERTYPE) : 'Unknown' }], charts: ['diam', 'mat', 'zone'],
    search: ['ST_Name', 'LOCDESC', 'GISOBJID', 'CITYID'], cols: ['GISOBJID', 'ST_Name', 'DIAMETER', 'MATERIAL', 'ZONENAME', 'WATERTYPE', 'TRANSMISS', 'STATUS', 'INSTALLDATE', 'Shape.STLength()'], hidden: ['ACTIVEFLAG'] },
  { key: 'sewer', name: 'Wastewater gravity mains', file: 'wastewater_gravity_mains.geojson', geom: 'line', len: 'Shape.STLength()', visible: false, opacity: 1,
    opts: [O.diam(DORNG), O.mat, { id: 'basin', label: 'Sewer basin', fn: p => p.ZONENAME || 'Unassigned' }, { id: 'owner', label: 'Owner', fn: ownFn }], charts: ['diam', 'mat', 'basin'],
    search: ['ADDRESS', 'ST_Name', 'GISOBJID', 'CITYID', 'LOCDESC'], cols: ['GISOBJID', 'ADDRESS', 'DIAMETER', 'MATERIAL', 'ZONENAME', 'OWNER', 'EAM_CAT', 'EARZ_PH', 'Shape.STLength()'], hidden: ['Enabled'] },
  { key: 'hyd', name: 'Hydrants', file: 'hydrants.geojson', geom: 'point', visible: false, opacity: 1,
    pre: fc => { const c = {}; fc.features.forEach(f => { const m = f.properties.MNFCTR; if (m) c[m] = (c[m] || 0) + 1; }); Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 6).forEach(([m]) => mfTop.add(m)); },
    opts: [{ id: 'owner', label: 'Owner', fn: ownFn },
      { id: 'flow', label: 'Category', fn: p => !p.EAM_CAT ? 'Unknown' : p.EAM_CAT === 'BLACK / BAGGED' ? 'Black / bagged' : title(p.EAM_CAT), colors: { Blue: '#2a6fdb', Green: '#2fa36b', Orange: '#f0a030', Red: '#d93a3a', 'Black / bagged': '#333', Unknown: UNK } },
      { id: 'mfr', label: 'Manufacturer', fn: p => !p.MNFCTR ? 'Unknown' : mfTop.has(p.MNFCTR) ? title(p.MNFCTR) : 'Other' },
      { id: 'age', label: 'Manufacture decade', fn: ageFn, order: ['<1980', '1980s', '1990s', '2000s', '2010s', '2020s', 'Unknown'], colors: { '<1980': '#7a1fa2', '1980s': '#c75fa6', '1990s': '#e8554c', '2000s': '#f0a030', '2010s': '#2fa36b', '2020s': '#2a6fdb', Unknown: UNK } }],
    charts: ['owner', 'flow', 'age'], search: ['ADDRESS', 'GISOBJID', 'CITYID'], cols: ['GISOBJID', 'ADDRESS', 'MNFCTR', 'FH_MFG_DT', 'EAM_CAT', 'OWNER', 'MANAGER'], hidden: [] },
  { key: 'zones', name: 'Pressure zones', file: 'pressure_zones.geojson', geom: 'poly', visible: false, opacity: .8,
    opts: [{ id: 'zone', label: 'Pressure zone', fn: p => p.Pressure_Zone || 'Unassigned' }], charts: ['zone'], search: ['ZONENAME', 'Pressure_Zone'],
    cols: ['ZONENAME', 'Pressure_Zone', 'HGL', 'GRND_EL_HI', 'GRND_EL_LO'], hidden: [] },
  { key: 'leaks', name: 'Reported water leaks', file: 'water_leaks.geojson', geom: 'point', visible: false, opacity: 1,
    opts: [{ id: 'all', label: 'All', fn: () => 'Reported leak', colors: { 'Reported leak': '#d93a3a' } }], charts: [], search: ['Comment', 'WO_Num'],
    cols: ['OBJECTID', 'Comment', 'created_date', 'WO_Num', 'Waterloss', 'Cost'], hidden: [] }
];
const LY = Object.fromEntries(LAYERS.map(d => [d.key, d]));
let order = ['leaks', 'hyd', 'sewer', 'mains', 'zones']; // top -> bottom
const PRESETS = { water: ['mains', 'hyd', 'leaks'], sewer: ['sewer'], both: ['mains', 'sewer', 'hyd', 'leaks'] };
const state = { q: '', act: 'mains', sel: { key: null, set: new Set() }, sort: null, legend: store.get('ud:legend') !== 'off' };

/* ---------- map ---------- */
const map = L.map('map', { zoomControl: false, maxZoom: 21, preferCanvas: true }).setView([30.65, -97.68], 12);
const OSMA = '© OpenStreetMap contributors';
const BASE = {
  light: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, attribution: OSMA }),
  dark: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, className: 'tiles-dark', attribution: OSMA }),
  satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, attribution: 'Tiles © Esri' })
};
let curBase = 'light'; BASE.light.addTo(map);
$('#basemaps').onclick = e => { const b = e.target.closest('button'); if (!b) return; map.removeLayer(BASE[curBase]); curBase = b.dataset.bm; BASE[curBase].addTo(map).bringToBack(); document.querySelectorAll('#basemaps button').forEach(x => x.classList.toggle('active', x === b)); };
$('#zIn').onclick = () => map.zoomIn(); $('#zOut').onclick = () => map.zoomOut(); $('#home').onclick = () => goHome();
$('#zSel').onclick = () => state.sel.set.size ? zoomItems(state.sel.key, [...state.sel.set]) : toast('Nothing selected');
let loc; $('#locate').onclick = () => { $('#locate').classList.add('busy'); map.locate({ setView: true, maxZoom: 17 }); };
map.on('locationfound', e => { $('#locate').classList.remove('busy'); loc && map.removeLayer(loc); loc = L.circle(e.latlng, { radius: e.accuracy / 2 }).addTo(map).bindPopup('You are here (±' + Math.round(e.accuracy) + ' m)'); });
map.on('locationerror', e => { $('#locate').classList.remove('busy'); toast('Location unavailable: ' + e.message); });
map.on('mousemove', e => $('#coords').textContent = e.latlng.lat.toFixed(5) + ', ' + e.latlng.lng.toFixed(5));
new ResizeObserver(() => map.invalidateSize()).observe($('#mapwrap'));
map.createPane('sel').style.zIndex = 800; map.getPane('sel').style.pointerEvents = 'none';
const selLayer = L.geoJSON(null, { pane: 'sel', interactive: false, style: () => ({ color: '#ffd400', weight: 6, opacity: .95, fillOpacity: .2 }), pointToLayer: (f, ll) => L.circleMarker(ll, { pane: 'sel', radius: 9, color: '#ffd400', weight: 3, fillOpacity: .3, interactive: false }) }).addTo(map);
let home = null;
const goHome = () => home && map.fitBounds(home, { padding: [20, 20] });

/* ---------- data loading ---------- */
const bboxOf = g => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; (function w(c) { if (typeof c[0] === 'number') { x0 = Math.min(x0, c[0]); x1 = Math.max(x1, c[0]); y0 = Math.min(y0, c[1]); y1 = Math.max(y1, c[1]); } else c.forEach(w); })(g.coordinates); return [x0, y0, x1, y1]; };
const tick = () => new Promise(r => setTimeout(r, 0));
function colorMaps(d) {
  d.opts.forEach(o => {
    const cnt = new Map(); d.items.forEach(it => { const l = o.fn(it.p); cnt.set(l, (cnt.get(l) || 0) + 1); });
    o.labels = [...cnt.keys()].sort((a, b) => o.order ? o.order.indexOf(a) - o.order.indexOf(b) : (GREYS.has(a) - GREYS.has(b)) || cnt.get(b) - cnt.get(a));
    o.colorMap = {}; let i = 0; o.labels.forEach(l => o.colorMap[l] = (o.colors && o.colors[l]) || (GREYS.has(l) ? UNK : PAL[i++ % PAL.length]));
  });
}
const curOpt = d => d.opts.find(o => o.id === d.cur) || d.opts[0];
const HIDDEN = { opacity: 0, fillOpacity: 0, interactive: false };
function styleOf(d, it) {
  const col = curOpt(d).colorMap[curOpt(d).fn(it.p)] || UNK;
  if (d.geom === 'line') return { color: col, weight: WGT[dBin(it.p.DIAMETER)] || 1.5, opacity: 1, interactive: true };
  if (d.geom === 'point') return { radius: d.key === 'leaks' ? 6 : 3.2, fillColor: col, fillOpacity: .95, color: '#fff', weight: .8, opacity: 1, interactive: true };
  return { color: col, weight: 1.5, fillColor: col, fillOpacity: .25, opacity: .9, interactive: true };
}
async function loadLayer(d) {
  const fc = await (await fetch('../utility/' + d.file)).json();
  d.pre && d.pre(fc);
  d.cur = d.opts[0].id; d.flt = null;
  d.items = fc.features.map((f, i) => ({ i, f, p: f.properties, bbox: bboxOf(f.geometry), vis: true, text: d.search.map(k => f.properties[k]).join(' ').toLowerCase(), l: null }));
  colorMaps(d);
  d.allCols = Object.keys(fc.features[0].properties).filter(k => !d.hidden.includes(k));
  const saved = store.get('ud:cols:' + d.key); let sc = null; try { sc = JSON.parse(saved); } catch (e) { }
  d.showCols = (sc || d.cols).filter(c => d.allCols.includes(c));
  map.createPane('p_' + d.key).style.pointerEvents = 'none'; const renderer = L.canvas({ pane: 'p_' + d.key, tolerance: matchMedia('(pointer:coarse)').matches ? 12 : 5 });
  fc.features.forEach((f, i) => f.__i = i);
  d.layer = L.geoJSON(fc, {
    pane: 'p_' + d.key, renderer, style: f => styleOf(d, d.items[f.__i]),
    pointToLayer: (f, ll) => L.circleMarker(ll, { pane: 'p_' + d.key, renderer }),
    onEachFeature: (f, l) => { d.items[f.__i].l = l; }
  });
}
function applyOrder() { order.forEach((k, i) => { const p = map.getPane('p_' + k); if (p) { p.style.zIndex = 400 + (order.length - i); p.style.opacity = LY[k].opacity; } }); }

/* ---------- filtering ---------- */
const passQ = it => !state.q || it.text.includes(state.q);
function refilter(d) {
  const fo = d.flt && d.opts.find(o => o.id === d.flt.opt);
  d.items.forEach(it => {
    const v = passQ(it) && (!fo || fo.fn(it.p) === d.flt.label);
    if (v !== it.vis) { it.vis = v; it.l && it.l.setStyle(v ? styleOf(d, it) : HIDDEN); }
  });
}
function refilterAll() { LAYERS.forEach(refilter); schedule(); }
function toggleFlt(d, opt, label) { d.flt = d.flt && d.flt.opt === opt && d.flt.label === label ? null : { opt, label }; refilter(d); schedule(); }
function restyle(d) { d.items.forEach(it => it.vis && it.l && it.l.setStyle(styleOf(d, it))); }
let st; const schedule = () => { clearTimeout(st); st = setTimeout(updateAll, 40); };
function updateAll() { renderLayers(); renderKpis(); renderTable(); drawCharts(); }
let qt; $('#search').oninput = e => { clearTimeout(qt); qt = setTimeout(() => { state.q = e.target.value.trim().toLowerCase(); refilterAll(); }, 250); };

function tally(d, o, useFlt) {
  const fo = useFlt && d.flt && d.opts.find(x => x.id === d.flt.opt), m = new Map();
  d.items.forEach(it => { if (!passQ(it) || (fo && fo.fn(it.p) !== d.flt.label)) return; const l = o.fn(it.p), r = m.get(l) || { n: 0, len: 0 }; r.n++; r.len += +it.p[d.len] || 0; m.set(l, r); });
  return m;
}
const val = (d, r) => d.geom === 'line' ? r.len / 5280 : r.n;
const vtxt = (d, v) => d.geom === 'line' ? v.toLocaleString(undefined, { maximumFractionDigits: 1 }) + ' mi' : v.toLocaleString();

/* ---------- layer panel + legend ---------- */
function renderLayers() {
  const box = $('#layerList'); box.classList.toggle('nolegend', !state.legend);
  box.innerHTML = '';
  order.forEach((k, idx) => {
    const d = LY[k]; if (!d.items) return;
    const o = curOpt(d), div = document.createElement('div'); div.className = 'lyr' + (state.act === k ? ' active' : '');
    const cls = d.geom === 'line' ? 'ln' : d.geom === 'point' ? 'pt' : '';
    const nvis = d.items.filter(i => i.vis).length;
    let html = `<div class="lhead"><input type="checkbox" ${d.visible ? 'checked' : ''} aria-label="Toggle ${esc(d.name)}"><span class="sw ${cls}" style="background:${o.colorMap[o.labels[0]]}"></span><span class="name" title="Make active (selectable)">${esc(d.name)}${state.act === k ? ' <em class="act">selecting</em>' : ''}</span><span class="n">${nvis.toLocaleString()}</span><button data-m="-1" title="Move up">▲</button><button data-m="1" title="Move down">▼</button></div>`;
    if (d.visible) {
      html += '<div class="lbody">';
      if (d.opts.length > 1) html += `<select aria-label="Style by">${d.opts.map(x => `<option value="${x.id}" ${x.id === o.id ? 'selected' : ''}>Style by ${esc(x.label.toLowerCase())}</option>`).join('')}</select>`;
      const t = tally(d, o, false);
      html += o.labels.filter(l => t.has(l)).map(l => `<div class="lg ${d.flt && d.flt.opt === o.id && d.flt.label === l ? 'on' : ''}" data-l="${esc(l)}"><span class="sw ${cls}" style="background:${o.colorMap[l]}"></span>${esc(l)}<span class="v">${vtxt(d, val(d, t.get(l)))}</span></div>`).join('');
      html += `<div class="lop"><span>Opacity</span><input type="range" min="0.1" max="1" step="0.05" value="${d.opacity}"></div></div>`;
    }
    div.innerHTML = html;
    div.querySelector('input[type=checkbox]').onchange = e => { d.visible = e.target.checked; d.visible ? d.layer.addTo(map) : map.removeLayer(d.layer); renderLayers(); };
    div.querySelector('.lhead').onclick = e => { if (!e.target.closest('input,button')) setActive(k); };
    div.querySelectorAll('.lhead button').forEach(b => b.onclick = () => { const j = idx + +b.dataset.m; if (j < 0 || j >= order.length) return; [order[idx], order[j]] = [order[j], order[idx]]; applyOrder(); renderLayers(); });
    const sel = div.querySelector('select'); if (sel) sel.onchange = e => { d.cur = e.target.value; if (d.flt && d.flt.opt !== d.cur) { d.flt = null; refilter(d); } restyle(d); renderLayers(); };
    div.querySelectorAll('.lg').forEach(r => r.onclick = () => toggleFlt(d, o.id, r.dataset.l));
    const rng = div.querySelector('input[type=range]'); if (rng) rng.oninput = e => { d.opacity = +e.target.value; map.getPane('p_' + k).style.opacity = d.opacity; };
    box.appendChild(div);
  });
}
function setLegend(on) { state.legend = on; store.set('ud:legend', on ? 'on' : 'off'); $('#btnLegend').classList.toggle('off', !on); $('#btnLegend b').textContent = on ? 'ON' : 'OFF'; renderLayers(); }
$('#btnLegend').onclick = () => setLegend(!state.legend);
function setActive(k) { if (state.act === k) return; state.act = k; if (state.sel.key && state.sel.key !== k) clearSel(); $('#tblLayer').value = k; state.sort = null; renderLayers(); renderTable(); drawCharts(); }
$('#seg').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  document.querySelectorAll('#seg button').forEach(x => x.classList.toggle('active', x === b));
  const on = PRESETS[b.dataset.p]; LAYERS.forEach(d => { d.visible = on.includes(d.key); d.layer && (d.visible ? d.layer.addTo(map) : map.removeLayer(d.layer)); });
  state.act = on[0]; $('#tblLayer').value = state.act; state.sort = null; clearSel(); updateAll();
};

/* ---------- KPIs ---------- */
function renderKpis() {
  const sumMi = d => d.items.reduce((s, i) => s + (i.vis ? +i.p[d.len] || 0 : 0), 0) / 5280, cnt = d => d.items.filter(i => i.vis).length;
  const m = LY.mains, mi = sumMi(m), unk = m.items.reduce((s, i) => s + (i.vis && matFn(i.p) === 'Unknown' ? +i.p[m.len] || 0 : 0), 0) / 5280;
  const k = [['Water mains', mi.toLocaleString(undefined, { maximumFractionDigits: 0 }) + ' mi'], ['Wastewater mains', sumMi(LY.sewer).toLocaleString(undefined, { maximumFractionDigits: 0 }) + ' mi'], ['Hydrants', cnt(LY.hyd).toLocaleString()], ['Water mains, material unknown', mi ? Math.round(unk / mi * 100) + ' %' : '–'], ['Reported leaks', cnt(LY.leaks).toLocaleString()]];
  $('#kpis').innerHTML = k.map(([l, v]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join('');
}

/* ---------- selection + details ---------- */
function clearSel() { state.sel = { key: null, set: new Set() }; drawSel(); renderDetails(); markRows(); }
function selectItem(key, i, add, noZoom) {
  if (state.sel.key !== key) state.sel = { key, set: new Set() };
  if (add) state.sel.set.has(i) ? state.sel.set.delete(i) : state.sel.set.add(i); else state.sel.set = new Set([i]);
  if (state.act !== key) setActive(key);
  drawSel(); renderDetails(); markRows();
}
function drawSel() { selLayer.clearLayers(); if (state.sel.key) selLayer.addData({ type: 'FeatureCollection', features: [...state.sel.set].map(i => LY[state.sel.key].items[i].f) }); }
function zoomItems(key, ids) {
  const b = [1e9, 1e9, -1e9, -1e9]; ids.forEach(i => { const x = LY[key].items[i].bbox; b[0] = Math.min(b[0], x[0]); b[1] = Math.min(b[1], x[1]); b[2] = Math.max(b[2], x[2]); b[3] = Math.max(b[3], x[3]); });
  map.flyToBounds([[b[1], b[0]], [b[3], b[2]]], { maxZoom: 19, padding: [70, 70], duration: .6 });
}
function renderDetails() {
  const box = $('#details'), { key, set } = state.sel, ids = [...set];
  if (!key || !ids.length) { box.innerHTML = '<p class="hint">Click a pipe, hydrant or leak on the map, or a row in the table. Ctrl/Shift-click selects several.</p>'; return; }
  const d = LY[key];
  if (ids.length === 1) {
    const p = d.items[ids[0]].p, rows = Object.keys(p).filter(k => !d.hidden.includes(k) && fmt(k, p[k]) !== '').map(k => `<tr><td>${esc(prettify(k))}</td><td>${cell(k, p[k])}</td></tr>`);
    if (d.len && p[d.len]) rows.push(`<tr><td>Length (mi)</td><td>${(p[d.len] / 5280).toFixed(3)}</td></tr>`);
    box.innerHTML = `<h3>${esc(d.name)} · ${esc(p[d.items[0].p.GISOBJID !== undefined ? 'GISOBJID' : Object.keys(p)[0]] ?? '')}</h3><table>${rows.join('')}</table><div class="dbtns"><button class="btn" id="dZoom">Zoom to</button></div>`;
  } else {
    const mi = d.len ? ids.reduce((s, i) => s + (+d.items[i].p[d.len] || 0), 0) / 5280 : null;
    box.innerHTML = `<h3>${ids.length} ${esc(d.name.toLowerCase())} selected</h3>${mi != null ? `<table><tr><td>Total length</td><td>${mi.toFixed(2)} mi</td></tr></table>` : ''}<div class="dbtns"><button class="btn" id="dZoom">Zoom to</button><button class="btn ghost" id="dClr">Deselect</button></div>`;
    $('#dClr').onclick = clearSel;
  }
  $('#dZoom').onclick = () => zoomItems(key, ids);
}
/* picking: one map-level hit test across all visible layers (stacked canvases cannot each receive clicks) */
function segDist(p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
function inRing(p, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i].y > p.y) !== (r[j].y > p.y) && p.x < (r[j].x - r[i].x) * (p.y - r[i].y) / (r[j].y - r[i].y) + r[i].x) c = !c; return c; }
function hitDist(g, p, z) {
  const pj = c => map.project(L.latLng(c[1], c[0]), z);
  if (g.type === 'Point') return pj(g.coordinates).distanceTo(p);
  const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : null;
  if (lines) { let m = 1e9; lines.forEach(ln => { const q = ln.map(pj); for (let i = 1; i < q.length; i++) m = Math.min(m, segDist(p, q[i - 1], q[i])); }); return m; }
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
  return polys.some(pl => inRing(p, pl[0].map(pj)) && !pl.slice(1).some(h => inRing(p, h.map(pj)))) ? 0 : 1e9;
}
function pickAt(e) {
  const tol = matchMedia('(pointer:coarse)').matches ? 14 : 7, z = map.getZoom(), p = map.project(e.latlng, z);
  const dLng = tol * 360 / (256 * Math.pow(2, z)), dLat = dLng * Math.cos(e.latlng.lat * Math.PI / 180) + 1e-9;
  const x = e.latlng.lng, y = e.latlng.lat;
  for (const k of [state.act]) { // QGIS-style: only the active layer is selectable
    const d = LY[k]; if (!d || !d.visible || !d.items || !map.hasLayer(d.layer)) continue;
    let best = null, bd = d.geom === 'poly' ? 1 : tol + 1;
    for (const it of d.items) {
      if (!it.vis) continue; const b = it.bbox;
      if (x < b[0] - dLng || x > b[2] + dLng || y < b[1] - dLat || y > b[3] + dLat) continue;
      const m = hitDist(it.f.geometry, p, z); if (m < bd) { bd = m; best = it.i; }
    }
    if (best !== null) return [k, best];
  }
  return null;
}
map.on('click', e => {
  const oe = e.originalEvent, h = pickAt(e);
  if (h) selectItem(h[0], h[1], oe.ctrlKey || oe.metaKey || oe.shiftKey);
  else if (state.sel.set.size) clearSel();
});

/* ---------- charts ---------- */
let charts = [];
function drawCharts() {
  charts.forEach(c => c.destroy()); charts = [];
  const d = LY[state.act], box = $('#charts'); box.innerHTML = ''; $('#chartLayer').textContent = d.name;
  if (!d.items || !d.charts.length) { box.innerHTML = '<p class="hint">No charts for this layer.</p>'; return; }
  const mute = getComputedStyle(document.documentElement).getPropertyValue('--mute').trim();
  d.charts.forEach(oid => {
    const o = d.opts.find(x => x.id === oid), t = tally(d, o, false);
    const labs = o.labels.filter(l => t.has(l)).sort((a, b) => o.order ? 0 : val(d, t.get(b)) - val(d, t.get(a))).slice(0, 8);
    if (!labs.length) return;
    const wrap = document.createElement('div'); wrap.className = 'chartbox';
    wrap.innerHTML = `<h4>${esc(d.name)} by ${esc(o.label.toLowerCase())} (${d.geom === 'line' ? 'miles' : 'count'})</h4><div style="height:${labs.length * 22 + 34}px"><canvas></canvas></div>`;
    box.appendChild(wrap);
    const act = d.flt && d.flt.opt === oid ? d.flt.label : null;
    charts.push(new Chart(wrap.querySelector('canvas'), {
      type: 'bar',
      data: { labels: labs, datasets: [{ data: labs.map(l => +val(d, t.get(l)).toFixed(2)), backgroundColor: labs.map(l => o.colorMap[l] + (act && act !== l ? '55' : '')) }] },
      options: { indexAxis: 'y', animation: false, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { ticks: { color: mute }, grid: { color: 'rgba(128,128,128,.15)' } }, y: { ticks: { color: mute }, grid: { display: false } } },
        onClick: (e, els) => { if (els.length) toggleFlt(d, oid, labs[els[0].index]); } }
    }));
  });
}

/* ---------- attribute table ---------- */
function tableRows() {
  const d = LY[state.act]; if (!d.items) return [];
  let rows = d.items.filter(i => i.vis);
  if ($('#onlySel').checked) rows = rows.filter(i => state.sel.key === d.key && state.sel.set.has(i.i));
  if ($('#inView').checked) { const b = map.getBounds(), w = b.getWest(), s = b.getSouth(), e = b.getEast(), n = b.getNorth(); rows = rows.filter(i => i.bbox[2] >= w && i.bbox[0] <= e && i.bbox[3] >= s && i.bbox[1] <= n); }
  if (state.sort) { const { k, dir } = state.sort; rows = [...rows].sort((a, b) => { const x = a.p[k], y = b.p[k]; return (x == null) - (y == null) || (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true })) * dir; }); }
  return rows;
}
let tt; const renderTable = () => { clearTimeout(tt); tt = setTimeout(drawTable, 30); };
function drawTable() {
  const d = LY[state.act]; if (!d.items) return;
  const rows = tableRows(), MAX = 2000, cols = d.showCols, sel = state.sel.key === d.key ? state.sel.set : new Set();
  $('#tbl thead').innerHTML = '<tr>' + cols.map(c => `<th data-k="${esc(c)}">${esc(prettify(c))}${state.sort && state.sort.k === c ? (state.sort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('') + '</tr>';
  $('#tbl tbody').innerHTML = rows.slice(0, MAX).map(i => `<tr data-i="${i.i}" class="${sel.has(i.i) ? 'sel' : ''}">${cols.map(c => `<td>${cell(c, i.p[c])}</td>`).join('')}</tr>`).join('');
  $('#tblCount').textContent = rows.length.toLocaleString() + ' rows' + (rows.length > MAX ? ` (showing first ${MAX}; use filters, "Only in map view" or sort)` : '');
}
function markRows() { const s = state.sel.key === state.act ? state.sel.set : new Set(); document.querySelectorAll('#tbl tbody tr').forEach(tr => tr.classList.toggle('sel', s.has(+tr.dataset.i))); if ($('#onlySel').checked) renderTable(); const f = document.querySelector('#tbl tbody tr.sel'); f && f.scrollIntoView({ block: 'nearest' }); }
$('#tbl thead').onclick = e => { const th = e.target.closest('th'); if (!th) return; const k = th.dataset.k; state.sort = { k, dir: state.sort && state.sort.k === k ? -state.sort.dir : 1 }; renderTable(); };
$('#tbl tbody').onclick = e => { if (e.target.closest('a')) return; const tr = e.target.closest('tr'); if (!tr) return; const add = e.ctrlKey || e.metaKey || e.shiftKey, i = +tr.dataset.i; selectItem(state.act, i, add); if (!add) { zoomItems(state.act, [i]); if (isMobile()) app.classList.remove('table-open'); } };
$('#inView').onchange = $('#onlySel').onchange = renderTable;
map.on('moveend', () => { if ($('#inView').checked) renderTable(); });
$('#tblLayer').innerHTML = LAYERS.map(d => `<option value="${d.key}">${esc(d.name)}</option>`).join('');
$('#tblLayer').onchange = e => setActive(e.target.value);
$('#btnCsv').onclick = () => {
  const d = LY[state.act], rows = tableRows(), q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const csv = [d.showCols.map(prettify).join(','), ...rows.map(i => d.showCols.map(c => q(i.p[c])).join(','))].join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = d.key + '.csv'; a.click();
};
/* column picker */
const pick = $('#colPick');
function drawPicker() { const d = LY[state.act], q = $('#colQ').value.toLowerCase(); $('#colList').innerHTML = d.allCols.filter(c => (prettify(c) + c).toLowerCase().includes(q)).map(c => `<label class="inline"><input type="checkbox" data-c="${esc(c)}" ${d.showCols.includes(c) ? 'checked' : ''}> ${esc(prettify(c))}</label>`).join(''); }
const saveCols = d => store.set('ud:cols:' + d.key, JSON.stringify(d.showCols));
$('#btnCols').onclick = () => { pick.hidden = !pick.hidden; if (!pick.hidden) { $('#colQ').value = ''; drawPicker(); } };
$('#colQ').oninput = drawPicker;
$('#colList').onchange = e => { const d = LY[state.act], c = e.target.dataset.c; if (!c) return; d.showCols = e.target.checked ? d.allCols.filter(x => d.showCols.includes(x) || x === c) : d.showCols.filter(x => x !== c); saveCols(d); renderTable(); };
$('#colAll').onclick = () => { const d = LY[state.act]; d.showCols = [...d.allCols]; saveCols(d); drawPicker(); renderTable(); };
$('#colReset').onclick = () => { const d = LY[state.act]; d.showCols = d.cols.filter(c => d.allCols.includes(c)); saveCols(d); drawPicker(); renderTable(); };
$('#colClose').onclick = () => pick.hidden = true;

/* ---------- panels ---------- */
const toggle = c => { app.classList.toggle(c); if (isMobile()) (c === 'table-open' ? ['left-open', 'right-open'] : [c === 'left-open' ? 'right-open' : 'left-open']).forEach(o => app.classList.remove(o)); };
$('#btnLeft').onclick = () => toggle('left-open'); $('#btnRight').onclick = () => toggle('right-open'); $('#btnTable').onclick = () => toggle('table-open');
$('#scrim').onclick = () => app.classList.remove('left-open', 'right-open');
if (isMobile()) app.classList.remove('left-open', 'right-open', 'table-open');
$('#btnLegend').classList.toggle('off', !state.legend); $('#btnLegend b').textContent = state.legend ? 'ON' : 'OFF';
if (typeof Chart !== 'undefined') Chart.defaults.font.family = 'system-ui, sans-serif';

/* ---------- boot ---------- */
(async function boot() {
  try {
    for (const d of LAYERS) {
      $('#loadMsg').textContent = d.name + '…'; await tick();
      await loadLayer(d);
      const b = d.items.reduce((a, i) => [Math.min(a[0], i.bbox[0]), Math.min(a[1], i.bbox[1]), Math.max(a[2], i.bbox[2]), Math.max(a[3], i.bbox[3])], [1e9, 1e9, -1e9, -1e9]);
      if (d.key === 'hyd' || d.key === 'zones' || d.key === 'leaks') continue; // home extent = pipe network only
      home = home ? home.extend([[b[1], b[0]], [b[3], b[2]]]) : L.latLngBounds([[b[1], b[0]], [b[3], b[2]]]);
    }
    order.forEach(k => map.getPane('p_' + k)); applyOrder();
    PRESETS.water.forEach(k => { LY[k].visible = true; LY[k].layer.addTo(map); });
    goHome(); updateAll(); setTimeout(() => $('#loading').hidden = true, 0);
  } catch (e) { console.error(e); $('#loading').innerHTML = 'Could not load data: ' + esc(e.message) + '<br><small>Serve this folder over HTTP (see README) so ../utility/*.geojson can be fetched.</small>'; }
})();

if (location.protocol === 'file:') { // OSM blocks tiles without a Referer and fetch() of local data is blocked, so file:// cannot work
  const w = document.createElement('div');
  w.style.cssText = 'position:fixed;z-index:9999;left:50%;top:60px;transform:translateX(-50%);background:#b00020;color:#fff;padding:10px 16px;border-radius:8px;max-width:90vw;box-shadow:0 2px 10px rgba(0,0,0,.4)';
  w.innerHTML = 'Opened as a file: basemaps and data will not load. Run <code>python -m http.server 8790</code> in the webgis-sample folder and open http://localhost:8790/utility-dashboard/index.html';
  document.body.appendChild(w);
}
