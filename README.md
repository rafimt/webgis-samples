# WebGIS samples

**Live:** https://rafimt.github.io/webgis-samples/

- [Parcel viewer](https://rafimt.github.io/webgis-samples/parcel/)
- [Utility dashboard](https://rafimt.github.io/webgis-samples/utility-dashboard/)
- [Construction site map](https://rafimt.github.io/webgis-samples/construction-map/)
- [Waste collection map](https://rafimt.github.io/webgis-samples/waste-collection-map/)

Small browser-only GIS apps. No build step: serve a folder with `python -m http.server` and open it.

| Folder | Stack | What it is | Port |
|---|---|---|---|
| `parcel/` | Leaflet | Parcel viewer (light/dark basemaps) | 8780 |
| `utility-dashboard/` | Leaflet | Water and wastewater utility dashboard (data in `utility/`) | 8790 |
| `construction-map/` | Mapbox GL JS | Site-manager map: 3D zones, timeline, issues | 8800 |
| `waste-collection-map/` | Mapbox GL JS | Waste collection map on Washington, DC open data | 8810 |

Each folder has its own README and a `start.bat` (Windows).

## Mapbox token
The two Mapbox apps read a public token (`pk.*`) from `config.js`, which is git-ignored. Locally, copy `config.example.js` to `config.js` and paste your token. On GitHub Pages the workflow writes `config.js` from the `MAPBOX_TOKEN` repository secret. Restrict the token to your URLs in the Mapbox account (Tokens > URL restrictions).

## Data
Check each dataset's terms before reusing it. See the README in each folder for sources.
