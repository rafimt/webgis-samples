/* Cadastral WebGIS — Leaflet. Data must be GeoJSON-compatible, EPSG:4326 (lon/lat). */
const CONFIG = {
  idFallbacks: ['parcel_id', 'PARCEL_ID', 'parcelid', 'ParcelID', 'pin', 'PIN', 'Taxkey', 'id', 'ID', 'OBJECTID', 'fid'],
  colors: { Residential: '#4c9be8', Commercial: '#e8554c', Industrial: '#8d6bd1', 'Mixed Use': '#f0a030', Agricultural: '#5fb35f', Public: '#20a8a0' },
  palette: ['#4c9be8', '#e8554c', '#8d6bd1', '#f0a030', '#5fb35f', '#20a8a0', '#c75fa6', '#9a7b4f', '#7f8c8d'],
  // Swap this to load real data at startup, e.g.
  //   {type:'geojson', url:'data/parcels.geojson'}
  //   {type:'service', url:'https://host/collections/parcels/items.json?limit=5000'}   (pg_featureserv / OGC API Features over PostGIS)
  //   {type:'service', url:'https://host/geoserver/ows?service=WFS&version=2.0.0&request=GetFeature&typeNames=ns:parcels'}
  source: { type: 'geojson', url: 'riverfront_parcels.geojson' }
};

/* Dataset profiles: tell the app which fields drive id / legend / filters / area / table columns / details.
   The first profile whose match() returns true is used; otherwise a profile is inferred from the data (see inferProfile).
   Add a profile here for each dataset schema you use regularly. Every key is optional. */
const PROFILES = [
  {
    name: 'Kenai-Kasilof riverfront', match: p => 'PARCEL_ID' in p && 'USE_TYPE_1' in p,
    id: 'PARCEL_ID', category: 'USE_TYPE_1', categoryLabel: 'Use type', status: 'OWN_TYPE_1', statusLabel: 'Ownership',
    area: 'ACREAGE', areaUnit: 'ac', owner: 'OWNER', value: 'ASSESSED_VALUE',
    search: ['PARCEL_ID', 'OWNER', 'PHYSICAL_ADDRESSES', 'LEGAL', 'Entity_name', 'SUBNAME'],
    columns: ['PARCEL_ID', 'OWNER', 'PHYSICAL_ADDRESSES', 'USE_TYPE_1', 'OWN_TYPE_1', 'RIVER', 'ACREAGE', 'Frontage_ft', 'ASSESSED_VALUE', 'Tax_due', 'Target_score'],
    hidden: ['OBJECTID', 'GlobalID', 'Latitude', 'Longitude', 'Rank'],
    money: ['LAND_VALUE', 'IMPROVEMENT_VALUE', 'ASSESSED_VALUE', 'TAXABLE_VALUE', 'Tax_due'],
    noFormat: ['PARCEL_ID', 'OBJECTID', 'Rank', 'Year_built', 'MAILING_ZIP', 'Deed_doc']
  },
  {
    name: 'Sample parcels', match: p => 'parcel_id' in p && 'land_use' in p,
    id: 'parcel_id', category: 'land_use', categoryLabel: 'Land use', status: 'status', statusLabel: 'Status', area: 'area_m2', areaUnit: 'm²', owner: 'owner', value: 'assessed_value',
    search: ['parcel_id', 'owner', 'address'], columns: ['parcel_id', 'owner', 'address', 'land_use', 'status', 'area_m2', 'assessed_value'], money: ['assessed_value'], noFormat: ['year_registered']
  }
];
let P = {}; // active profile

