# Waste Collection Map (Mapbox GL JS, Washington DC open data)

A map for waste collection firms built on real, free data from the DC Department of Public Works: trash routes by weekday, collection points, litter cans and food-waste drop-offs.

## Run
    cd C:\RMTPROJECTS\dataengineering\webgis-sample\waste-collection-map
    python -m http.server 8810
Open **http://localhost:8810/index.html** (or run `start.bat`). The data loads with `fetch`, so it needs the server; do not open the file directly.

## Use
- **Top bar:** address/route search, Mon-Fri filter (some routes run two days), ＋ Report, zoom home.
- **Floating panel (☰ to hide), four tabs:**
  - *Layers:* on/off with counts, heatmap of point density, colour points by day or alley/curb, basemaps, 3D tilt.
  - *Insights:* KPIs, customers by day, crews and loads before/after, points by ward, top routes, CSV/GeoJSON export.
  - *Planner:* add points to a stop list (or auto-fill the 10 nearest the map centre) and optimise the drive with the Mapbox Optimization API (needs internet and the token).
  - *Issues:* report missed pickups, overflows, dumping etc. by clicking the map; resolve, delete, export CSV. Saved in this browser only (localStorage).
- **Click** a route, point, litter can, drop-off or issue for a details card. Esc closes.

## Data (data/)
Source: DC Department of Public Works via DC GIS (`maps2.dcgis.dc.gov/dcgis/rest/services/DCGIS_DATA/Public_Service_WebMercator/MapServer`), downloaded as GeoJSON (EPSG:4326). Check DC Open Data terms before redistributing.

| File | Layer | Features | Key fields |
|---|---|---|---|
| `dc_trash_routes.geojson` | 28 Trash Pickup Days (polygons) | 144 | ROUTE_ID, DAY_, CUST_CNT, PROP_COUNT, CREWSB/CREWSA, AVE_LOADSB/AVE_LOADSA |
| `dc_collection_points.geojson` | 2 Trash and Recycling Collection Points | 3,926 (central area of 105,894 citywide) | ADDRESS, SERVICE_LOCATION, TRASH_ROUTE, RECYCLING_ROUTE, DAY, WARD |
| `dc_litter_cans.geojson` | 10 Litter Cans | 6,703 | LITTERID, TYPE, OWNER, BUSSTOP, RAT_COVER |
| `dc_food_waste_dropoff.geojson` | 59 Food Waste Drop-Off | 45 | NAME, STATUS, PROGRAMDAY, DROPOFFTIMES |

Collection points are limited to the box -77.020,38.900,-76.995,38.915 to keep the page fast; query layer 2 with another envelope to get a different area. 248 points have no day.

## Other free datasets (not downloaded)
Austin TX garbage routes, Cary NC solid waste and recycling routes (CC0), Melbourne AU garbage collection zones, Wyandotte County KS trash days, Indianapolis solid waste areas, Miami-Dade garbage routes, Niagara waste collection areas.

## Files
`config.js` public Mapbox token (restrict it to your URLs in the Mapbox account) · `app.js` map and logic · `index.html`, `style.css` · `data/`.
