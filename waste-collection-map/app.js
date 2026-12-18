mapboxgl.accessToken = CONFIG.token;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const coarse = matchMedia('(pointer:coarse)').matches, mobile = () => matchMedia('(max-width:820px)').matches;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const DAYCOL = { Mon: '#4c8dff', Tue: '#b06cff', Wed: '#ff8a4c', Thu: '#19b5a5', Fri: '#e85d9c' };
const TYPECOL = { Alley: '#ff8a4c', Curb: '#4c8dff', Other: '#8a94a6' };
const STYLES = { satellite: 'mapbox://styles/mapbox/satellite-streets-v12', streets: 'mapbox://styles/mapbox/streets-v12', light: 'mapbox://styles/mapbox/light-v11', dark: 'mapbox://styles/mapbox/dark-v11' };
const VIEW = { center: [-77.0075, 38.9075], zoom: 13.6 };
const LAYERS = [
  { key: 'routes', name: 'Trash routes', ids: ['routes-fill', 'routes-line', 'routes-label'], sw: '#4c8dff', legend: DAYS.map(d => [d, DAYCOL[d]]) },
  { key: 'points', name: 'Collection points', ids: ['points'], sw: '#ff8a4c', dot: true },
  { key: 'heat', name: 'Point density (heatmap)', ids: ['heat'], sw: '#e8442e' },
  { key: 'litter', name: 'Litter cans', ids: ['litter'], sw: '#546e7a', dot: true },
  { key: 'food', name: 'Food waste drop-offs', ids: ['food', 'food-label'], sw: '#00897b', dot: true },
  { key: 'issues', name: 'Reported issues', ids: ['issues'], sw: '#e53935', dot: true }
];
const state = { day: 'All', base: 'streets', color: 'day', sel: null, add: false, vis: { routes: true, points: true, heat: false, litter: true, food: true, issues: true } };
let DATA = null, issues = store.get('wc:issues', []), stops = [], trip = null, pendingLL = null;

/* ---------- map ---------- */
const map = new mapboxgl.Map({ container: 'map', style: STYLES.streets, ...VIEW });
map.addControl(new mapboxgl.NavigationControl(), 'top-right');
map.addControl(new mapboxgl.GeolocateControl({ trackUserLocation: false }), 'top-right');
map.addControl(new mapboxgl.FullscreenControl(), 'top-right');
map.addControl(new mapboxgl.ScaleControl({ unit: 'imperial' }), 'bottom-right');
const FONT = ['DIN Pro Medium', 'Arial Unicode MS Regular'], halo = { 'text-color': '#1b2230', 'text-halo-color': 'rgba(255,255,255,.9)', 'text-halo-width': 1.5 };
const EMPTY = { type: 'FeatureCollection', features: [] };