const $ = s => document.querySelector(s);
const app = $('#app');
const isMobile = () => matchMedia('(max-width:820px)').matches;
const prettify = k => String(k).replace(/[_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim();
const fmt = (k, v) => {
  if (v == null || v === '' || v === '-') return '';
  if (typeof v === 'number') { if (/year|zip|^id$|_id$/i.test(k) || (P.noFormat || []).includes(k)) return String(v); const s = v.toLocaleString(undefined, { maximumFractionDigits: 2 }); return (P.money || []).includes(k) ? '$' + s : s; }
  return typeof v === 'string' ? v.trim() : v;
};
const isUrl = v => typeof v === 'string' && /^https?:\/\/\S+$/.test(v);
const cellHtml = (k, v) => isUrl(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener">${/map/i.test(k) ? 'map' : /plat/i.test(k) ? 'plat' : 'link'} ↗</a>` : esc(String(fmt(k, v)).replace(/\n/g, ', '));
function inferProfile(feats) {
  const first = feats[0].properties, keys = Object.keys(first).filter(k => k !== '__id'), sample = feats.slice(0, 500);
  const uniq = k => new Set(sample.map(f => f.properties[k]).filter(v => v != null && v !== '')).size;
  const named = (re, pred = () => true) => keys.find(k => re.test(k) && pred(k));
  const lowCard = k => typeof first[k] === 'string' && uniq(k) >= 2 && uniq(k) <= 12;
  const category = named(/^(land_?use|use|zoning|class|type|category)/i, lowCard) || named(/city|status|type|use|class/i, lowCard) || keys.find(lowCard);
  const status = keys.find(k => k !== category && /status|own.*type|state|condition/i.test(k) && lowCard(k));
  const area = named(/area|acre|sq_?ft|size/i, k => typeof first[k] === 'number');
  const money = keys.filter(k => typeof first[k] === 'number' && /value|price|cost|tax|amount/i.test(k));
  const isId = k => /(^|_)(parcel_?id|pin|taxkey|apn)$/i.test(k);
  const str = keys.filter(k => typeof first[k] === 'string' && !isUrl(first[k]) && !/guid|globalid/i.test(k));
  return {
    name: 'Auto-detected', category, categoryLabel: category && prettify(category), status, statusLabel: status && prettify(status), area,
    areaUnit: area ? (/acre/i.test(area) ? 'ac' : /ft|feet/i.test(area) ? 'ft²' : /m2|m_2|sqm/i.test(area) ? 'm²' : '') : '',
    owner: named(/owner|name/i, k => typeof first[k] === 'string'), value: money[0], money,
    search: [...new Set([...keys.filter(isId), ...str.filter(k => /owner|name|addr|street|legal|parcel/i.test(k))])],
    columns: [...new Set([...keys.filter(isId), ...str.filter(k => /owner|name|addr/i.test(k)).slice(0, 2), category, status, area, ...money.slice(0, 2)].filter(Boolean))]
  };
}
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ---------- map & basemaps ---------- */
const map = L.map('map', { zoomControl: false, maxZoom: 21, preferCanvas: false }).setView(SAMPLE.center, 17);
const BASEMAPS = {
  light: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, attribution: '© OpenStreetMap contributors' }),
  dark: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, className: 'tiles-dark', attribution: '© OpenStreetMap contributors' }),
  satellite: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, attribution: 'Tiles © Esri' }),
  terrain: L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 17, attribution: '© OpenStreetMap, SRTM | © OpenTopoMap' })
};
let currentBase = 'light'; BASEMAPS.light.addTo(map);
$('#basemaps').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  map.removeLayer(BASEMAPS[currentBase]); currentBase = b.dataset.bm; BASEMAPS[currentBase].addTo(map).bringToBack();
  document.querySelectorAll('#basemaps button').forEach(x => x.classList.toggle('active', x === b));
});
$('#zIn').onclick = () => map.zoomIn(); $('#zOut').onclick = () => map.zoomOut();
$('#home').onclick = () => goHome();
$('#zSel').onclick = () => state.sel.size ? zoomToIds([...state.sel]) : toast('Nothing selected');
let locMarker;
$('#locate').onclick = () => { $('#locate').classList.add('busy'); map.locate({ setView: true, maxZoom: 18 }); };
map.on('locationfound', e => { $('#locate').classList.remove('busy'); locMarker && map.removeLayer(locMarker); locMarker = L.circle(e.latlng, { radius: e.accuracy / 2, color: '#1f6feb' }).addTo(map).bindPopup('You are here (±' + Math.round(e.accuracy) + ' m)'); });
map.on('locationerror', e => { $('#locate').classList.remove('busy'); toast('Location unavailable: ' + e.message); });
map.on('mousemove', e => $('#coords').textContent = e.latlng.lat.toFixed(6) + ', ' + e.latlng.lng.toFixed(6));
map.createPane('labels').style.zIndex = 650; map.getPane('labels').style.pointerEvents = 'none';
new ResizeObserver(() => map.invalidateSize()).observe($('#mapwrap'));

