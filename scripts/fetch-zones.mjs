// Build-time data fetch: pulls parking supply and points of interest for seed
// zones from OpenStreetMap through Overpass, and writes src/data/zones.json.
// Run: npm run fetch-data
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'src', 'data', 'zones.json');

const ENDPOINTS = [
  'https://overpass.openstreetmap.fr/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

const ZONES = [
  { id: 'vieux-quebec', name: 'Old Quebec (City Hall)', city: 'Quebec City', lat: 46.8126, lon: -71.2062, radius: 420 },
  { id: 'dyouville', name: "Place d'Youville", city: 'Quebec City', lat: 46.8118, lon: -71.2147, radius: 400 },
  { id: 'saint-jean-baptiste', name: 'Saint-Jean-Baptiste (Rue Saint-Jean)', city: 'Quebec City', lat: 46.8066, lon: -71.2226, radius: 400 },
  { id: 'montcalm', name: 'Montcalm (Avenue Cartier)', city: 'Quebec City', lat: 46.8002, lon: -71.2237, radius: 400 },
  { id: 'saint-roch', name: 'Saint-Roch (Rue Saint-Joseph)', city: 'Quebec City', lat: 46.8132, lon: -71.2310, radius: 400 },
  { id: 'sainte-foy', name: 'Sainte-Foy (Laurier / Place Sainte-Foy)', city: 'Quebec City', lat: 46.7802, lon: -71.2865, radius: 500 },
  { id: 'limoilou', name: 'Limoilou (3e Avenue)', city: 'Quebec City', lat: 46.8295, lon: -71.2325, radius: 400 },
  { id: 'vieux-montreal', name: 'Old Montreal (Place Jacques-Cartier)', city: 'Montreal', lat: 45.5075, lon: -73.5530, radius: 450 },
  { id: 'centre-ville-mtl', name: 'Downtown Montreal (Sainte-Catherine / McGill)', city: 'Montreal', lat: 45.5035, lon: -73.5710, radius: 400 },
  { id: 'plateau', name: 'Le Plateau (Avenue du Mont-Royal)', city: 'Montreal', lat: 45.5225, lon: -73.5760, radius: 400 },
  { id: 'spectacles', name: 'Quartier des spectacles (Place des Arts)', city: 'Montreal', lat: 45.5089, lon: -73.5665, radius: 400 },
  { id: 'mile-end', name: 'Mile End (Avenue Bernard)', city: 'Montreal', lat: 45.5240, lon: -73.5985, radius: 400 },
  { id: 'jean-talon', name: 'Jean-Talon Market / Little Italy', city: 'Montreal', lat: 45.5307, lon: -73.6127, radius: 400 },
  { id: 'trois-rivieres', name: 'Trois-Rivières downtown (Rue des Forges)', city: 'Trois-Rivières', lat: 46.3428, lon: -72.5388, radius: 400 },
  { id: 'sherbrooke', name: 'Sherbrooke downtown (Rue King Ouest)', city: 'Sherbrooke', lat: 45.4013, lon: -71.8930, radius: 400 },
  { id: 'chicoutimi', name: 'Chicoutimi (Rue Racine)', city: 'Saguenay', lat: 48.4278, lon: -71.0690, radius: 400 },
  { id: 'hull', name: 'Hull (Rue Laval)', city: 'Gatineau', lat: 45.4305, lon: -75.7175, radius: 400 },
  { id: 'levis', name: 'Old Lévis (Rue Saint-Joseph)', city: 'Lévis', lat: 46.8025, lon: -71.1785, radius: 400 },
  { id: 'rimouski', name: 'Rimouski downtown (Rue Saint-Germain)', city: 'Rimouski', lat: 48.4500, lon: -68.5215, radius: 400 },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function overpass(query) {
  let lastErr = '';
  for (let attempt = 0; attempt < ENDPOINTS.length * 2; attempt++) {
    const ep = ENDPOINTS[attempt % ENDPOINTS.length];
    try {
      const res = await fetch(ep, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'StationneQC-prototype/0.1 (open data demo)',
        },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(50000),
      });
      if (!res.ok) {
        lastErr = `HTTP ${res.status} from ${new URL(ep).host}`;
        await sleep(1500);
        continue;
      }
      const text = await res.text();
      return JSON.parse(text);
    } catch (err) {
      lastErr = String(err && err.message ? err.message : err);
      await sleep(1500);
    }
  }
  throw new Error('Overpass failed: ' + lastErr);
}

const AMENITY_RE = 'restaurant|cafe|fast_food|bar|pub|biergarten|ice_cream|food_court|cinema|theatre|nightclub|marketplace|library|hospital|clinic|doctors|bank|pharmacy|place_of_worship|school|college|university|kindergarten|townhall|bus_station|ferry_terminal|stadium|swimming_pool|bowling_alley|trampoline_park';
const TOURISM_RE = 'hotel|museum|attraction|viewpoint|gallery|zoo|theme_park';
const LEISURE_RE = 'fitness_centre|sports_centre|stadium|swimming_pool|bowling_alley|trampoline_park|ice_rink';
const HIGHWAY_RE = 'primary|secondary|tertiary|residential|unclassified|living_street';
const LANE_RE = 'lane|street_side|on_kerb|half_on_kerb';

