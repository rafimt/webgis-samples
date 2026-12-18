# Utility Service Dashboard — plan and UI design

## 1. Dataset: Georgetown Utility Systems (Georgetown, Texas) — water & wastewater network

Source: City of Georgetown public ArcGIS REST services (`gis.georgetowntexas.gov/arcgis/rest/services/GUS/…`),
downloaded as GeoJSON (EPSG:4326) with coded values decoded to text. **No license text is published by the service — check the city's
open-data terms before redistributing.** Re-download with `dl.py` logic (paged `/query?...&f=geojson`).

| File | Geometry | Features | Key attributes |
|---|---|---|---|
| `water_mains.geojson` | line | 36,186 | DIAMETER (in), MATERIAL, ZONENAME (pressure plane), WATERTYPE (potable/reuse/raw), TRANSMISS, STATUS, OWNER/MANAGER, INSTALLDATE, ST_Name, Shape.STLength() |
| `wastewater_gravity_mains.geojson` | line | 14,205 | DIAMETER, MATERIAL, ZONENAME (sewer basin), EAM_CAT, EARZ_PH, OWNER, ADDRESS, LENGTH |
| `hydrants.geojson` | point | 9,210 | MNFCTR, FH_MFG_DT (year), OWNER (GUS/Private/Jonah SUD), EAM_CAT (flow-class color), ADDRESS |
| `pressure_zones.geojson` | polygon | 61 | ZONENAME, HGL, GRND_EL_HI/LO, Pressure_Zone |
| `water_leaks.geojson` | point | 81 | Comment, created_date, WO_Num, Waterloss, Cost (2023 records, sparsely filled) |