let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 3500); }

/* ---------- state ---------- */
const state = { features: [], byId: new Map(), layers: new Map(), sel: new Set(), hover: null, q: '', use: '', status: '', minArea: 0, sort: null, cols: [], idField: CONFIG.idField, home: null, shown: new Set() };
let parcelLayer = null, colorOf = () => '#888';
const labelGroup = L.layerGroup().addTo(map);

/* ---------- data adapters (GeoJSON / Shapefile / OGC API & WFS over PostGIS) ---------- */
const Adapters = {
  async geojson(url) { return normalize(await (await fetchOk(url)).json()); },
  async service(url) {
    if (/service=wfs/i.test(url)) {
      if (!/outputformat/i.test(url)) url += '&outputFormat=application%2Fjson';
      if (!/srsname/i.test(url)) url += '&srsName=EPSG:4326';
    }
    return normalize(await (await fetchOk(url)).json());
  },
  async file(file) {
    const buf = await file.arrayBuffer();
    if (/\.zip$/i.test(file.name)) {
      if (typeof shp === 'undefined') throw new Error('shpjs not loaded (needs internet)');
      return normalize(await shp(buf));
    }
    return normalize(JSON.parse(new TextDecoder().decode(buf)));
  },
  sample: async () => SAMPLE.parcels
};
async function fetchOk(url) { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r; }
function normalize(g) {
  if (Array.isArray(g)) g = { type: 'FeatureCollection', features: g.flatMap(x => x.features) };
  if (g.type === 'Feature') g = { type: 'FeatureCollection', features: [g] };
  if (g.type !== 'FeatureCollection') throw new Error('Not a GeoJSON FeatureCollection');
  g.features = g.features.filter(f => f.geometry && /Polygon/.test(f.geometry.type));
  if (!g.features.length) throw new Error('No polygon features found');
  const c = JSON.stringify(g.features[0].geometry.coordinates).match(/-?\d+\.?\d*/);
  if (c && Math.abs(+c[0]) > 180) toast('Coordinates look projected — reproject to EPSG:4326 (lon/lat).');
  return g;
}
async function load(src) {
  try {
    const fc = await (src.type === 'file' ? Adapters.file(src.file) : Adapters[src.type](src.url));
    setData(fc, src.type !== 'sample');
    $('#sampleTag').hidden = src.type !== 'sample';
    ['roads', 'zoning'].forEach(k => { const d = layerDefs[k]; d.visible = src.type === 'sample'; d.visible ? d.layer.addTo(map) : map.removeLayer(d.layer); }); // sample-only layers
    renderLayers();
    toast(fc.features.length.toLocaleString() + ' parcels loaded');
  } catch (e) { console.error(e); toast('Load failed: ' + e.message); }
}

