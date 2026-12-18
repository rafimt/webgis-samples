# Site Manager Map (Mapbox GL JS, construction site)

A dashboard for construction site managers: 3D work zones coloured by progress, equipment, hazards, laydown areas and issues, with a week-by-week timeline. Uses a **fictional sample site** (data.js) so no real buildings are implied.

## Run
    cd C:\RMTPROJECTS\dataengineering\webgis-sample\construction-map
    python -m http.server 8800
Then open **http://localhost:8800/index.html** (or run `start.bat`). The page also works if you double-click `index.html`, because the data is inline.

## Files
| File | Purpose |
|---|---|
| `config.js` | Your **public** Mapbox token (`pk.*`). Restrict it to your URLs in the Mapbox account (Tokens > URL restrictions). Never put a secret `sk.*` token in browser code |
| `data.js` | Sample site boundary, zones (with start week, duration, contract weight), laydown, hazards, equipment, issues |
| `app.js` | Map, layers, timeline, selection, measure tool, add-issue form |
| `index.html`, `style.css` | Layout: left layers and legend, right dashboard, timeline bar on the map |

## What you can do
- **Timeline:** drag the week slider or press play. Zone progress, colours, heights, KPIs and the issue list follow the week; issues appear when reported and disappear from the open list when closed.
- **Layers:** switch zones, laydown areas, hazards, equipment and issues on or off (legend swatches shown).
- **Click** a zone, machine, hazard or issue for details. The right panel lists zone progress and open issues; click a row to fly there.
- **＋ Issue:** click the button, then the map, fill in the form. Saved in this browser (localStorage). Close or reopen an issue from the details panel.
- **Measure:** click points for distance and area (metric and imperial); click the button again or press Esc to finish.
- **Basemaps:** satellite, streets, light, dark. **View:** 2D or 3D. Export open issues to CSV.

## Using your own data
Replace the sample in `data.js`. Zones, laydown and hazards are polygons, equipment and issues are points; each needs `id`, `name` and `geometry` (GeoJSON, longitude/latitude). Set `CENTER` for the site. To load a file instead, fetch GeoJSON in `app.js` and pass it to the same builders.

## Next steps
Shared issues across users (Supabase or similar), photo attachments, live equipment positions (GPS feed), and a custom Mapbox Studio style.