Known data gaps (design for them, don't hide them): `INSTALLDATE` exists on only ~21 % of mains (all 2015+), `MATERIAL` is
"UNKNOWN" for ~18 %, wastewater `LINEDYEAR`/`SLOPE` are empty, leak cost/loss are mostly null, and
`Shape.STLength()` is in **feet** (ratio to geodesic length = 3.28). Water mains `DIAMETER` is numeric except 194 text values
(`3/4`, `1 1/2`, `2 1/2`, `UNKNOWN`) — keep them as text-safe in the table.

Other layers on the same server if you want to extend: valves (13.5 k), manholes (13.3 k), water meters, stormwater, electric.

## 2. UI description (desktop; tablet/mobile collapse panels to drawers)

```
┌────────────────────────────────────────────────────────────────────────────────────────┐
│ ◧ GUS Utility Dashboard   [Water ▾ | Wastewater | Both]   🔍 search   ⚙  👤 Rafi ▾    │ top bar
├───────────────┬───────────────────────────────────────────────────────┬────────────────┤
│ LAYERS+LEGEND │  KPI strip:  3,937 mi mains │ 9,210 hydrants │ 81 leaks │  DETAILS       │
│ [Legend  ◉ON ]│               % unknown material │ avg hydrant age     │  Pipe W-100…   │
│               ├───────────────────────────────────────────────────────┤  Diameter 8"   │
│ ☑ Water mains │                                                       │  Material PVC  │
│   ━ ≤4"  ━ 6" │                       M A P                           │  Zone 980      │
│   ━ 8"  ━ 12" │         (pipes colored/weighted by diameter,          │  [Zoom] [Flag] │
│   ━ ≥16"      │          hydrants clustered, zones as fill)           │  [Add note]    │
│ ☑ Sewer mains │                                                       ├────────────────┤
│ ☑ Hydrants    │  basemap switcher            zoom/home/locate         │  CHARTS        │
│ ☐ Pressure    │                                                       │  length by dia │
│   zones       │                                                       │  material mix  │
│ ☑ Leaks       ├───────────────────────────────────────────────────────┤  by zone       │
│ opacity ▬▬●▬  │ ATTRIBUTE TABLE  [Water mains ▾] [Columns ▾] [CSV]   │                │
│ ▲▼ reorder    │ filter: material=PVC × zone=980 ×     rows linked to map                │
└───────────────┴───────────────────────────────────────────────────────┴────────────────┘
```

**Left panel — layer legend with on/off**
- One header switch **Legend ON/OFF** hides the whole left panel's legend swatches (compact mode shows only layer checkboxes), and an
  edge arrow collapses the panel completely. State is remembered per user.
- Each layer row: visibility checkbox, symbol swatch(es) from the active style, feature count, opacity slider, ▲▼ reorder.
- Legend entries are live: click a swatch (e.g. `8"`) to filter that class on map + table; counts update with current filters.
- "Style by" dropdown per layer (mains: diameter / material / pressure zone / install decade; hydrants: owner / flow class / age).
  Swatches and legend follow the chosen style.

**Center — map + table**
- KPI strip reacts to filters and map extent (total length mi, hydrants, % unknown material, oldest known hydrant year).
- Pipes drawn with Canvas renderer (50 k lines are too heavy for SVG); line weight scales with diameter. Hydrants clustered below zoom 15.
- Bottom attribute table switches per layer; columns come from a profile (same mechanism as the parcel app), sortable, exportable, linked
  to selection on map. "Only in view" and "only selected" toggles.

**Right panel — details & charts**
- Selected feature attributes (empty fields hidden, links clickable), actions: zoom, copy, **flag / add note** (needs login).
- Charts (Chart.js): length by diameter, material share, length per pressure zone; clicking a bar filters the map.

## 3. User database (what “users” can do and how to store it)

Utility *assets* stay read-only GeoJSON/PostGIS. The user database stores **who is looking and what they add**:

| Table | Purpose |
|---|---|
| `users` (id, email, name, role, created_at) | accounts; roles `viewer`, `editor`, `admin` |
| `saved_views` (id, user_id, name, map_center/zoom, layer_state, filters, basemap) | bookmarks + the user's legend on/off and layer order |
| `asset_notes` (id, user_id, layer, asset_id, text, status, created_at) | field notes / flags on a pipe or hydrant |
| `work_orders` (id, user_id, layer, asset_id, type, status, due, geometry) | optional inspection / repair tracking |
| `audit_log` (id, user_id, action, payload, ts) | who changed what |

Options, simplest first:
1. **No server (start here):** `localStorage` for saved views/legend preference; no login. Good for a single-user prototype.
2. **Supabase (recommended):** hosted Postgres + PostGIS, built-in auth (email / Google), row-level security (users see only their own
   views; editors can write notes), REST + realtime. Free tier is enough for this. Assets can be loaded into PostGIS too and served as
   vector tiles or via `pg_featureserv` / PostgREST RPC.
3. **Self-hosted:** PostgreSQL + PostGIS + a small API (FastAPI or Node/Express) + pg_featureserv/Martin for tiles. Most control, most ops work.
4. **Local file:** SQLite/GeoPackage with a tiny Flask API — fine for a desktop/offline deployment.

Never put database credentials in the browser; use the provider's public (anon) key together with row-level-security policies.

## 4. Build plan

| Phase | Deliverable |
|---|---|
| 1. Data + profiles | Profiles for the five layers (done: data in `utility/`); per-layer column/format config |
| 2. Map + legend | Multi-layer map (canvas lines, clustered hydrants), left panel with Legend ON/OFF, style-by dropdown, class-click filtering |
| 3. Table + KPIs + charts | Per-layer attribute table, KPI strip, 3 linked charts |
| 4. Saved views (local) | Save/restore layer state, legend toggle, filters in `localStorage`; share via URL hash |
| 5. Users | Supabase auth + `saved_views`, `asset_notes`; role-based UI (hide “add note” for viewers) |
| 6. Polish | Mobile drawers, print/PDF map export, performance pass (vector tiles if >100 k features), data refresh script |

Open decisions for you: (a) water only, wastewater only, or both in the first release; (b) Leaflet (consistent with the parcel app, canvas
handles ~50 k lines) vs. Mapbox/MapLibre GL (smoother at this size, data-driven styling, natural fit for your learning); (c) whether
users must log in at all in the first version.
