// Synthetic sample dataset (fictional parcels). Replace via the "Data sources" panel or CONFIG.source in app.js.
(function () {
  const ORIGIN = [41.8000, -94.1000], ROT = 12 * Math.PI / 180;
  const mLat = 110540, mLng = 111320 * Math.cos(ORIGIN[0] * Math.PI / 180);
  const pt = (x, y) => { // local metres -> [lng, lat]
    const rx = x * Math.cos(ROT) - y * Math.sin(ROT), ry = x * Math.sin(ROT) + y * Math.cos(ROT);
    return [+(ORIGIN[1] + rx / mLng).toFixed(7), +(ORIGIN[0] + ry / mLat).toFixed(7)];
  };
  const rect = (x, y, w, h) => [[pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h), pt(x, y)]];
  // geodesic-accurate polygon area (m²) via equirectangular shoelace about the ring centroid
  const ringArea = r => { let a = 0; for (let k = 0; k < r.length - 1; k++) { const [x1, y1] = [(r[k][0] - ORIGIN[1]) * mLng, (r[k][1] - ORIGIN[0]) * mLat], [x2, y2] = [(r[k + 1][0] - ORIGIN[1]) * mLng, (r[k + 1][1] - ORIGIN[0]) * mLat]; a += x1 * y2 - x2 * y1; } return Math.round(Math.abs(a) / 2); };
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const owners = ['A. Mwangi', 'B. Otieno', 'C. Kamau', 'D. Wanjiru', 'E. Achieng', 'F. Njoroge', 'Greenfield Ltd', 'Sunrise Holdings', 'City Council', 'H. Odhiambo', 'I. Mutua', 'Riverside Trust'];
  const streets = ['Acacia Ave', 'Baobab Rd', 'Cedar Lane', 'Dune St', 'Elm Close'];
  const COLS = 5, ROWS = 4, BW = 160, BH = 120, ST = 20, PW = 40, PH = 40;
  const parcels = [], zoning = [], roads = [];
  const zoneOf = (c, r) => (r === 0 ? 'Commercial' : c >= 3 ? 'Industrial' : r === ROWS - 1 ? 'Mixed Use' : 'Residential');
  const use = { Commercial: ['Commercial', 'Commercial', 'Mixed Use'], Industrial: ['Industrial', 'Industrial', 'Commercial'], 'Mixed Use': ['Mixed Use', 'Residential', 'Commercial'], Residential: ['Residential', 'Residential', 'Residential', 'Agricultural', 'Public'] };
  let n = 1;
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) {
    const bx = c * (BW + ST), by = r * (BH + ST), zone = zoneOf(c, r);
    zoning.push({ type: 'Feature', properties: { zone_id: 'Z-' + (c * ROWS + r + 1), zone }, geometry: { type: 'Polygon', coordinates: rect(bx - 5, by - 5, BW + 10, BH + 10) } });
    for (let i = 0; i < BW / PW; i++) for (let j = 0; j < BH / PH; j++) {
      const w = PW, h = PH, ring = rect(bx + i * PW, by + j * PH, w, h)[0], area = ringArea(ring);
      const lu = pick(use[zone]);
      parcels.push({
        type: 'Feature',
        properties: {
          parcel_id: 'P-' + String(n++).padStart(4, '0'),
          owner: pick(owners),
          address: (10 + Math.floor(rnd() * 90)) + ' ' + streets[c % streets.length],
          land_use: lu, zoning: zone,
          area_m2: area,
          assessed_value: Math.round(area * (lu === 'Commercial' ? 220 : lu === 'Industrial' ? 150 : lu === 'Agricultural' ? 40 : 110) / 100) * 100,
          status: rnd() < .08 ? 'Disputed' : rnd() < .2 ? 'Pending' : 'Registered',
          year_registered: 1985 + Math.floor(rnd() * 40)
        },
        geometry: { type: 'Polygon', coordinates: [ring] }
      });
    }
  }
  for (let c = 0; c <= COLS; c++) roads.push({ type: 'Feature', properties: { name: streets[c % streets.length], class: 'street' }, geometry: { type: 'LineString', coordinates: [pt(c * (BW + ST) - ST / 2 - 5, -15), pt(c * (BW + ST) - ST / 2 - 5, ROWS * (BH + ST))] } });
  for (let r = 0; r <= ROWS; r++) roads.push({ type: 'Feature', properties: { name: 'Road ' + (r + 1), class: r % 2 ? 'street' : 'arterial' }, geometry: { type: 'LineString', coordinates: [pt(-15, r * (BH + ST) - ST / 2 - 5), pt(COLS * (BW + ST), r * (BH + ST) - ST / 2 - 5)] } });
  const fc = f => ({ type: 'FeatureCollection', features: f });
  window.SAMPLE = { parcels: fc(parcels), zoning: fc(zoning), roads: fc(roads), center: ORIGIN };
})();