/* ---------- parcel layer ---------- */
function setData(fc, fit = true) {
  clearFilters(false); state.sel.clear();
  if (parcelLayer) map.removeLayer(parcelLayer);
  state.layers.clear(); state.byId.clear();
  const first = fc.features[0].properties || {};
  P = PROFILES.find(p => p.match(first)) || {};
  state.idField = (P.id && P.id in first ? P.id : CONFIG.idFallbacks.find(k => k in first)) || null;
  fc.features.forEach((f, i) => { f.properties = f.properties || {}; f.properties.__id = String(state.idField ? f.properties[state.idField] : (f.id ?? i + 1)); });
  state.features = fc.features;
  P = { ...inferProfile(fc.features), ...P };
  state.allCols = Object.keys(first).filter(k => k !== '__id' && !(P.hidden || []).includes(k));
  state.profKey = P.name + ':' + state.allCols.length;
  let saved; try { saved = JSON.parse(localStorage.getItem('cols:' + state.profKey)); } catch (e) { }
  state.cols = (saved || P.columns || []).filter(c => state.allCols.includes(c)); if (state.cols.length < 2) state.cols = state.allCols.slice(0, 8);
  state.sort = null;
  $('#lblUse').textContent = P.categoryLabel || 'Category'; $('#lblStatus').textContent = P.statusLabel || 'Status'; $('#areaUnit').textContent = P.areaUnit || '';
  $('#fUse').parentElement.hidden = !P.category; $('#fStatus').parentElement.hidden = !P.status; $('#fArea').parentElement.hidden = !P.area;
  const cats = [...new Set(fc.features.map(f => f.properties[P.category]).filter(v => v != null))].sort();
  colorOf = v => CONFIG.colors[v] || CONFIG.palette[Math.max(0, cats.indexOf(v)) % CONFIG.palette.length];
  fillSelect('#fUse', cats); fillSelect('#fStatus', [...new Set(fc.features.map(f => f.properties[P.status]).filter(v => v != null))].sort());
  const areas = fc.features.map(f => +f.properties[P.area] || 0).sort((x, y) => x - y), mx = areas[Math.floor(areas.length * .97)] || 0; // slider capped at 97th percentile (outliers)
  const stp = Math.pow(10, Math.floor(Math.log10(Math.max(mx, 1) / 100))); $('#fArea').max = Math.ceil(mx / stp / 10) * stp * 10; $('#fArea').step = stp;

  parcelLayer = L.geoJSON(fc, {
    pane: 'p_parcels',
    style: f => styleFor(f.properties.__id),
    onEachFeature: (f, l) => {
      const id = f.properties.__id; state.layers.set(id, l); state.byId.set(id, f);
      l.bindTooltip(esc(id), { sticky: true, direction: 'top' });
      l.on({
        click: e => { L.DomEvent.stopPropagation(e); select(id, { additive: e.originalEvent.ctrlKey || e.originalEvent.metaKey || e.originalEvent.shiftKey, popup: e.latlng }); },
        mouseover: () => { state.hover = id; restyle(id); },
        mouseout: () => { state.hover = null; restyle(id); }
      });
    }
  });
  if (layerDefs.parcels.visible) parcelLayer.addTo(map);
  state.home = parcelLayer.getBounds();
  if (fit) goHome();
  buildLegend(); applyFilters();
}
function fillSelect(sel, vals) { $(sel).innerHTML = '<option value="">All</option>' + vals.map(v => `<option>${esc(v)}</option>`).join(''); }
function styleFor(id) {
  const f = state.byId.get(id); const p = f ? f.properties : {};
  const sel = state.sel.has(id), hov = state.hover === id;
  return { color: sel ? '#ffb300' : hov ? '#fff' : '#1b2a41', weight: sel ? 3.5 : hov ? 2.5 : 1, fillColor: colorOf(p[P.category]), fillOpacity: sel ? .85 : hov ? .75 : .55 };
}
function restyle(id) { const l = state.layers.get(id); if (!l) return; l.setStyle(styleFor(id)); if (state.sel.has(id)) l.bringToFront(); }
function goHome() { if (state.home && state.home.isValid()) map.fitBounds(state.home, { padding: [20, 20] }); }

