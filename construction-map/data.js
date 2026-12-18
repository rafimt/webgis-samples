// Fictional sample site, laid out in metres from CENTER and rotated, so no real buildings are implied.
const CENTER = [-97.6900, 30.6420], ROT = 18 * Math.PI / 180, MAXWEEK = 12;
const xy = (x, y) => {
  const rx = x * Math.cos(ROT) - y * Math.sin(ROT), ry = x * Math.sin(ROT) + y * Math.cos(ROT);
  return [CENTER[0] + rx / (111320 * Math.cos(CENTER[1] * Math.PI / 180)), CENTER[1] + ry / 110574];
};
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]].map(p => xy(...p));
const circ = (cx, cy, r, n = 48) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * 2 * Math.PI; return xy(cx + r * Math.cos(t), cy + r * Math.sin(t)); });
const poly = ring => ({ type: 'Polygon', coordinates: [ring] });
const pt = (x, y) => ({ type: 'Point', coordinates: xy(x, y) });

const SITE = { type: 'Feature', properties: { name: 'Riverside Commons (sample site)' }, geometry: poly(rect(-170, -120, 340, 250)) };

// weight = share of total contract value; start/dur in weeks
const ZONES = [
  { id: 'Z-A', name: 'Site prep & earthworks', trade: 'Civil', weight: 15, start: 0, dur: 3, geometry: poly(rect(-150, -100, 140, 90)) },
  { id: 'Z-D', name: 'Underground utilities', trade: 'Utilities', weight: 15, start: 1, dur: 4, geometry: poly(rect(-150, 10, 70, 90)) },
  { id: 'Z-B', name: 'Block 1 foundations', trade: 'Concrete', weight: 25, start: 2, dur: 4, geometry: poly(rect(0, -100, 150, 90)) },
  { id: 'Z-C', name: 'Block 1 structure', trade: 'Structure', weight: 30, start: 5, dur: 6, geometry: poly(rect(0, 10, 150, 90)) },
  { id: 'Z-E', name: 'Parking & paving', trade: 'Paving', weight: 15, start: 9, dur: 3, geometry: poly(rect(-70, 10, 60, 90)) }
];
const LAYDOWN = [
  { id: 'L-1', name: 'Rebar & formwork yard', geometry: poly(rect(-150, 103, 110, 18)) },
  { id: 'L-2', name: 'Pipe & precast storage', geometry: poly(rect(30, 103, 120, 18)) }
];
const HAZARDS = [
  { id: 'H-1', name: 'Open excavation', note: 'Edge protection and spotter required', geometry: poly(rect(-130, -88, 55, 45)) },
  { id: 'H-2', name: 'Crane swing radius', note: 'No entry while the crane is lifting', geometry: poly(circ(75, 0, 40)) },
  { id: 'H-3', name: 'Overhead power line corridor', note: 'Keep 10 ft clear; no raised booms', geometry: poly(rect(-170, 122, 340, 8)) }
];
const EQUIP = [
  { id: 'TC-1', type: 'Tower crane', status: 'Active', operator: 'M. Alvarez', updated: '08:42', geometry: pt(75, 0) },
  { id: 'EX-12', type: 'Excavator', status: 'Active', operator: 'J. Brooks', updated: '08:40', geometry: pt(-100, -65) },
  { id: 'EX-07', type: 'Excavator', status: 'Idle', operator: 'T. Nguyen', updated: '08:15', geometry: pt(-115, 45) },
  { id: 'DT-3', type: 'Dump truck', status: 'Active', operator: 'R. Patel', updated: '08:43', geometry: pt(-60, -20) },
  { id: 'DT-5', type: 'Dump truck', status: 'Idle', operator: 'S. Kim', updated: '07:58', geometry: pt(-30, 0) },
  { id: 'CP-1', type: 'Concrete pump', status: 'Active', operator: 'D. Okafor', updated: '08:41', geometry: pt(40, -45) },
  { id: 'LD-2', type: 'Wheel loader', status: 'Maintenance', operator: 'Workshop', updated: '06:30', geometry: pt(-120, 95) },
  { id: 'CO-1', type: 'Compactor', status: 'Active', operator: 'L. Rossi', updated: '08:39', geometry: pt(-40, 55) },
  { id: 'SO-1', type: 'Site office', status: 'Active', operator: '—', updated: '—', geometry: pt(150, 110) }
];
// createdWeek / closedWeek drive the timeline; closedWeek null = still open
const ISSUES = [
  { id: 'I-1', type: 'Safety', severity: 'High', note: 'Missing edge protection on north side of excavation', assigned: 'J. Brooks', createdWeek: 2, closedWeek: 4, geometry: pt(-100, -45) },
  { id: 'I-2', type: 'Quality', severity: 'Medium', note: 'Rebar spacing out of tolerance, footing F-4', assigned: 'D. Okafor', createdWeek: 4, closedWeek: 6, geometry: pt(40, -60) },
  { id: 'I-3', type: 'Safety', severity: 'High', note: 'Crane swing zone not barricaded', assigned: 'M. Alvarez', createdWeek: 5, closedWeek: null, geometry: pt(75, -35) },
  { id: 'I-4', type: 'Delay', severity: 'Medium', note: 'Concrete delivery late, pump idle', assigned: 'Dispatch', createdWeek: 6, closedWeek: 7, geometry: pt(40, -40) },
  { id: 'I-5', type: 'Material', severity: 'Low', note: 'Rebar bundles stored on bare ground', assigned: 'Yard crew', createdWeek: 6, closedWeek: null, geometry: pt(-120, 110) },
  { id: 'I-6', type: 'Quality', severity: 'Medium', note: 'Utility trench backfill failed compaction test', assigned: 'L. Rossi', createdWeek: 3, closedWeek: 5, geometry: pt(-115, 60) },
  { id: 'I-7', type: 'Safety', severity: 'Medium', note: 'Silt fence damaged after rain', assigned: 'Civil crew', createdWeek: 7, closedWeek: null, geometry: pt(-160, -60) },
  { id: 'I-8', type: 'Delay', severity: 'High', note: 'Inspection hold before Block 1 slab pour', assigned: 'Site manager', createdWeek: 8, closedWeek: null, geometry: pt(80, 60) }
];