function parkingQuery(z) {
  const a = `(around:${z.radius},${z.lat},${z.lon})`;
  return `[out:json][timeout:40];
(
  nwr["amenity"="parking"]${a};
  nwr["amenity"="parking_space"]${a};
  way["parking:right"~"^(${LANE_RE})$"]${a};
  way["parking:left"~"^(${LANE_RE})$"]${a};
  way["parking:both"~"^(${LANE_RE})$"]${a};
);
out geom;`;
}

function poiQuery(z) {
  const a = `(around:${z.radius},${z.lat},${z.lon})`;
  return `[out:json][timeout:40];
(
  nwr["amenity"~"^(${AMENITY_RE})$"]${a};
  nwr["shop"]${a};
  nwr["office"]${a};
  nwr["tourism"~"^(${TOURISM_RE})$"]${a};
  nwr["leisure"~"^(${LEISURE_RE})$"]${a};
  nwr["railway"="station"]${a};
);
out tags center;`;
}

function roadsQuery(z) {
  const a = `(around:${z.radius},${z.lat},${z.lon})`;
  return `[out:json][timeout:40];
way["highway"~"^(${HIGHWAY_RE})$"]${a};
out geom;`;
}

// --- geometry helpers -------------------------------------------------------
const R = 6371000;
function hav(a, b) {
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLon = toRad(b[1] - a[1]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function lineLength(geom) {
  let len = 0;
  for (let i = 1; i < geom.length; i++) {
    len += hav([geom[i - 1].lat, geom[i - 1].lon], [geom[i].lat, geom[i].lon]);
  }
  return len;
}

function polygonArea(geom) {
  if (!geom || geom.length < 4) return 0;
  // drop closing duplicate
  const pts = geom.slice();
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first.lat === last.lat && first.lon === last.lon) pts.pop();
  if (pts.length < 3) return 0;
  const lat0 = pts[0].lat;
  const kx = 111320 * Math.cos((lat0 * Math.PI) / 180);
  const ky = 110540;
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const x1 = p.lon * kx;
    const y1 = p.lat * ky;
    const x2 = q.lon * kx;
    const y2 = q.lat * ky;
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) / 2;
}