/* ---------- other layers + layer manager ---------- */
const layerDefs = {
  parcels: { name: 'Parcels', visible: true, opacity: 1, swatch: '#4c9be8' },
  roads: { name: 'Roads', visible: true, opacity: 1, swatch: '#e0a400' },
  zoning: { name: 'Zoning', visible: true, opacity: .35, swatch: '#8d6bd1' }
};
let order = ['parcels', 'roads', 'zoning']; // top → bottom
const zoneColor = { Commercial: '#e8554c', Industrial: '#8d6bd1', 'Mixed Use': '#f0a030', Residential: '#4c9be8' };
Object.keys(layerDefs).forEach(k => map.createPane('p_' + k));
layerDefs.roads.layer = L.geoJSON(SAMPLE.roads, { pane: 'p_roads', interactive: false, style: f => ({ color: f.properties.class === 'arterial' ? '#e0a400' : '#9aa3b2', weight: f.properties.class === 'arterial' ? 6 : 4, opacity: .9 }) });
layerDefs.zoning.layer = L.geoJSON(SAMPLE.zoning, { pane: 'p_zoning', interactive: false, style: f => ({ color: zoneColor[f.properties.zone], weight: 1, fillColor: zoneColor[f.properties.zone], fillOpacity: .8 }) });
function layerOf(k) { return k === 'parcels' ? parcelLayer : layerDefs[k].layer; }
function applyOrder() { order.forEach((k, i) => map.getPane('p_' + k).style.zIndex = 400 + (order.length - i)); }
function renderLayers() {
  const ul = $('#layerList'); ul.innerHTML = '';
  order.forEach((k, i) => {
    const d = layerDefs[k], li = document.createElement('li'); li.draggable = true; li.dataset.k = k;
    li.innerHTML = `<div class="lhead"><input type="checkbox" ${d.visible ? 'checked' : ''} style="width:auto" aria-label="Toggle ${d.name}"><span class="sw" style="background:${d.swatch}"></span><span class="name">${d.name}</span><button data-d="-1" title="Move up">▲</button><button data-d="1" title="Move down">▼</button></div>
      <div class="lop"><span>Opacity</span><input type="range" min="0" max="1" step=".05" value="${d.opacity}"><span>${Math.round(d.opacity * 100)}%</span></div>`;
    li.querySelector('input[type=checkbox]').onchange = e => { d.visible = e.target.checked; const l = layerOf(k); if (l) e.target.checked ? l.addTo(map) : map.removeLayer(l); };
    li.querySelector('input[type=range]').oninput = e => { d.opacity = +e.target.value; map.getPane('p_' + k).style.opacity = d.opacity; e.target.nextElementSibling.textContent = Math.round(d.opacity * 100) + '%'; };
    li.querySelectorAll('button').forEach(b => b.onclick = () => { const j = i + +b.dataset.d; if (j < 0 || j >= order.length) return; [order[i], order[j]] = [order[j], order[i]]; applyOrder(); renderLayers(); });
    li.ondragstart = e => { e.dataTransfer.setData('text/plain', k); li.classList.add('drag'); };
    li.ondragend = () => li.classList.remove('drag');
    li.ondragover = e => e.preventDefault();
    li.ondrop = e => { e.preventDefault(); const from = e.dataTransfer.getData('text/plain'); if (from === k) return; order.splice(order.indexOf(from), 1); order.splice(order.indexOf(k), 0, from); applyOrder(); renderLayers(); };
    ul.appendChild(li);
  });
}
Object.keys(layerDefs).forEach(k => { map.getPane('p_' + k).style.opacity = layerDefs[k].opacity; });
['roads', 'zoning'].forEach(k => layerDefs[k].layer.addTo(map));
applyOrder(); renderLayers();

/* ---------- filtering ---------- */
function matches(f) {
  const p = f.properties;
  if (state.use && p[P.category] !== state.use) return false;
  if (state.status && p[P.status] !== state.status) return false;
  if (state.minArea && (+p[P.area] || 0) < state.minArea) return false;
  if (state.q) { const q = state.q.toLowerCase(); if (!(p.__id.toLowerCase().includes(q) || (P.search || []).some(k => String(p[k] ?? '').toLowerCase().includes(q)))) return false; }
  return true;
}
function applyFilters() {
  state.shown = new Set();
  state.features.forEach(f => {
    const id = f.properties.__id, l = state.layers.get(id), ok = matches(f);
    if (ok) state.shown.add(id);
    if (ok && !parcelLayer.hasLayer(l)) parcelLayer.addLayer(l);
    if (!ok && parcelLayer.hasLayer(l)) parcelLayer.removeLayer(l);
  });
  $('#statusCount').textContent = state.shown.size.toLocaleString() + ' / ' + state.features.length.toLocaleString() + ' parcels';
  buildLegend(); renderTable(); updateLabels();
}
function clearFilters(apply = true) {
  Object.assign(state, { q: '', use: '', status: '', minArea: 0 });
  $('#search').value = ''; $('#fUse').value = ''; $('#fStatus').value = ''; $('#fArea').value = 0; $('#areaVal').textContent = 0; $('#suggest').hidden = true;
  if (apply && parcelLayer) { const old = [...state.sel]; state.sel.clear(); old.forEach(restyle); applyFilters(); renderDetails(); }
}
$('#btnClear').onclick = () => { clearFilters(); map.closePopup(); };
$('#fUse').onchange = e => { state.use = e.target.value; applyFilters(); };
$('#fStatus').onchange = e => { state.status = e.target.value; applyFilters(); };
$('#fArea').oninput = e => { state.minArea = +e.target.value; $('#areaVal').textContent = state.minArea.toLocaleString(undefined, { maximumFractionDigits: 2 }); applyFilters(); };
$('#search').oninput = e => {
  state.q = e.target.value.trim(); applyFilters();
  const box = $('#suggest'), m = state.q ? state.features.filter(f => state.shown.has(f.properties.__id)).slice(0, 6) : [];
  box.hidden = !m.length;
  box.innerHTML = m.map(f => `<div data-id="${esc(f.properties.__id)}"><b>${esc(f.properties.__id)}</b> <span class="hint">${esc(f.properties.owner || '')}</span></div>`).join('');
};
$('#search').onkeydown = e => { if (e.key === 'Enter' && state.shown.size) { state.shown.size === 1 ? select([...state.shown][0], { zoom: true }) : zoomToIds([...state.shown]); $('#suggest').hidden = true; if (isMobile()) app.classList.remove('left-open'); } };
$('#suggest').onclick = e => { const d = e.target.closest('[data-id]'); if (d) { select(d.dataset.id, { zoom: true }); $('#suggest').hidden = true; if (isMobile()) app.classList.remove('left-open'); } };

