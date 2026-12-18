mapboxgl.accessToken = CONFIG.token;
const $ = s => document.querySelector(s);
const store = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } } };
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const coarse = matchMedia('(pointer:coarse)').matches;

const STYLES = { satellite: 'mapbox://styles/mapbox/satellite-streets-v12', streets: 'mapbox://styles/mapbox/streets-v12', light: 'mapbox://styles/mapbox/light-v11', dark: 'mapbox://styles/mapbox/dark-v11' };
const ZCOL = { 'Not started': '#8a94a6', 'In progress': '#f5a623', 'Complete': '#2ecc71' };
const ECOL = { Active: '#2ecc71', Idle: '#f5a623', Maintenance: '#e74c3c' };
const SCOL = { High: '#e53935', Medium: '#fb8c00', Low: '#fdd835', Closed: '#9aa3b5' };
const LAYERS = [ // layer toggles: ids are Mapbox layer ids
  { key: 'zones', name: 'Work zones', ids: ['zones-3d', 'zones-line', 'zones-label'], sw: '#f5a623', legend: Object.entries(ZCOL) },
  { key: 'laydown', name: 'Laydown areas', ids: ['laydown-fill', 'laydown-line', 'laydown-label'], sw: '#8e6bd8' },
  { key: 'hazards', name: 'Hazards & exclusion', ids: ['hazards-fill', 'hazards-line', 'hazards-label'], sw: '#e53935' },
  { key: 'equipment', name: 'Equipment', ids: ['equip', 'equip-label'], sw: '#2ecc71', dot: true, legend: Object.entries(ECOL) },
  { key: 'issues', name: 'Issues', ids: ['issues', 'issues-label'], sw: '#fb8c00', dot: true, legend: [['High', SCOL.High], ['Medium', SCOL.Medium], ['Low', SCOL.Low], ['Closed', SCOL.Closed]] }
];
const state = { week: 8, mode: null, sel: null, base: 'satellite', view: '3d', vis: { zones: true, laydown: true, hazards: true, equipment: true, issues: true }, timer: null, pts: [] };
let userIssues = [], closedOvr = {};
try { userIssues = JSON.parse(store.get('cs:issues') || '[]'); closedOvr = JSON.parse(store.get('cs:closed') || '{}'); } catch (e) { }

/* ---------- derived data (depends on the selected week) ---------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const allIssues = () => ISSUES.map(i => ({ ...i })).concat(userIssues).map(i => ({ ...i, closedWeek: i.id in closedOvr ? closedOvr[i.id] : i.closedWeek }));
const zoneNow = z => { const pct = Math.round(clamp((state.week - z.start) / z.dur, 0, 1) * 100); return { pct, status: pct === 0 ? 'Not started' : pct === 100 ? 'Complete' : 'In progress' }; };
const issueNow = i => i.createdWeek > state.week ? null : { ...i, status: i.closedWeek != null && i.closedWeek <= state.week ? 'Closed' : 'Open' };
const visibleIssues = () => allIssues().map(issueNow).filter(Boolean);
const feat = (o, props) => ({ type: 'Feature', geometry: o.geometry, properties: { id: o.id, name: o.name, ...props } });
const EMPTY = { type: 'FeatureCollection', features: [] };
const fc = f => ({ type: 'FeatureCollection', features: f });
function dataSets() {
  return {
    site: fc([SITE]),
    zones: fc(ZONES.map(z => { const n = zoneNow(z); return feat(z, { trade: z.trade, pct: n.pct, status: n.status, h: 2 + n.pct * .22 }); })),
    laydown: fc(LAYDOWN.map(o => feat(o, {}))),
    hazards: fc(HAZARDS.map(o => feat(o, { note: o.note }))),
    equip: fc(EQUIP.map(o => feat({ ...o, name: o.id }, { type: o.type, status: o.status }))),
    issues: fc(visibleIssues().map(i => feat({ ...i, name: i.note }, { severity: i.severity, status: i.status, color: i.status === 'Closed' ? SCOL.Closed : SCOL[i.severity] })))
  };
}

/* ---------- map ---------- */
const map = new mapboxgl.Map({ container: 'map', style: STYLES.satellite, center: CENTER, zoom: 16.4, pitch: 55, bearing: -20, attributionControl: true });
map.addControl(new mapboxgl.NavigationControl({ visualizePitch: true }), 'top-right');
map.addControl(new mapboxgl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: false }), 'top-right');
map.addControl(new mapboxgl.ScaleControl({ unit: 'imperial' }), 'bottom-left');
map.addControl(new mapboxgl.FullscreenControl(), 'top-right');