function addAll() {
  if (!DATA) return;
  const src = { routes: DATA.routes, points: DATA.points, litter: DATA.litter, food: DATA.food, sel: EMPTY, issues: issuesGeo(), stops: EMPTY, trip: EMPTY };
  Object.keys(src).forEach(id => { if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: src[id] }); });
  const L = spec => { if (!map.getLayer(spec.id)) map.addLayer(spec); };
  L({ id: 'routes-fill', type: 'fill', source: 'routes', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': .14 } });
  L({ id: 'routes-line', type: 'line', source: 'routes', paint: { 'line-color': ['get', 'color'], 'line-width': 1.5 } });
  L({ id: 'routes-label', type: 'symbol', source: 'routes', minzoom: 12.5, layout: { 'text-field': ['concat', ['get', 'ROUTE_ID'], ' · ', ['get', 'days']], 'text-font': FONT, 'text-size': 11 }, paint: halo });
  L({ id: 'heat', type: 'heatmap', source: 'points', maxzoom: 17, layout: { visibility: 'none' }, paint: { 'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 11, 8, 15, 24], 'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 11, .6, 15, 1.6], 'heatmap-opacity': ['interpolate', ['linear'], ['zoom'], 14, .85, 17, 0], 'heatmap-color': ['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0,0,0,0)', .2, '#ffe08a', .5, '#ff9f43', .8, '#e8442e', 1, '#8e1b1b'] } });
  L({ id: 'litter', type: 'circle', source: 'litter', minzoom: 14, paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, 1.5, 18, 5], 'circle-color': '#546e7a', 'circle-stroke-color': '#fff', 'circle-stroke-width': .8 } });
  L({ id: 'points', type: 'circle', source: 'points', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, 1, 15, 3, 18, 6], 'circle-color': ['get', 'color'], 'circle-stroke-color': '#fff', 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 13, 0, 16, 1] } });
  L({ id: 'food', type: 'circle', source: 'food', paint: { 'circle-radius': 8, 'circle-color': '#00897b', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });
  L({ id: 'food-label', type: 'symbol', source: 'food', minzoom: 13, layout: { 'text-field': ['get', 'NAME'], 'text-font': FONT, 'text-size': 11, 'text-offset': [0, 1.3], 'text-anchor': 'top' }, paint: halo });
  L({ id: 'issues', type: 'circle', source: 'issues', paint: { 'circle-radius': 9, 'circle-color': ['match', ['get', 'status'], 'resolved', '#43a047', '#e53935'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5 } });
  L({ id: 'trip-line', type: 'line', source: 'trip', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#1565ff', 'line-width': 5, 'line-opacity': .85 } });
  L({ id: 'sel-line', type: 'line', source: 'sel', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': '#ffd400', 'line-width': 4 } });
  L({ id: 'sel-pt', type: 'circle', source: 'sel', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 14, 'circle-color': 'rgba(255,212,0,.15)', 'circle-stroke-color': '#ffd400', 'circle-stroke-width': 3 } });
  L({ id: 'stops', type: 'circle', source: 'stops', paint: { 'circle-radius': 11, 'circle-color': '#1565ff', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  L({ id: 'stops-n', type: 'symbol', source: 'stops', layout: { 'text-field': ['get', 'n'], 'text-font': FONT, 'text-size': 12, 'text-allow-overlap': true, 'text-ignore-placement': true }, paint: { 'text-color': '#fff' } });
  applyVis(); applyFilter(); applyColor(); drawSel(); drawStops(); applyTilt();
}
function applyVis() { LAYERS.forEach(l => l.ids.forEach(id => map.getLayer(id) && map.setLayoutProperty(id, 'visibility', state.vis[l.key] ? 'visible' : 'none'))); }
function applyFilter() { const f = state.day === 'All' ? null : ['in', state.day, ['get', 'days']]; ['routes-fill', 'routes-line', 'routes-label', 'points', 'heat'].forEach(id => map.getLayer(id) && map.setFilter(id, f)); }
function applyColor() { if (map.getLayer('points')) map.setPaintProperty('points', 'circle-color', ['get', state.color === 'day' ? 'color' : 'tcolor']); }
function applyTilt() { const on = $('#tilt').checked; map.easeTo({ pitch: on ? 55 : 0, duration: 500 }); }
map.on('style.load', addAll);

/* ---------- data ---------- */
const dayList = s => (s || '').split('/').map(d => d.slice(0, 3));
const matchDay = f => state.day === 'All' || f.properties.days.includes(state.day);
async function load() {
  try {
    const [routes, points, litter, food] = await Promise.all(['dc_trash_routes', 'dc_collection_points', 'dc_litter_cans', 'dc_food_waste_dropoff'].map(n => fetch('data/' + n + '.geojson').then(r => { if (!r.ok) throw new Error(n); return r.json(); })));
    [routes, points].forEach(c => c.features.forEach(f => { const d = f.properties.DAY_ ?? f.properties.DAY; f.properties.days = dayList(d).join(' '); f.properties.color = DAYCOL[dayList(d)[0]] || '#8a94a6'; }));
    points.features.forEach(f => { const t = f.properties.SERVICE_LOCATION; f.properties.tcolor = TYPECOL[t] || TYPECOL.Other; });
    DATA = { routes, points, litter, food };
    let ready = false; try { ready = !!map.getStyle(); } catch (e) { } if (ready) addAll(); // else the style.load handler adds the layers
    renderAll(); renderIssues();
  } catch (err) { toast('Could not load data. Open this page through start.bat (http://localhost:8810), not as a file.', 9000); }
}
function toast(t, ms = 3200) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms); }
const download = (name, text, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); };
const csv = (rows, cols) => [cols.join(',')].concat(rows.map(r => cols.map(c => { const v = r[c] ?? ''; return /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v; }).join(','))).join('\n');

/* ---------- tabs, panels ---------- */
$('#tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('active', x === b)); document.querySelectorAll('.tab').forEach(t => t.hidden = t.id !== 't-' + b.dataset.t); };
$('#btnDock').onclick = () => $('#app').classList.toggle('dock-closed');
if (mobile()) $('#app').classList.add('dock-closed');

function renderLayers() {
  const n = DATA ? { routes: DATA.routes.features.filter(matchDay).length, points: DATA.points.features.filter(matchDay).length, heat: '', litter: DATA.litter.features.length, food: DATA.food.features.length, issues: issues.length } : {};
  $('#layerList').innerHTML = LAYERS.map(l => `<div class="lyr"><label><input type="checkbox" data-k="${l.key}" ${state.vis[l.key] ? 'checked' : ''}><span class="sw ${l.dot ? 'dot' : ''}" style="background:${l.sw}"></span>${l.name}</label><span class="n">${n[l.key] !== '' && n[l.key] != null ? n[l.key].toLocaleString() : ''}</span></div>` +
    (l.legend && state.vis[l.key] ? `<div class="lgrow">${l.legend.map(([t, c]) => `<span class="i"><span class="sw" style="background:${c}"></span>${t}</span>`).join('')}</div>` : '')).join('');
  const lg = state.color === 'day' ? DAYS.map(d => [d, DAYCOL[d]]) : Object.entries(TYPECOL);
  $('#ptLegend').innerHTML = lg.map(([t, c]) => `<span class="i"><span class="sw dot" style="background:${c}"></span>${t}</span>`).join('');
}
$('#layerList').onchange = e => { const k = e.target.dataset.k; if (!k) return; state.vis[k] = e.target.checked; applyVis(); renderLayers(); };
$('#colorBy').onclick = e => { const b = e.target.closest('button'); if (!b) return; state.color = b.dataset.c; document.querySelectorAll('#colorBy button').forEach(x => x.classList.toggle('active', x === b)); applyColor(); renderLayers(); };
$('#basemaps').onclick = e => { const b = e.target.closest('button'); if (!b) return; state.base = b.dataset.bm; map.setStyle(STYLES[state.base]); document.querySelectorAll('#basemaps button').forEach(x => x.classList.toggle('active', x === b)); };
$('#tilt').onchange = applyTilt;
$('#days').innerHTML = ['All'].concat(DAYS).map(d => `<button data-d="${d}" class="${d === state.day ? 'active' : ''}">${d}</button>`).join('');
$('#days').onclick = e => {
  const b = e.target.closest('button'); if (!b) return; state.day = b.dataset.d;
  document.querySelectorAll('#days button').forEach(x => x.classList.toggle('active', x === b));
  applyFilter(); if (state.sel && state.sel.layer === 'routes' && !matchDay(state.sel.f)) select(null); renderAll();
};
$('#btnHome').onclick = () => map.flyTo({ ...VIEW, duration: 900 });

const bar = (p, c) => `<div class="bar"><i style="width:${p}%;background:${c}"></i></div>`;
const sum = (a, k) => a.reduce((s, f) => s + (+f.properties[k] || 0), 0);
function renderAll() {
  if (!DATA) return;
  const rs = DATA.routes.features.filter(matchDay), ps = DATA.points.features.filter(matchDay);
  const cust = sum(rs, 'CUST_CNT'), alley = ps.filter(f => f.properties.SERVICE_LOCATION === 'Alley').length;
  $('#dayLbl').textContent = state.day === 'All' ? 'all days' : state.day;
  const k = [[rs.length, 'routes'], [cust.toLocaleString(), 'customers'], [ps.length.toLocaleString(), 'points'], [(ps.length ? Math.round(alley / ps.length * 100) : 0) + '%', 'alley pickups']];
  $('#kpis').innerHTML = '<div class="kgrid">' + k.map(([v, l]) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`).join('') + '</div>';
  $('#kstrip').innerHTML = k.map(([v, l]) => `<div class="kc"><b>${v}</b><span>${l}</span></div>`).join('');

  const byDay = DAYS.map(d => [d, sum(DATA.routes.features.filter(f => f.properties.days.includes(d)), 'CUST_CNT')]), mx = Math.max(1, ...byDay.map(x => x[1]));
  $('#dayChart').innerHTML = byDay.map(([d, v]) => `<div class="crow ${state.day === d ? 'sel' : ''}"><div class="pt"><b>${d}</b><span>${v.toLocaleString()}</span></div>${bar(Math.round(v / mx * 100), DAYCOL[d])}</div>`).join('');

  const cb = sum(rs, 'CREWSB'), ca = sum(rs, 'CREWSA'), lb = sum(rs, 'AVE_LOADSB'), la = sum(rs, 'AVE_LOADSA'), dl = (a, b) => b === a ? '' : ` <small>(${b < a ? '' : '+'}${Math.round((b - a) / (a || 1) * 100)}%)</small>`;
  $('#crewBox').innerHTML = `<div class="crow"><div class="pt"><span>Crew members</span><b>${cb} → ${ca}${dl(cb, ca)}</b></div></div><div class="crow"><div class="pt"><span>Avg loads / route</span><b>${rs.length ? (lb / rs.length).toFixed(1) : 0} → ${rs.length ? (la / rs.length).toFixed(1) : 0}</b></div></div>`;

  const wards = {}; ps.forEach(f => { const w = f.properties.WARD; if (w) wards[w] = (wards[w] || 0) + 1; });
  const wl = Object.entries(wards).sort((a, b) => b[1] - a[1]).slice(0, 6), wm = wl.length ? wl[0][1] : 1;
  $('#wardChart').innerHTML = wl.length ? wl.map(([w, v]) => `<div class="crow"><div class="pt"><span>${esc(w)}</span><b>${v.toLocaleString()}</b></div>${bar(Math.round(v / wm * 100), 'var(--accent)')}</div>`).join('') : '<p class="hint">No points for this day.</p>';

  const top = rs.slice().sort((a, b) => b.properties.CUST_CNT - a.properties.CUST_CNT), max = top.length ? top[0].properties.CUST_CNT : 1;
  $('#routeCount').textContent = `(${rs.length}, top 30 by customers)`;
  $('#routeList').innerHTML = top.slice(0, 30).map(f => { const p = f.properties; return `<div class="prow" data-id="${p.ROUTE_ID}"><div class="pt"><span class="pn">Route ${esc(p.ROUTE_ID)}</span><b>${(+p.CUST_CNT).toLocaleString()}</b></div><small>${esc(p.DAY_)}</small>${bar(Math.round(p.CUST_CNT / max * 100), p.color)}</div>`; }).join('');
  renderLayers();
}
$('#routeList').onclick = e => { const r = e.target.closest('.prow'); if (!r) return; const f = DATA.routes.features.find(x => x.properties.ROUTE_ID === r.dataset.id); select('routes', f, true); };

/* ---------- export ---------- */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-x]'); if (!b || !DATA) return;
  const rs = DATA.routes.features.filter(matchDay), ps = DATA.points.features.filter(matchDay), tag = state.day === 'All' ? 'all' : state.day;
  if (b.dataset.x === 'routes') download(`dc_routes_${tag}.csv`, csv(rs.map(f => f.properties), ['ROUTE_ID', 'DAY_', 'CUST_CNT', 'PROP_COUNT', 'CREWSB', 'CREWSA', 'AVE_LOADSB', 'AVE_LOADSA']), 'text/csv');
  if (b.dataset.x === 'points') download(`dc_points_${tag}.csv`, csv(ps.map(f => ({ ...f.properties, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] })), ['ADDRESS', 'SERVICE_LOCATION', 'TRASH_ROUTE', 'RECYCLING_ROUTE', 'DAY', 'WARD', 'ZIPCODE', 'lon', 'lat']), 'text/csv');
  if (b.dataset.x === 'geo') download(`dc_routes_${tag}.geojson`, JSON.stringify({ type: 'FeatureCollection', features: rs }), 'application/geo+json');
  if (b.dataset.x === 'issues') download('issues.csv', csv(issues, ['id', 'type', 'status', 'note', 'created', 'lng', 'lat']), 'text/csv');
});

/* ---------- search ---------- */
let sT;
$('#q').oninput = () => { clearTimeout(sT); sT = setTimeout(runSearch, 150); };
$('#q').onfocus = runSearch;
document.addEventListener('click', e => { if (!e.target.closest('.search')) $('#sres').hidden = true; });
function runSearch() {
  const t = $('#q').value.trim().toLowerCase(), box = $('#sres'); if (t.length < 2 || !DATA) { box.hidden = true; return; }
  const r = [];
  DATA.routes.features.forEach(f => { if (r.length < 4 && ('route ' + f.properties.ROUTE_ID).toLowerCase().includes(t)) r.push(['routes', f, 'Route ' + f.properties.ROUTE_ID, f.properties.DAY_]); });
  for (const f of DATA.points.features) { if (r.length >= 10) break; if ((f.properties.ADDRESS || '').toLowerCase().includes(t)) r.push(['points', f, f.properties.ADDRESS, f.properties.DAY || 'no day']); }
  for (const f of DATA.food.features) { if (r.length >= 12) break; if ((f.properties.NAME || '').toLowerCase().includes(t)) r.push(['food', f, f.properties.NAME, 'food waste drop-off']); }
  window._sr = r; box.innerHTML = r.length ? r.map((x, i) => `<div data-i="${i}">${esc(x[2])}<small>${esc(x[3])}</small></div>`).join('') : '<div>No match</div>'; box.hidden = false;
}
$('#sres').onclick = e => { const d = e.target.closest('[data-i]'); if (!d) return; const [l, f] = window._sr[d.dataset.i]; $('#sres').hidden = true; select(l, f, true); };
$('#q').onkeydown = e => { if (e.key === 'Enter' && window._sr && window._sr[0] && !$('#sres').hidden) { const [l, f] = window._sr[0]; $('#sres').hidden = true; select(l, f, true); } };

/* ---------- selection ---------- */
const bboxOf = g => { const b = [1e9, 1e9, -1e9, -1e9]; (function w(c) { if (typeof c[0] === 'number') { b[0] = Math.min(b[0], c[0]); b[1] = Math.min(b[1], c[1]); b[2] = Math.max(b[2], c[0]); b[3] = Math.max(b[3], c[1]); } else c.forEach(w); })(g.coordinates); return b; };
function select(layer, f, fly) {
  state.sel = layer ? { layer, f } : null; drawSel(); renderCard();
  if (fly && f) { if (f.geometry.type === 'Point') map.flyTo({ center: f.geometry.coordinates, zoom: Math.max(map.getZoom(), 17), duration: 700 }); else { const b = bboxOf(f.geometry); map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: { top: 60, bottom: 60, left: $('#app').classList.contains('dock-closed') ? 60 : 380, right: 60 }, duration: 700 }); } }
}
function drawSel() { const s = map.getSource('sel'); if (!s) return; s.setData({ type: 'FeatureCollection', features: state.sel ? [{ type: 'Feature', geometry: state.sel.f.geometry, properties: {} }] : [] }); }
const tr = (k, v) => v == null || v === '' || v === 'null' ? '' : `<tr><td>${k}</td><td>${esc(v)}</td></tr>`;
const stopLabel = (layer, p) => p.ADDRESS || p.NAME || (p.LITTERID && 'Litter can ' + p.LITTERID) || layer;
function renderCard() {
  const box = $('#card'), s = state.sel; if (!s) { box.hidden = true; return; }
  const p = s.f.properties; let h = '', act = '';
  if (s.layer === 'points') h = `<h3>${esc(p.ADDRESS || 'Collection point')}</h3><table>${tr('Location', p.SERVICE_LOCATION)}${tr('Trash route', p.TRASH_ROUTE)}${tr('Recycling route', p.RECYCLING_ROUTE)}${tr('Day', p.DAY)}${tr('Ward', p.WARD)}${tr('ZIP', p.ZIPCODE)}</table>`;
  else if (s.layer === 'litter') h = `<h3>Litter can ${esc(p.LITTERID || '')}</h3><table>${tr('Name', p.NAME)}${tr('Type', p.TYPE)}${tr('Owner', p.OWNER)}${tr('Bus stop', p.BUSSTOP)}${tr('Rat cover', p.RAT_COVER)}${tr('Sensor', p.SENSORED)}${tr('Notes', p.COMMENTS)}</table>`;
  else if (s.layer === 'food') h = `<h3>${esc(p.NAME || 'Food waste drop-off')}</h3><table>${tr('Status', p.STATUS)}${tr('Day', p.PROGRAMDAY)}${tr('Times', p.DROPOFFTIMES)}${tr('Type', p.DROPOFFTYPE)}${tr('Address', p.NEAREST_ADDRESS)}${tr('Ward', p.WARD)}</table>`;
  else if (s.layer === 'issues') { const i = issues.find(x => x.id === p.id) || p; h = `<h3>${esc(i.type)}</h3><table>${tr('Status', i.status)}${tr('Notes', i.note)}${tr('Reported', new Date(i.created).toLocaleString())}</table>`; act = `<button class="btn small" id="cTog">${i.status === 'resolved' ? 'Reopen' : 'Mark resolved'}</button><button class="btn small ghost" id="cDel">Delete</button>`; }
  else h = `<h3>Route ${esc(p.ROUTE_ID)}</h3><table>${tr('Day', p.DAY_)}${tr('Customers', p.CUST_CNT)}${tr('Properties', p.PROP_COUNT)}${tr('Crew (before / after)', p.CREWSB + ' / ' + p.CREWSA)}${tr('Avg loads (before / after)', (+p.AVE_LOADSB).toFixed(1) + ' / ' + (+p.AVE_LOADSA).toFixed(1))}${tr('Route days per year', p.ROUTE_DAYS)}</table>`;
  if (s.f.geometry.type === 'Point' && s.layer !== 'issues') act = `<button class="btn small" id="cStop">Add to stops</button>`;
  box.innerHTML = `<button class="x close" id="cClose" aria-label="Close">✕</button>` + h + `<div class="row wrap">${act}<button class="btn small ghost" id="cZoom">Zoom to</button></div>`;
  box.hidden = false;
  $('#cClose').onclick = () => select(null); $('#cZoom').onclick = () => select(s.layer, s.f, true);
  if ($('#cStop')) $('#cStop').onclick = () => addStop(stopLabel(s.layer, p), s.f.geometry.coordinates);
  if ($('#cTog')) $('#cTog').onclick = () => { const i = issues.find(x => x.id === p.id); i.status = i.status === 'resolved' ? 'open' : 'resolved'; saveIssues(); select('issues', issueFeature(i)); };
  if ($('#cDel')) $('#cDel').onclick = () => { issues = issues.filter(x => x.id !== p.id); saveIssues(); select(null); };
}

const PICK = [['issues', 'issues'], ['food', 'food'], ['points', 'points'], ['litter', 'litter'], ['routes-fill', 'routes']];
map.on('click', e => {
  if (state.add) { pendingLL = e.lngLat; $('#formWrap').hidden = false; $('#fNote').focus(); return; }
  const p = coarse ? 14 : 6, box = [[e.point.x - p, e.point.y - p], [e.point.x + p, e.point.y + p]];
  for (const [layer, key] of PICK) {
    if (!map.getLayer(layer) || map.getLayoutProperty(layer, 'visibility') === 'none') continue;
    const q = map.queryRenderedFeatures(box, { layers: [layer] })[0];
    if (q) { const full = key === 'routes' ? DATA.routes.features.find(f => f.properties.ROUTE_ID === q.properties.ROUTE_ID) : q; return select(key, full || q); }
  }
  select(null);
});
map.on('mousemove', e => {
  if (state.add) return;
  const layers = PICK.map(x => x[0]).filter(l => map.getLayer(l) && map.getLayoutProperty(l, 'visibility') !== 'none');
  map.getCanvas().style.cursor = map.queryRenderedFeatures([[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]], { layers }).length ? 'pointer' : '';
});

/* ---------- issues ---------- */
const issueFeature = i => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [i.lng, i.lat] }, properties: { id: i.id, type: i.type, note: i.note, status: i.status, created: i.created } });
const issuesGeo = () => ({ type: 'FeatureCollection', features: issues.map(issueFeature) });
function saveIssues() { store.set('wc:issues', issues); const s = map.getSource('issues'); if (s) s.setData(issuesGeo()); renderIssues(); renderLayers(); }
function renderIssues() {
  const open = issues.filter(i => i.status !== 'resolved').length; $('#issCount').textContent = `(${open} open of ${issues.length})`;
  $('#issList').innerHTML = issues.length ? issues.slice().reverse().map(i => `<div class="irow" data-id="${i.id}"><span class="sw dot" style="background:${i.status === 'resolved' ? '#43a047' : '#e53935'}"></span><div><b>${esc(i.type)}</b><small>${esc(i.note || '—')} · ${new Date(i.created).toLocaleDateString()}</small></div></div>`).join('') : '<p class="hint">No reports yet.</p>';
}
$('#issList').onclick = e => { const r = e.target.closest('.irow'); if (!r) return; const i = issues.find(x => x.id === +r.dataset.id); if (i) select('issues', issueFeature(i), true); };
function setAdd(on) { state.add = on; $('#btnReport').classList.toggle('on', on); $('#mapwrap').classList.toggle('crosshair', on); if (on) toast('Click the map where the problem is. Esc to cancel.'); }
$('#btnReport').onclick = () => setAdd(!state.add);
$('#fCancel').onclick = () => { $('#formWrap').hidden = true; pendingLL = null; };
$('#issueForm').onsubmit = e => {
  e.preventDefault(); if (!pendingLL) return;
  issues.push({ id: Date.now(), type: $('#fType').value, note: $('#fNote').value.trim(), status: 'open', created: new Date().toISOString(), lng: +pendingLL.lng.toFixed(6), lat: +pendingLL.lat.toFixed(6) });
  $('#fNote').value = ''; $('#formWrap').hidden = true; pendingLL = null; setAdd(false); state.vis.issues = true; applyVis(); saveIssues(); toast('Issue saved');
};

/* ---------- stop planner ---------- */
const keyOf = c => c[0].toFixed(6) + ',' + c[1].toFixed(6);
function addStop(label, c) {
  if (stops.length >= 12) return toast('Maximum 12 stops');
  if (stops.some(s => keyOf(s.c) === keyOf(c))) return toast('Already in stops');
  stops.push({ label, c }); trip = null; renderStops(); toast(`Added stop ${stops.length}`);
}
function renderStops() {
  $('#stopList').innerHTML = stops.length ? stops.map((s, i) => `<div class="srow"><span class="num">${i + 1}</span><span class="sl" title="${esc(s.label)}">${esc(s.label)}</span><button class="x" data-rm="${i}" aria-label="Remove">✕</button></div>`).join('') : '<p class="hint">No stops yet.</p>';
  $('#tripInfo').innerHTML = trip ? `Optimised route: <b>${(trip.m / 1609.34).toFixed(1)} mi</b>, about <b>${Math.round(trip.s / 60)} min</b> driving (round trip from stop 1).` : '';
  drawStops();
}
function drawStops() {
  const a = map.getSource('stops'), b = map.getSource('trip');
  if (a) a.setData({ type: 'FeatureCollection', features: stops.map((s, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: s.c }, properties: { n: String(i + 1) } })) });
  if (b) b.setData(trip ? { type: 'Feature', geometry: { type: 'LineString', coordinates: trip.line }, properties: {} } : EMPTY);
}
$('#stopList').onclick = e => { const b = e.target.closest('[data-rm]'); if (!b) return; stops.splice(+b.dataset.rm, 1); trip = null; renderStops(); };
$('#stopsClr').onclick = () => { stops = []; trip = null; renderStops(); };
$('#stopsFill').onclick = () => {
  if (!DATA) return; const c = map.getCenter(), d = f => { const x = (f.geometry.coordinates[0] - c.lng) * Math.cos(c.lat * Math.PI / 180), y = f.geometry.coordinates[1] - c.lat; return x * x + y * y; };
  DATA.points.features.filter(f => matchDay(f) && !stops.some(s => keyOf(s.c) === keyOf(f.geometry.coordinates))).sort((a, b) => d(a) - d(b)).slice(0, Math.max(0, 10 - stops.length)).forEach(f => stops.push({ label: f.properties.ADDRESS || 'Collection point', c: f.geometry.coordinates }));
  trip = null; renderStops(); if (stops.length) toast(`${stops.length} stops from the map centre`);
};
$('#stopsOpt').onclick = async () => {
  if (stops.length < 2) return toast('Add at least 2 stops');
  const url = `https://api.mapbox.com/optimized-trips/v1/mapbox/driving/${stops.map(s => s.c.join(',')).join(';')}?geometries=geojson&overview=full&roundtrip=true&source=first&access_token=${CONFIG.token}`;
  try {
    const j = await fetch(url).then(r => r.json());
    if (j.code !== 'Ok') return toast('Could not optimise: ' + (j.message || j.code), 6000);
    const ord = []; j.waypoints.forEach((w, i) => ord[w.waypoint_index] = stops[i]); stops = ord;
    trip = { line: j.trips[0].geometry.coordinates, m: j.trips[0].distance, s: j.trips[0].duration };
    renderStops(); const bb = trip.line.reduce((b, c) => [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0]), Math.max(b[3], c[1])], [1e9, 1e9, -1e9, -1e9]);
    map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: { top: 70, bottom: 70, left: $('#app').classList.contains('dock-closed') ? 70 : 390, right: 70 }, duration: 800 });
  } catch (err) { toast('Network error while optimising', 5000); }
};

document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (state.add) setAdd(false); $('#formWrap').hidden = true; select(null); } });

/* ---------- boot ---------- */
new ResizeObserver(() => map.resize()).observe($('#mapwrap'));
renderLayers(); renderStops(); renderIssues(); load();