/* ---------- selection ---------- */
function select(id, o = {}) {
  const prev = [...state.sel];
  if (o.additive) state.sel.has(id) ? state.sel.delete(id) : state.sel.add(id);
  else state.sel = new Set([id]);
  new Set([...prev, ...state.sel]).forEach(restyle);
  if (o.zoom) zoomToIds([id]);
  if (o.popup && state.sel.size === 1) {
    const p = state.byId.get(id).properties;
    L.popup({ closeButton: true }).setLatLng(o.popup).setContent(`<b>${esc(id)}</b><br>${esc(p[P.owner] ?? '')}<br>${esc(p[P.category] ?? '')}${P.area ? ' · ' + esc(fmt('a', p[P.area])) + ' ' + esc(P.areaUnit || '') : ''}<br><a href="#" id="popDet">Details ›</a>`).openOn(map);
    setTimeout(() => { const a = $('#popDet'); if (a) a.onclick = ev => { ev.preventDefault(); app.classList.add('right-open'); if (isMobile()) app.classList.remove('left-open', 'table-open'); }; });
  }
  renderDetails(); syncTableSel(o.fromTable ? null : id);
}
function zoomToIds(ids) {
  const b = L.latLngBounds([]); ids.forEach(i => { const l = state.layers.get(i); if (l) b.extend(l.getBounds()); });
  if (b.isValid()) map.flyToBounds(b, { maxZoom: 20, padding: [60, 60], duration: .6 });
}

