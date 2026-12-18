# Cadastral WebGIS (sample)

Leaflet-based parcel viewer: search, filters, layer manager (visibility / opacity / reorder),
clickable parcels with details, legend, linked attribute table (sort, filter, CSV export),
4 basemaps, geolocation, responsive desktop / tablet / mobile layout.

## Run
Needs Python 3 (any static web server works). It must be served over HTTP, not opened as a file.

    start.bat            (Windows: serves and opens the browser)
    python -m http.server 8780   then open http://localhost:8780/index.html

Internet is required for Leaflet, the basemap tiles and shpjs (CDN).

## Files
| File | Purpose |
|---|---|
| `index.html` | Page shell and panels |
| `style.css` | Layout, theming, responsive rules |
| `app.js` | Map, layers, filtering, selection, table, data adapters, `CONFIG` |
| `data.js` | Synthetic sample parcels (fictional, Iowa farmland) |
| `riverfront_parcels.geojson` | **Default data**: 2,284 Kenai/Kasilof riverfront parcels (converted from `riverfront_parcels.gpkg`) |
| `waukesha_parcels.geojson` | Demo data: 1,500 parcels, Waukesha Co., WI (EPSG:4326) |

## Data
- **Sample:** loads by default (fictional parcels, areas computed from geometry).
- **Real demo:** "Load real demo" button in the left sidebar. Source: Waukesha County "Parcels Open Data"
  ArcGIS service; no license text is published, so check the county's open-data terms before reuse.
  Fields: parcel_id (tax key), address, city, zip, condo, area_m2.
- **Your own data:** "Open file" (.geojson, or a zipped Shapefile) or paste a URL into Load:
  OGC API Features (pg_featureserv over PostGIS), GeoServer WFS, or an ArcGIS REST query with `f=geojson`.
  Data must be lon/lat (EPSG:4326); reproject first otherwise.
- **Load at startup:** set `CONFIG.source` in `app.js`, e.g. `{type:'geojson', url:'your.geojson'}`.
- Field mapping (id, category/legend, status, search fields, table columns) is in `CONFIG`; the legend falls back
  to `land_use`, `zoning`, `city`, `use`, `class` in that order.

Download more Waukesha parcels:

    https://gis.waukesha-wi.gov/server/rest/services/Geocortex/Parcels_Open_Data/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&resultRecordCount=5000&f=geojson

## Notes
- Basemaps: OpenStreetMap (Dark is the same tiles inverted), Esri World Imagery, OpenTopoMap. Respect their usage policies.
- Shapefile support uses shpjs (CDN) for `.zip` only.

## Adapting the attribute table to different data
The table, filters, legend, popup and details panel are driven by a **dataset profile**, not hard-coded fields.
- **Automatic:** if no profile matches, `inferProfile()` in `app.js` picks the ID field, a low-cardinality field for the legend,
  an area field (name contains area/acre/sqft), money fields, search fields and default columns from the data itself.
- **Explicit:** add an entry to `PROFILES` in `app.js` (see the Kenai-Kasilof one): `id`, `category`/`categoryLabel`,
  `status`/`statusLabel`, `area`/`areaUnit`, `owner`, `value`, `search`, `columns`, `hidden`, `money`, `noFormat`.
- **At runtime:** the **Columns ▾** button in the table toolbar shows/hides any field (searchable); the choice is remembered per dataset
  in the browser. Click a header to sort. URL fields render as links; empty fields are omitted from the details panel.

## GeoPackage / Shapefile / other formats
Browsers can't read `.gpkg` directly. Convert once (QGIS's `ogr2ogr`):

    ogr2ogr -f GeoJSON -t_srs EPSG:4326 riverfront_parcels.geojson riverfront_parcels.gpkg