// --- classification ---------------------------------------------------------
function classify(tags) {
  if (tags.amenity) {
    const a = tags.amenity;
    if (['restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'biergarten', 'ice_cream', 'food_court'].includes(a)) {
      return { cat: 'food', sub: a };
    }
    if (['cinema', 'theatre', 'nightclub'].includes(a)) return { cat: 'leisure', sub: a };
    if (['stadium', 'swimming_pool', 'bowling_alley', 'trampoline_park'].includes(a)) return { cat: 'leisure', sub: a };
    if (['bus_station', 'ferry_terminal'].includes(a)) return { cat: 'transit', sub: a };
    if (a === 'marketplace') return { cat: 'institution', sub: 'marketplace' };
    if (['hospital', 'clinic', 'doctors', 'pharmacy'].includes(a)) return { cat: 'institution', sub: a === 'pharmacy' ? 'pharmacy' : a === 'hospital' ? 'hospital' : 'clinic' };
    if (['library', 'school', 'college', 'university', 'kindergarten', 'place_of_worship', 'townhall', 'bank'].includes(a)) {
      return { cat: 'institution', sub: a === 'kindergarten' ? 'school' : a };
    }
  }
  if (tags.tourism) {
    const t = tags.tourism;
    if (t === 'hotel') return { cat: 'tourism', sub: 'hotel' };
    if (['museum', 'gallery'].includes(t)) return { cat: 'tourism', sub: t };
    if (['attraction', 'viewpoint', 'zoo', 'theme_park'].includes(t)) return { cat: 'tourism', sub: t };
  }
  if (tags.leisure) {
    const l = tags.leisure;
    if (['fitness_centre', 'sports_centre', 'stadium', 'swimming_pool', 'bowling_alley', 'trampoline_park', 'ice_rink'].includes(l)) {
      return { cat: 'leisure', sub: l === 'ice_rink' ? 'sports_centre' : l };
    }
  }
  if (tags.railway === 'station') return { cat: 'transit', sub: 'railway_station' };
  if (tags.shop) {
    const s = tags.shop;
    if (['supermarket', 'department_store', 'mall'].includes(s)) return { cat: 'shop', sub: s };
    if (['convenience', 'bakery'].includes(s)) return { cat: 'shop', sub: 'convenience' };
    return { cat: 'shop', sub: 'other' };
  }
  if (tags.office) return { cat: 'office', sub: 'office' };
  return null;
}

// --- per-zone build ---------------------------------------------------------
async function buildZone(z) {
  const t0 = Date.now();
  const [parking, pois, roads] = await Promise.all([
    overpass(parkingQuery(z)),
    overpass(poiQuery(z)),
    overpass(roadsQuery(z)),
  ]);
  await sleep(800);

  const lots = [];
  let lotSpaces = 0;
  let parkingSpaceNodes = 0;
  let streetSpaces = 0;
  let laneWays = 0;

  for (const el of parking.elements) {
    const t = el.tags || {};
    if (t.amenity === 'parking') {
      const capTag = parseInt(String(t.capacity || '').replace(/[^0-9]/g, ''), 10);
      let capacity = 0;
      let estimated = false;
      const levels = Math.max(1, parseInt(t['building:levels'] || '1', 10) || 1);
      if (Number.isFinite(capTag) && capTag > 0) {
        capacity = capTag;
      } else if (el.type === 'way' && el.geometry) {
        const area = polygonArea(el.geometry);
        capacity = Math.max(4, Math.round((area * levels) / 28));
        estimated = true;
      } else {
        capacity = t.parking === 'underground' || t.parking === 'multi-storey' ? 20 : 12;
        estimated = true;
      }
      if (t.access === 'private' || t.access === 'no') continue;
      lotSpaces += capacity;
      lots.push({
        name: t.name || '',
        capacity,
        estimated,
        parking: t.parking || 'surface',
        fee: t.fee || '',
        access: t.access || 'public',
      });
    } else if (t.amenity === 'parking_space') {
      if (t.parking_space === 'disabled') continue;
      parkingSpaceNodes += 1;
      lotSpaces += 1;
    } else if (el.type === 'way' && el.geometry) {
      const sides = [];
      const lane = (v) => typeof v === 'string' && ['lane', 'street_side', 'on_kerb', 'half_on_kerb'].includes(v);
      if (lane(t['parking:right'])) sides.push({ side: 'right', s: t['parking:right'] });
      if (lane(t['parking:left'])) sides.push({ side: 'left', s: t['parking:left'] });
      if (lane(t['parking:both'])) sides.push({ side: 'both', s: t['parking:both'] });
      if (sides.length === 0) continue;
      laneWays += 1;
      const len = lineLength(el.geometry);
      for (const sd of sides) {
        const orient = t[`parking:${sd.side}:orientation`] || t['parking:orientation'] || 'parallel';
        const spacing = /diagonal|perpendicular|angled/.test(orient) ? 3.4 : 6;
        const mult = sd.side === 'both' ? 2 : 1;
        streetSpaces += Math.max(1, Math.round((len * mult) / spacing));
      }
    }
  }

  lotSpaces += 0; // parking_space already added to lotSpaces above

  // POIs
  const poiCounts = {};
  for (const el of pois.elements) {
    const c = classify(el.tags || {});
    if (!c) continue;
    const key = `${c.cat}.${c.sub}`;
    poiCounts[key] = (poiCounts[key] || 0) + 1;
  }

  // Roads
  let roadKm = 0;
  let arterialKm = 0;
  for (const el of roads.elements) {
    if (el.type !== 'way' || !el.geometry) continue;
    const len = lineLength(el.geometry) / 1000;
    roadKm += len;
    if (['primary', 'secondary', 'tertiary'].includes((el.tags || {}).highway)) arterialKm += len;
  }

  const out = {
    id: z.id,
    name: z.name,
    city: z.city,
    lat: z.lat,
    lon: z.lon,
    radius: z.radius,
    fetchedAt: new Date().toISOString().slice(0, 10),
    supply: {
      lotSpaces,
      streetSpaces,
      parkingSpacesMapped: parkingSpaceNodes,
      laneWays,
      lots: lots.filter((l) => l.capacity >= 8).sort((a, b) => b.capacity - a.capacity).slice(0, 12),
      lotCount: lots.length,
    },
    roads: { totalKm: Math.round(roadKm * 10) / 10, arterialKm: Math.round(arterialKm * 10) / 10 },
    poiCounts,
  };
  const poiTotal = Object.entries(poiCounts).reduce((s, [, n]) => s + n, 0);
  console.log(
    `[ok] ${z.id}: lots=${lotSpaces} spaces (${lots.length} lots), street=${streetSpaces} (${laneWays} ways), pois=${poiTotal}, roadKm=${out.roads.totalKm}, ${((Date.now() - t0) / 1000).toFixed(1)}s`
  );
  return out;
}

async function main() {
  let out = [];
  try {
    const existing = JSON.parse(await fs.readFile(OUT, 'utf8'));
    if (Array.isArray(existing)) out = existing;
  } catch {
    // first run
  }
  const done = new Set(out.map((z) => z.id));
  const missing = ZONES.filter((z) => !done.has(z.id));
  if (missing.length === 0) {
    console.log('zones.json already has all zones; delete it to refetch.');
    return;
  }

  for (const z of missing) {
    try {
      const built = await buildZone(z);
      out = out.filter((x) => x.id !== z.id).concat([built]);
      out.sort((a, b) => ZONES.findIndex((x) => x.id === a.id) - ZONES.findIndex((x) => x.id === b.id));
      await fs.mkdir(path.dirname(OUT), { recursive: true });
      await fs.writeFile(OUT, JSON.stringify(out, null, 2));
    } catch (err) {
      console.error(`[fail] ${z.id}: ${err.message}`);
    }
  }
  console.log(`zones.json now has ${out.length}/${ZONES.length} zones`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
