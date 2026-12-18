# Utility Dashboard (Georgetown, TX water + wastewater)

Leaflet + Chart.js, no backend. Data: `../utility/*.geojson` (see `../utility/PLAN.md` for sources, gaps and the roadmap).

Run (must be served over HTTP; run from the `webgis-sample` folder so `../utility` is reachable):

    cd C:\RMTPROJECTS\dataengineering\webgis-sample
    python -m http.server 8790

Then open: **http://localhost:8790/utility-dashboard/index.html**

Selecting: click or tap a pipe, hydrant, leak or zone (7 px tolerance, 14 px on touch); Ctrl/Shift-click adds more; click empty map to clear.

## Features
- Water / Wastewater / Both presets; layers: water mains, wastewater gravity mains, hydrants, pressure zones, reported leaks
- Left panel: layer visibility, opacity, reorder (▲▼), **Legend ON/OFF** (top bar; remembered in the browser), "Style by" per layer
  (diameter, material, zone, owner, age...). Click a legend class (or a chart bar) to filter map + table + KPIs; click again to clear.
- KPI strip, per-layer attribute table (sort, column picker, only in view / selected, CSV), details panel, 3 linked charts
- Search box filters all layers by street / address / asset ID
- Responsive: panels become drawers below 820 px

## Extending
Add an entry to `LAYERS` in `app.js` (file, geometry, style options, search fields, table columns). Planned next: saved views,
login and notes (Supabase) - see `../utility/PLAN.md`.

run python -m http.server 8790