const FONT = ['DIN Pro Medium', 'Arial Unicode MS Regular'];
const halo = { 'text-color': '#fff', 'text-halo-color': 'rgba(0,0,0,.75)', 'text-halo-width': 1.4 };
function addAll() {
  const d = dataSets();
  Object.keys(d).concat(['sel', 'measure']).forEach(id => { if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: d[id] || EMPTY }); });
  const L = (spec) => { if (!map.getLayer(spec.id)) map.addLayer(spec); };
  L({ id: 'laydown-fill', type: 'fill', source: 'laydown', paint: { 'fill-color': '#8e6bd8', 'fill-opacity': .4 } });
  L({ id: 'laydown-line', type: 'line', source: 'laydown', paint: { 'line-color': '#c9b6ff', 'line-width': 2 } });
  L({ id: 'laydown-label', type: 'symbol', source: 'laydown', layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11 }, paint: halo });
  L({ id: 'zones-3d', type: 'fill-extrusion', source: 'zones', paint: { 'fill-extrusion-color': ['match', ['get', 'status'], 'Complete', ZCOL.Complete, 'In progress', ZCOL['In progress'], ZCOL['Not started']], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': 0, 'fill-extrusion-opacity': .72 } });
  L({ id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': '#fff', 'line-width': 1.5 } });
  L({ id: 'zones-label', type: 'symbol', source: 'zones', layout: { 'text-field': ['concat', ['get', 'name'], '\n', ['to-string', ['get', 'pct']], '%'], 'text-font': FONT, 'text-size': 12, 'text-allow-overlap': false }, paint: halo });
  L({ id: 'hazards-fill', type: 'fill', source: 'hazards', paint: { 'fill-color': '#e53935', 'fill-opacity': .3 } });
  L({ id: 'hazards-line', type: 'line', source: 'hazards', paint: { 'line-color': '#ff5252', 'line-width': 2.5, 'line-dasharray': [2, 1.5] } });
  L({ id: 'hazards-label', type: 'symbol', source: 'hazards', layout: { 'text-field': ['concat', '⚠ ', ['get', 'name']], 'text-font': FONT, 'text-size': 11 }, paint: halo });
  L({ id: 'site-line', type: 'line', source: 'site', paint: { 'line-color': '#fff', 'line-width': 2.5, 'line-dasharray': [3, 2] } });
  L({ id: 'equip', type: 'circle', source: 'equip', paint: { 'circle-radius': 8, 'circle-color': ['match', ['get', 'status'], 'Active', ECOL.Active, 'Idle', ECOL.Idle, ECOL.Maintenance], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2, 'circle-pitch-alignment': 'map' } });
  L({ id: 'equip-label', type: 'symbol', source: 'equip', layout: { 'text-field': ['get', 'name'], 'text-font': FONT, 'text-size': 11, 'text-offset': [0, 1.3], 'text-anchor': 'top' }, paint: halo });
  L({ id: 'issues', type: 'circle', source: 'issues', paint: { 'circle-radius': 10, 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });
  L({ id: 'issues-label', type: 'symbol', source: 'issues', layout: { 'text-field': '!', 'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'], 'text-size': 13, 'text-allow-overlap': true }, paint: { 'text-color': '#1b2230' } });
  L({ id: 'sel-line', type: 'line', source: 'sel', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': '#ffd400', 'line-width': 4 } });
  L({ id: 'sel-pt', type: 'circle', source: 'sel', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 15, 'circle-color': 'rgba(255,212,0,.15)', 'circle-stroke-color': '#ffd400', 'circle-stroke-width': 3 } });
  L({ id: 'measure-fill', type: 'fill', source: 'measure', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#00c8ff', 'fill-opacity': .25 } });
  L({ id: 'measure-line', type: 'line', source: 'measure', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#00c8ff', 'line-width': 3 } });
  L({ id: 'measure-pt', type: 'circle', source: 'measure', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 5, 'circle-color': '#fff', 'circle-stroke-color': '#00c8ff', 'circle-stroke-width': 2 } });
  applyVis(); drawSel(); drawMeasure();
}
function refreshData() { const d = dataSets(); Object.keys(d).forEach(k => map.getSource(k) && map.getSource(k).setData(d[k])); }
function applyVis() { LAYERS.forEach(l => l.ids.forEach(id => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', state.vis[l.key] ? 'visible' : 'none'))); }
map.on('style.load', addAll);

/* ---------- left panel ---------- */
function renderLayers() {
  $('#layerList').innerHTML = LAYERS.map(l => {
    const n = l.key === 'zones' ? ZONES.length : l.key === 'laydown' ? LAYDOWN.length : l.key === 'hazards' ? HAZARDS.length : l.key === 'equipment' ? EQUIP.length : visibleIssues().length;
    return `<div class="lyr"><label><input type="checkbox" data-k="${l.key}" ${state.vis[l.key] ? 'checked' : ''}><span class="sw ${l.dot ? 'dot' : ''}" style="background:${l.sw}"></span>${l.name}</label><span class="n">${n}</span></div>` +
      (l.legend && state.vis[l.key] ? `<div class="lgrow">${l.legend.map(([t, c]) => `<span class="i"><span class="sw ${l.dot ? 'dot' : ''}" style="background:${c}"></span>${t}</span>`).join('')}</div>` : '');
  }).join('');
}
$('#layerList').onchange = e => { const k = e.target.dataset.k; if (!k) return; state.vis[k] = e.target.checked; applyVis(); renderLayers(); };
$('#basemaps').onclick = e => { const b = e.target.closest('button'); if (!b) return; state.base = b.dataset.bm; map.setStyle(STYLES[state.base]); document.querySelectorAll('#basemaps button').forEach(x => x.classList.toggle('active', x === b)); };
$('#views').onclick = e => { const b = e.target.closest('button'); if (!b) return; state.view = b.dataset.v; map.easeTo(state.view === '3d' ? { pitch: 55, duration: 600 } : { pitch: 0, bearing: 0, duration: 600 }); document.querySelectorAll('#views button').forEach(x => x.classList.toggle('active', x === b)); };

/* ---------- right panel ---------- */
const pctBar = (p, c) => `<div class="bar"><i style="width:${p}%;background:${c}"></i></div>`;
function renderRight() {
  const zs = ZONES.map(z => ({ z, ...zoneNow(z) })), tw = ZONES.reduce((s, z) => s + z.weight, 0);
  const overall = Math.round(zs.reduce((s, x) => s + x.z.weight * x.pct, 0) / tw);
  const open = visibleIssues().filter(i => i.status === 'Open'), high = open.filter(i => i.severity === 'High').length;
  const act = EQUIP.filter(e => e.status === 'Active').length;
  $('#kpis').innerHTML = `<div class="kgrid"><div class="kpi"><b>${overall}%</b><span>Overall complete</span>${pctBar(overall, '#2ecc71')}</div>
    <div class="kpi"><b>${zs.filter(x => x.status === 'Complete').length}/${ZONES.length}</b><span>Zones complete</span></div>
    <div class="kpi"><b>${open.length}</b><span>Open issues (${high} high)</span></div>
    <div class="kpi"><b>${act}/${EQUIP.length}</b><span>Equipment active</span></div></div>`;
  $('#progress').innerHTML = zs.map(x => `<div class="prow" data-id="${x.z.id}"><div class="pt"><span class="pn">${esc(x.z.name)}</span><b>${x.pct}%</b></div><small>${x.z.trade} · weeks ${x.z.start}–${x.z.start + x.z.dur} · ${x.status}</small>${pctBar(x.pct, ZCOL[x.status])}</div>`).join('');
  const sev = { High: 0, Medium: 1, Low: 2 };
  open.sort((a, b) => sev[a.severity] - sev[b.severity]);
  $('#issueCount').textContent = open.length ? `(${open.length})` : '';
  $('#issueList').innerHTML = open.map(i => `<div class="irow" data-id="${i.id}"><span class="sw dot" style="background:${SCOL[i.severity]}"></span><div>${esc(i.note)}<small>${i.type} · ${i.severity} · ${esc(i.assigned || 'unassigned')} · wk ${i.createdWeek}</small></div></div>`).join('') || '<p class="hint">No open issues.</p>';
  $('#weekLbl').textContent = 'Week ' + state.week;
  $('#weekSub').textContent = state.week === 0 ? 'mobilisation' : state.week >= MAXWEEK ? 'project end' : '';
  renderLayers();
}
$('#progress').onclick = e => { const r = e.target.closest('.prow'); r && select('zone', r.dataset.id, true); };
$('#issueList').onclick = e => { const r = e.target.closest('.irow'); r && select('issue', r.dataset.id, true); };

const find = (kind, id) => kind === 'zone' ? ZONES.find(o => o.id === id) : kind === 'laydown' ? LAYDOWN.find(o => o.id === id) : kind === 'hazard' ? HAZARDS.find(o => o.id === id) : kind === 'equip' ? EQUIP.find(o => o.id === id) : allIssues().find(o => o.id === id);
const centerOf = g => g.type === 'Point' ? g.coordinates : (() => { const r = g.coordinates[0], n = r.length - 1; return [r.slice(0, n).reduce((s, p) => s + p[0], 0) / n, r.slice(0, n).reduce((s, p) => s + p[1], 0) / n]; })();
function select(kind, id, fly) {
  state.sel = kind ? { kind, id } : null; drawSel(); renderDetails();
  const o = kind && find(kind, id); if (fly && o) map.flyTo({ center: centerOf(o.geometry), zoom: Math.max(map.getZoom(), 18), duration: 700 });
  if (kind && matchMedia('(max-width:820px)').matches) $('#app').classList.add('right-open');
}
function drawSel() {
  const src = map.getSource('sel'); if (!src) return;
  const o = state.sel && find(state.sel.kind, state.sel.id);
  src.setData(o ? fc([{ type: 'Feature', geometry: o.geometry, properties: {} }]) : EMPTY);
}
const tr = (k, v) => v === '' || v == null ? '' : `<tr><td>${k}</td><td>${v}</td></tr>`;
function renderDetails() {
  const box = $('#details'), s = state.sel, o = s && find(s.kind, s.id);
  if (!o) { box.innerHTML = '<p class="hint">Click a zone, machine, hazard or issue on the map.</p>'; return; }
  let h = '', btn = '';
  if (s.kind === 'zone') { const n = zoneNow(o); h = `<h3>${esc(o.name)}</h3><table>${tr('Zone', o.id)}${tr('Trade', o.trade)}${tr('Progress', n.pct + '% · ' + n.status)}${tr('Planned', `week ${o.start} to ${o.start + o.dur}`)}${tr('Contract share', o.weight + '%')}</table>`; }
  if (s.kind === 'equip') h = `<h3>${esc(o.id)} · ${esc(o.type)}</h3><table>${tr('Status', `<b style="color:${ECOL[o.status]}">${o.status}</b>`)}${tr('Operator', esc(o.operator))}${tr('Last update', o.updated)}</table>`;
  if (s.kind === 'hazard') h = `<h3>⚠ ${esc(o.name)}</h3><table>${tr('Rule', esc(o.note))}</table>`;
  if (s.kind === 'laydown') h = `<h3>${esc(o.name)}</h3><table>${tr('Area', o.id)}</table>`;
  if (s.kind === 'issue') {
    const i = issueNow(o) || { ...o, status: 'Not yet reported' };
    h = `<h3>${esc(i.type)} issue ${esc(i.id)}</h3><table>${tr('Severity', `<b style="color:${SCOL[i.severity]}">${i.severity}</b>`)}${tr('Status', i.status)}${tr('Note', esc(i.note))}${tr('Assigned', esc(i.assigned))}${tr('Reported', 'week ' + i.createdWeek)}${tr('Closed', i.closedWeek != null ? 'week ' + i.closedWeek : '')}</table>`;
    btn = i.status === 'Open' ? '<button class="btn small" id="dClose">Mark closed (this week)</button>' : i.status === 'Closed' ? '<button class="btn small ghost" id="dReopen">Reopen</button>' : '';
  }
  box.innerHTML = h + `<div class="row">${btn}<button class="btn small ghost" id="dZoom">Zoom to</button><button class="btn small ghost" id="dClr">Deselect</button></div>`;
  $('#dZoom').onclick = () => select(s.kind, s.id, true);
  $('#dClr').onclick = () => select(null);
  const c = $('#dClose'), r = $('#dReopen');
  if (c) c.onclick = () => setClosed(o.id, state.week);
  if (r) r.onclick = () => setClosed(o.id, null);
}
function setClosed(id, week) {
  const user = userIssues.find(i => i.id === id);
  if (user) user.closedWeek = week; else closedOvr[id] = week;
  store.set('cs:issues', JSON.stringify(userIssues)); store.set('cs:closed', JSON.stringify(closedOvr));
  refreshAll();
}

/* ---------- map interaction ---------- */
const PICK = [['issues', 'issue'], ['equip', 'equip'], ['hazards-fill', 'hazard'], ['zones-3d', 'zone'], ['laydown-fill', 'laydown']];
map.on('click', e => {
  if (state.mode === 'measure') { state.pts.push([e.lngLat.lng, e.lngLat.lat]); drawMeasure(); return; }
  if (state.mode === 'add') { openForm(e.lngLat); return; }
  const p = coarse ? 14 : 7, box = [[e.point.x - p, e.point.y - p], [e.point.x + p, e.point.y + p]];
  for (const [layer, kind] of PICK) {
    if (!map.getLayer(layer) || map.getLayoutProperty(layer, 'visibility') === 'none') continue;
    const f = map.queryRenderedFeatures(box, { layers: [layer] })[0];
    if (f) return select(kind, f.properties.id);
  }
  select(null);
});
map.on('mousemove', e => {
  if (state.mode) return;
  const layers = PICK.map(x => x[0]).filter(l => map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none');
  map.getCanvas().style.cursor = map.queryRenderedFeatures([[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]], { layers }).length ? 'pointer' : '';
});

/* ---------- modes: add issue / measure ---------- */
function toast(t, ms = 3200) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms); }
function setMode(m) {
  state.mode = state.mode === m ? null : m;
  $('#btnAdd').classList.toggle('on', state.mode === 'add'); $('#btnMeasure').classList.toggle('on', state.mode === 'measure');
  $('#mapwrap').classList.toggle('crosshair', !!state.mode);
  if (state.mode !== 'measure') { state.pts = []; drawMeasure(); }
  if (state.mode === 'add') toast('Click the map where the issue is');
  if (state.mode === 'measure') toast('Click points to measure. Click the ruler button again or press Esc to finish.');
}
$('#btnAdd').onclick = () => setMode('add');
$('#btnMeasure').onclick = () => setMode('measure');
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#formWrap').hidden) closeForm(); else if (state.mode) setMode(state.mode); else select(null); } });

const hav = (a, b) => { const R = 6371008.8, r = Math.PI / 180, dLa = (b[1] - a[1]) * r, dLo = (b[0] - a[0]) * r, x = Math.sin(dLa / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
function areaM2(pts) { const r = Math.PI / 180, o = pts[0], k = 111320, xy = pts.map(p => [(p[0] - o[0]) * k * Math.cos(o[1] * r), (p[1] - o[1]) * 110574]); let a = 0; xy.forEach((p, i) => { const q = xy[(i + 1) % xy.length]; a += p[0] * q[1] - q[0] * p[1]; }); return Math.abs(a / 2); }
function drawMeasure() {
  const src = map.getSource('measure'), out = $('#measureOut'), P = state.pts; if (!src) return;
  const f = P.map(p => ({ type: 'Feature', geometry: { type: 'Point', coordinates: p }, properties: {} }));
  if (P.length > 1) f.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: P }, properties: {} });
  if (P.length > 2) f.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [P.concat([P[0]])] }, properties: {} });
  src.setData(fc(f));
  if (state.mode !== 'measure' || !P.length) { out.hidden = true; return; }
  let d = 0; for (let i = 1; i < P.length; i++) d += hav(P[i - 1], P[i]);
  const ft = d * 3.28084; let t = `Distance ${Math.round(d).toLocaleString()} m (${Math.round(ft).toLocaleString()} ft)`;
  if (P.length > 2) { const a = areaM2(P); t += ` · Area ${Math.round(a).toLocaleString()} m² (${(a / 4046.856).toFixed(2)} ac)`; }
  out.textContent = t; out.hidden = false;
}

/* ---------- add-issue form ---------- */
let pendingLL = null;
function openForm(ll) { pendingLL = ll; $('#formWrap').hidden = false; $('#fNote').focus(); }
function closeForm() { $('#formWrap').hidden = true; pendingLL = null; $('#issueForm').reset(); setMode('add'); }
$('#fCancel').onclick = closeForm;
$('#issueForm').onsubmit = e => {
  e.preventDefault(); if (!pendingLL) return;
  const id = 'U-' + Date.now().toString(36).toUpperCase();
  userIssues.push({ id, type: $('#fType').value, severity: $('#fSev').value, note: $('#fNote').value.trim(), assigned: $('#fWho').value.trim(), createdWeek: state.week, closedWeek: null, geometry: { type: 'Point', coordinates: [pendingLL.lng, pendingLL.lat] } });
  store.set('cs:issues', JSON.stringify(userIssues));
  closeForm(); refreshAll(); select('issue', id); toast('Issue saved (stored in this browser)');
};
$('#btnCsv').onclick = () => {
  const rows = [['id', 'type', 'severity', 'status', 'note', 'assigned', 'reported_week', 'closed_week', 'lng', 'lat']].concat(visibleIssues().map(i => [i.id, i.type, i.severity, i.status, i.note, i.assigned, i.createdWeek, i.closedWeek ?? '', ...i.geometry.coordinates.map(v => v.toFixed(6))]));
  const csv = rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `issues_week${state.week}.csv`; a.click();
};

/* ---------- timeline ---------- */
function refreshAll() { refreshData(); renderRight(); drawSel(); renderDetails(); }
function setWeek(w) { state.week = clamp(+w, 0, MAXWEEK); $('#week').value = state.week; refreshAll(); }
$('#week').oninput = e => setWeek(e.target.value);
$('#play').onclick = () => {
  if (state.timer) { clearInterval(state.timer); state.timer = null; $('#play').textContent = '▶'; return; }
  if (state.week >= MAXWEEK) setWeek(0);
  $('#play').textContent = '⏸';
  state.timer = setInterval(() => { if (state.week >= MAXWEEK) { clearInterval(state.timer); state.timer = null; $('#play').textContent = '▶'; return; } setWeek(state.week + 1); }, 900);
};

/* ---------- panels / boot ---------- */
const app = $('#app');
$('#btnLeft').onclick = () => { app.classList.toggle('left-open'); if (matchMedia('(max-width:820px)').matches) app.classList.remove('right-open'); setTimeout(() => map.resize(), 250); };
$('#btnRight').onclick = () => { app.classList.toggle('right-open'); if (matchMedia('(max-width:820px)').matches) app.classList.remove('left-open'); setTimeout(() => map.resize(), 250); };
$('#scrim').onclick = () => app.classList.remove('left-open', 'right-open');
new ResizeObserver(() => map.resize()).observe($('#mapwrap'));
if (matchMedia('(max-width:820px)').matches) app.classList.remove('left-open', 'right-open');
$('#siteName').textContent = SITE.properties.name;
$('#week').max = MAXWEEK; $('#week').value = state.week;
renderRight();
