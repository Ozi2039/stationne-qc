# StationneQC — parking odds for Quebec

A web app that estimates the chance of finding a free parking spot in a zone, using the time of day, open map data, and community reports. It covers all of Quebec: pick a seed zone, search any address in the province, or click any point on the map.

**This is a transparent estimate, not live occupancy.** Read "How accurate can this be?" below.

## Run it

```bash
npm install
npm run fetch-data   # builds src/data/zones.json from OpenStreetMap (required once)
npm run dev          # http://localhost:3000
npm run build && npm run preview
```

`src/data/zones.json` is generated, not committed. `npm run fetch-data` is resumable: run it again to fetch zones that failed on a busy Overpass mirror.

The dev and preview servers proxy the free OpenStreetMap services (Overpass, Nominatim) so the browser does not hit CORS limits. For a public deployment, put the same two routes behind your own proxy (see `vite.config.ts`).

To reach the preview through a public hostname, list it in `PREVIEW_ALLOWED_HOSTS` (comma separated):

```bash
PREVIEW_ALLOWED_HOSTS=my-host.example.com npm run preview
```

Live lookups use free public Overpass mirrors (openstreetmap.fr, maps.mail.ru, overpass-api.de, private.coffee) in turn. They are shared community servers: at busy times a lookup can take several seconds or fail with a clear message, and the previous zone stays on screen.

## Deploy on GitHub Pages

The repo includes `.github/workflows/deploy.yml`. On every push to `main`, GitHub Actions installs packages, runs `npm run fetch-data` (up to 3 passes to fill any zone that hit a busy Overpass mirror), builds the app and publishes `dist/` to GitHub Pages. Relative asset paths (`base: './'`) make the same build work at `https://<user>.github.io/<repo>/`.

On GitHub Pages there is no local proxy, so the app calls CORS-friendly services directly:

- Overpass mirrors: maps.mail.ru, overpass-api.de, kumi.systems
- Address search: Photon (komoot)

The dev and preview servers still use the proxy routes in `vite.config.ts`, which include the faster openstreetmap.fr mirror and Nominatim.

## What the app does

- **Seed zones**: 19 downtown zones in Quebec City, Montreal, Trois-Rivières, Sherbrooke, Saguenay, Gatineau, Lévis and Rimouski, pre-loaded from OpenStreetMap.
- **Any point in Quebec**: click the map or search an address (Nominatim, limited to Quebec) and the app queries Overpass live for parking lots, roads and points of interest in a 400 m circle.
- **Time travel**: day type (Mon–Fri / Saturday / Sunday) and hour slider, with a 24-hour odds chart and the best arrival hour.
- **Adjustments**: rain, snowbanks (cuts street supply), a big event nearby.
- **Community reports**: "I see free spots" / "It is full here" shift the odds for that zone for 2 hours. In this prototype reports stay in the browser (`localStorage`).

## How the estimate works

1. **Supply** (spaces), from OpenStreetMap:
   - parking lots: `capacity` tag, or polygon area ÷ 28 m² per space;
   - on-street: mapped `parking:left/right/both` lanes, or, when lanes are not mapped, road length × 28 spaces/km (about 12% of curb length parkable);
   - private and no-access lots are skipped.
2. **Demand weight**: every nearby restaurant, shop, office, hotel, museum, hospital, school, etc. adds a weight (see `POI_WEIGHTS` in `src/model.ts`). Tourism weight changes with the season.
3. **Time curve**: each zone gets shares of four profiles (commercial, tourist/leisure, institutional, residential) from its POI mix. Each profile has an hourly demand curve for weekdays, Saturday and Sunday.
4. **Odds**: expected cars = weight × time curve × adjustments × 0.31. Expected free spaces = supply − cars. Chance of at least one free space = 1 − e^(−free ratio / 0.10), a Poisson vacancy estimate scaled to the zone.

All constants live at the top of `src/model.ts`. They are calibrated on typical downtown values, not on measured parking counts.

## How accurate can this be? What data really exists

| Source | Status | Can it power parking odds? |
| --- | --- | --- |
| OpenStreetMap (lots, lanes, POIs) | Open, free, province-wide | Supply + demand drivers today |
| Nominatim / OSM tiles | Open, free | Address search + map |
| Montreal open data (Agence de mobilité durable: paid spots, regulations, payment terminals) | Open | Better supply counts in Montreal |
| Quebec City open data + Copilote+ | Lots and rules partly published; **no live occupancy** | Supply counts; payment counts are not public |
| Google Maps popular times / busy hours | **No public API**; scraping breaks Google's terms | Not used |
| Waze for Cities data feed | Government partners only; shows traffic jams, alerts, closures — not parking spots | Not used |
| Real-time occupancy sensors | Not published by any Quebec city | Does not exist openly today |

So a "high accuracy" claim cannot be made from public data alone. The path to it:

1. **Crowdsourced reports** (already built in): each arrival/departure report is ground truth for a zone-hour. With enough users, fit the hourly curves and weights directly to reports instead of hand-tuned profiles.
2. **Municipal payment data**: anonymised, aggregated Copilote+ (Quebec City) and Agence de mobilité durable (Montreal) transaction counts per sector and hour would give a strong real demand signal. Ask the city or use an open-data request.
3. **Cameras or sensors** at the biggest lots, or counting from existing traffic cameras, to measure occupancy on key zones.
4. **Partner traffic feeds** (Waze for Cities, HERE, TomTom) as a congestion proxy for demand, if a city partner shares access.
5. Backend: store reports in a database (not localStorage) and recalibrate the model on a schedule.

## Project layout

```
scripts/fetch-zones.mjs   OSM data fetch for seed zones -> src/data/zones.json
src/model.ts              weights, hourly profiles, supply estimate, odds
src/osm.ts                live Overpass lookup and Nominatim address search
src/components/           Leaflet map, SVG gauge, 24-hour chart
src/App.tsx               UI and state
```

Map data © OpenStreetMap contributors (ODbL). Tiles © OpenStreetMap.