/* ---------- details & legend ---------- */
function renderDetails() {
  const box = $('#details'), ids = [...state.sel];
  if (!ids.length) { box.innerHTML = '<p class="hint">Click a parcel on the map or a row in the table. Ctrl/Shift-click for multi-select.</p>'; return; }
  if (ids.length === 1) {
    const p = state.byId.get(ids[0]).properties;
    box.innerHTML = `<h3>${esc(ids[0])}</h3><table>${Object.keys(p).filter(k => k !== '__id' && !(P.hidden || []).includes(k) && fmt(k, p[k]) !== '').map(k => `<tr><td>${esc(prettify(k))}</td><td>${cellHtml(k, p[k])}</td></tr>`).join('')}</table>
      <div class="dbtns"><button class="btn" id="dZoom">Zoom to</button><button class="btn ghost" id="dCopy">Copy GeoJSON</button></div>`;
    $('#dZoom').onclick = () => zoomToIds(ids);
    $('#dCopy').onclick = () => navigator.clipboard.writeText(JSON.stringify(state.byId.get(ids[0]))).then(() => toast('Copied'), () => toast('Copy blocked by browser'));
  } else {
    const fs = ids.map(i => state.byId.get(i).properties), sum = k => fs.reduce((a, p) => a + (+p[k] || 0), 0);
    box.innerHTML = `<h3>${ids.length} parcels selected</h3><table>${P.area ? `<tr><td>Total area</td><td>${sum(P.area).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${esc(P.areaUnit || '')}</td></tr>` : ''}${P.value ? `<tr><td>Total ${esc(prettify(P.value).toLowerCase())}</td><td>${esc(fmt(P.value, sum(P.value)))}</td></tr>` : ''}<tr><td>IDs</td><td>${ids.slice(0, 30).map(esc).join(', ')}${ids.length > 30 ? '…' : ''}</td></tr></table>
      <div class="dbtns"><button class="btn" id="dZoom">Zoom to</button><button class="btn ghost" id="dClr">Deselect</button></div>`;
    $('#dZoom').onclick = () => zoomToIds(ids);
    $('#dClr').onclick = () => { const old = ids; state.sel.clear(); old.forEach(restyle); renderDetails(); syncTableSel(); };
  }
}
function buildLegend() {
  const counts = {}; state.features.forEach(f => { if (state.shown.has(f.properties.__id) || !state.shown.size && !state.q) { const v = f.properties[P.category]; counts[v] = (counts[v] || 0) + 1; } });
  $('#legend').innerHTML = Object.keys(counts).sort().map(v => `<div class="lg ${state.use === v ? 'on' : ''}" data-v="${esc(v)}"><span class="sw" style="background:${colorOf(v)}"></span>${esc(v)}<span class="n">${counts[v].toLocaleString()}</span></div>`).join('')
    + '<div class="lg" style="cursor:default"><span class="sw" style="background:#ffb300"></span>Selected</div>';
}
$('#legend').onclick = e => { const d = e.target.closest('[data-v]'); if (!d) return; state.use = state.use === d.dataset.v ? '' : d.dataset.v; $('#fUse').value = state.use; applyFilters(); };

/* ---------- attribute table ---------- */
function tableRows() {
  let rows = state.features.filter(f => state.shown.has(f.properties.__id));
  if ($('#onlySel').checked) rows = rows.filter(f => state.sel.has(f.properties.__id));
  if ($('#inView').checked) { const b = map.getBounds(); rows = rows.filter(f => b.intersects(state.layers.get(f.properties.__id).getBounds())); }
  if (state.sort) { const { key, dir } = state.sort; rows = [...rows].sort((a, b) => { const x = a.properties[key], y = b.properties[key]; return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''), undefined, { numeric: true })) * dir; }); }
  return rows;
}
let tblRaf;
function renderTable() { clearTimeout(tblRaf); tblRaf = setTimeout(drawTable, 30); }
function drawTable() {
  const rows = tableRows(), MAX = 3000, cols = state.cols;
  $('#tbl thead').innerHTML = '<tr>' + cols.map(c => `<th data-k="${esc(c)}">${esc(prettify(c))}${state.sort && state.sort.key === c ? (state.sort.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('') + '</tr>';
  $('#tbl tbody').innerHTML = rows.slice(0, MAX).map(f => `<tr data-id="${esc(f.properties.__id)}" class="${state.sel.has(f.properties.__id) ? 'sel' : ''}">${cols.map(c => `<td>${cellHtml(c, f.properties[c])}</td>`).join('')}</tr>`).join('');
  $('#tblCount').textContent = rows.length.toLocaleString() + ' rows' + (rows.length > MAX ? ` (showing ${MAX})` : '');
}
function syncTableSel(scrollId) {
  if ($('#onlySel').checked) return renderTable();
  document.querySelectorAll('#tbl tbody tr').forEach(tr => tr.classList.toggle('sel', state.sel.has(tr.dataset.id)));
  if (scrollId) { const tr = [...document.querySelectorAll('#tbl tbody tr')].find(t => t.dataset.id === scrollId); tr && tr.scrollIntoView({ block: 'nearest' }); }
}
$('#tbl thead').onclick = e => { const th = e.target.closest('th'); if (!th) return; const k = th.dataset.k; state.sort = { key: k, dir: state.sort && state.sort.key === k ? -state.sort.dir : 1 }; renderTable(); };
$('#tbl tbody').onclick = e => { if (e.target.closest('a')) return; const tr = e.target.closest('tr'); if (!tr) return; const add = e.ctrlKey || e.metaKey || e.shiftKey; select(tr.dataset.id, { additive: add, zoom: !add, fromTable: true }); if (isMobile() && !add) app.classList.remove('table-open'); };
const pick = $('#colPick');
function drawPicker() {
  const q = ($('#colQ').value || '').toLowerCase();
  $('#colList').innerHTML = state.allCols.filter(c => prettify(c).toLowerCase().includes(q) || c.toLowerCase().includes(q)).map(c => `<label class="inline"><input type="checkbox" data-c="${esc(c)}" ${state.cols.includes(c) ? 'checked' : ''}> ${esc(prettify(c))}</label>`).join('');
}
function saveCols() { try { localStorage.setItem('cols:' + state.profKey, JSON.stringify(state.cols)); } catch (e) { } }
$('#btnCols').onclick = () => { pick.hidden = !pick.hidden; if (!pick.hidden) { $('#colQ').value = ''; drawPicker(); } };
$('#colQ').oninput = drawPicker;
$('#colList').onchange = e => { const c = e.target.dataset.c; if (!c) return; state.cols = e.target.checked ? state.allCols.filter(x => state.cols.includes(x) || x === c) : state.cols.filter(x => x !== c); saveCols(); renderTable(); };
$('#colAll').onclick = () => { state.cols = [...state.allCols]; saveCols(); drawPicker(); renderTable(); };
$('#colReset').onclick = () => { try { localStorage.removeItem('cols:' + state.profKey); } catch (e) { } state.cols = (P.columns || state.allCols).filter(c => state.allCols.includes(c)); drawPicker(); renderTable(); };
$('#colClose').onclick = () => pick.hidden = true;
$('#inView').onchange = $('#onlySel').onchange = renderTable;
map.on('moveend', () => { if ($('#inView').checked) renderTable(); updateLabels(); });
$('#btnCsv').onclick = () => {
  const rows = tableRows(), cols = state.cols, q = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
  const csv = [cols.join(','), ...rows.map(f => cols.map(c => q(f.properties[c])).join(','))].join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'parcels.csv'; a.click();
};

/* ---------- parcel ID labels at high zoom ---------- */
function updateLabels() {
  labelGroup.clearLayers();
  if (!parcelLayer || map.getZoom() < 19 || !layerDefs.parcels.visible) return;
  const b = map.getBounds(); let n = 0;
  for (const id of state.shown) {
    const l = state.layers.get(id), c = l.getBounds().getCenter();
    if (!b.contains(c)) continue; if (++n > 400) break;
    L.marker(c, { pane: 'labels', interactive: false, icon: L.divIcon({ className: '', html: `<span class="leaflet-tooltip pid-label" style="position:static;transform:translate(-50%,-50%);display:inline-block">${esc(id)}</span>`, iconSize: [0, 0] }) }).addTo(labelGroup);
  }
}

/* ---------- panels / data sources ---------- */
const toggle = c => { app.classList.toggle(c); if (isMobile()) (c === 'table-open' ? ['left-open', 'right-open'] : [c === 'left-open' ? 'right-open' : 'left-open']).forEach(o => app.classList.remove(o)); };
$('#btnLeft').onclick = () => toggle('left-open'); $('#btnRight').onclick = () => toggle('right-open'); $('#btnTable').onclick = () => toggle('table-open');
$('#scrim').onclick = () => app.classList.remove('left-open', 'right-open');
if (isMobile()) app.classList.remove('left-open', 'right-open', 'table-open');
$('#btnFile').onclick = () => $('#file').click();
$('#file').onchange = e => { const f = e.target.files[0]; if (f) load({ type: 'file', file: f }); e.target.value = ''; };
$('#btnUrl').onclick = () => { const u = $('#urlIn').value.trim(); if (u) load({ type: /\.(geo)?json(\?|$)/i.test(u) && !/items|wfs/i.test(u) ? 'geojson' : 'service', url: u }); };
$('#btnRiver').onclick = () => load({ type: 'geojson', url: 'riverfront_parcels.geojson' });
$('#btnDemo').onclick = () => load({ type: 'geojson', url: 'waukesha_parcels.geojson' });
$('#btnSample').onclick = () => load({ type: 'sample' });
map.on('click', () => { /* click on empty map clears selection */
  if (!state.sel.size) return; const old = [...state.sel]; state.sel.clear(); old.forEach(restyle); renderDetails(); syncTableSel();
});

load(CONFIG.source);

if (location.protocol === 'file:') { // OSM blocks tiles without a Referer and fetch() of local data is blocked, so file:// cannot work
  const w = document.createElement('div');
  w.style.cssText = 'position:fixed;z-index:9999;left:50%;top:60px;transform:translateX(-50%);background:#b00020;color:#fff;padding:10px 16px;border-radius:8px;max-width:90vw;box-shadow:0 2px 10px rgba(0,0,0,.4)';
  w.innerHTML = 'Opened as a file: basemaps and data will not load. Run <b>start.bat</b> (parcel folder) or <code>python -m http.server</code> and open http://localhost:8780/index.html';
  document.body.appendChild(w);
}
