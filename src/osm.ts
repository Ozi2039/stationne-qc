// Live lookups against free OpenStreetMap services, through the dev proxy.
import type { LotInfo, ZoneData } from './types';

const AMENITY_RE = 'restaurant|cafe|fast_food|bar|pub|biergarten|ice_cream|food_court|cinema|theatre|nightclub|marketplace|library|hospital|clinic|doctors|bank|pharmacy|place_of_worship|school|college|university|kindergarten|townhall|bus_station|ferry_terminal|stadium|swimming_pool|bowling_alley|trampoline_park';
const TOURISM_RE = 'hotel|museum|attraction|viewpoint|gallery|zoo|theme_park';
const LEISURE_RE = 'fitness_centre|sports_centre|stadium|swimming_pool|bowling_alley|trampoline_park|ice_rink';
const HIGHWAY_RE = 'primary|secondary|tertiary|residential|unclassified|living_street';
const LANE_RE = 'lane|street_side|on_kerb|half_on_kerb';
// Dev and preview use the /overpass/<i> proxies from vite.config.ts.
// On static hosting (GitHub Pages) those paths do not exist, so the app falls
// back to Overpass mirrors that allow cross-origin browser requests.
const PROXY_PATHS = [0, 1, 2, 3].map((i) => `/overpass/${i}/api/interpreter`);
const DIRECT_URLS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const CANDIDATES = [...PROXY_PATHS, ...DIRECT_URLS];
const ATTEMPTS = CANDIDATES.length + 3;

interface OverpassElement {
  type: string;
  id: number;
  geometry?: Array<{ lat: number; lon: number }>;
  tags?: Record<string, string>;
}

async function overpass(query: string): Promise<{ elements: OverpassElement[] }> {
  let lastErr = '';
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    // Proxy 0 (openstreetmap.fr) is usually the fastest; rotate on failure.
    const url = CANDIDATES[attempt % CANDIDATES.length];
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(query),
        signal: AbortSignal.timeout(50000),
      });
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
      } else {
        const text = await res.text();
        return JSON.parse(text) as { elements: OverpassElement[] };
      }
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
    await new Promise((resolve) => setTimeout(resolve, 700));
  }
  throw new Error(lastErr || 'Overpass unavailable');
}

const R = 6371000;
function hav(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function lineLength(geom: Array<{ lat: number; lon: number }>): number {
  let len = 0;
  for (let i = 1; i < geom.length; i++) {
    len += hav(geom[i - 1].lat, geom[i - 1].lon, geom[i].lat, geom[i].lon);
  }
  return len;
}

function polygonArea(geom: Array<{ lat: number; lon: number }>): number {
  if (!geom || geom.length < 4) return 0;
  const pts = geom.slice();
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (first.lat === last.lat && first.lon === last.lon) pts.pop();
  if (pts.length < 3) return 0;
  const kx = 111320 * Math.cos((pts[0].lat * Math.PI) / 180);
  const ky = 110540;
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    area += p.lon * kx * (q.lat * ky) - q.lon * kx * (p.lat * ky);
  }
  return Math.abs(area) / 2;
}

function classify(tags: Record<string, string>): { cat: string; sub: string } | null {
  if (tags.amenity) {
    const a = tags.amenity;
    if (['restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'biergarten', 'ice_cream', 'food_court'].includes(a)) {
      return { cat: 'food', sub: a };
    }
    if (['cinema', 'theatre', 'nightclub'].includes(a)) return { cat: 'leisure', sub: a };
    if (['stadium', 'swimming_pool', 'bowling_alley', 'trampoline_park'].includes(a)) return { cat: 'leisure', sub: a };
    if (['bus_station', 'ferry_terminal'].includes(a)) return { cat: 'transit', sub: a };
    if (a === 'marketplace') return { cat: 'institution', sub: 'marketplace' };
    if (['hospital', 'clinic', 'doctors', 'pharmacy'].includes(a)) {
      return { cat: 'institution', sub: a === 'pharmacy' ? 'pharmacy' : a === 'hospital' ? 'hospital' : 'clinic' };
    }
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

/** One Overpass request: parking, POIs and roads around a point. */
function zoneQuery(lat: number, lon: number, radius: number): string {
  const a = `(around:${radius},${lat},${lon})`;
  return `[out:json][timeout:50];
(
  nwr["amenity"="parking"]${a};
  nwr["amenity"="parking_space"]${a};
  way["parking:right"~"^(${LANE_RE})$"]${a};
  way["parking:left"~"^(${LANE_RE})$"]${a};
  way["parking:both"~"^(${LANE_RE})$"]${a};
);
out geom;
(
  nwr["amenity"~"^(${AMENITY_RE})$"]${a};
  nwr["shop"]${a};
  nwr["office"]${a};
  nwr["tourism"~"^(${TOURISM_RE})$"]${a};
  nwr["leisure"~"^(${LEISURE_RE})$"]${a};
  nwr["railway"="station"]${a};
);
out tags center;
(
  way["highway"~"^(${HIGHWAY_RE})$"]${a};
);
out geom;`;
}

/** Fetch parking supply and POIs around a point and build a ZoneData. */
export async function fetchLiveZone(lat: number, lon: number, radius: number, name: string, city: string): Promise<ZoneData> {
  const data = await overpass(zoneQuery(lat, lon, radius));

  const lots: LotInfo[] = [];
  let lotSpaces = 0;
  let parkingSpacesMapped = 0;
  let streetSpaces = 0;
  let laneWays = 0;
  let roadKm = 0;
  let arterialKm = 0;
  const poiCounts: Record<string, number> = {};
  const seen = new Set<string>();

  for (const el of data.elements) {
    const idKey = `${el.type}/${el.id}`;
    if (seen.has(idKey)) continue;
    seen.add(idKey);
    const t = el.tags || {};

    if (t.amenity === 'parking') {
      const capTag = parseInt(String(t.capacity || '').replace(/[^0-9]/g, ''), 10);
      let capacity = 0;
      let estimated = false;
      const levels = Math.max(1, parseInt(t['building:levels'] || '1', 10) || 1);
      if (Number.isFinite(capTag) && capTag > 0) {
        capacity = capTag;
      } else if (el.type === 'way' && el.geometry) {
        capacity = Math.max(4, Math.round((polygonArea(el.geometry) * levels) / 28));
        estimated = true;
      } else {
        capacity = t.parking === 'underground' || t.parking === 'multi-storey' ? 20 : 12;
        estimated = true;
      }
      if (t.access !== 'private' && t.access !== 'no') {
        lotSpaces += capacity;
        lots.push({
          name: t.name || '',
          capacity,
          estimated,
          parking: t.parking || 'surface',
          fee: t.fee || '',
          access: t.access || 'public',
        });
      }
    } else if (t.amenity === 'parking_space') {
      if (t.parking_space !== 'disabled') {
        parkingSpacesMapped += 1;
        lotSpaces += 1;
      }
    }

    if (el.type === 'way' && el.geometry) {
      const sides: Array<{ side: string }> = [];
      const isLane = (v: unknown) => typeof v === 'string' && ['lane', 'street_side', 'on_kerb', 'half_on_kerb'].includes(v);
      if (isLane(t['parking:right'])) sides.push({ side: 'right' });
      if (isLane(t['parking:left'])) sides.push({ side: 'left' });
      if (isLane(t['parking:both'])) sides.push({ side: 'both' });
      if (sides.length > 0) {
        laneWays += 1;
        const len = lineLength(el.geometry);
        for (const sd of sides) {
          const orient = t[`parking:${sd.side}:orientation`] || t['parking:orientation'] || 'parallel';
          const spacing = /diagonal|perpendicular|angled/.test(orient) ? 3.4 : 6;
          const mult = sd.side === 'both' ? 2 : 1;
          streetSpaces += Math.max(1, Math.round((len * mult) / spacing));
        }
      }
      if (t.highway && new RegExp(`^(${HIGHWAY_RE})$`).test(t.highway)) {
        const len = lineLength(el.geometry) / 1000;
        roadKm += len;
        if (['primary', 'secondary', 'tertiary'].includes(t.highway)) arterialKm += len;
      }
    }

    const c = classify(t);
    if (c) {
      const key = `${c.cat}.${c.sub}`;
      poiCounts[key] = (poiCounts[key] ?? 0) + 1;
    }
  }

  return {
    id: `live-${lat.toFixed(5)}-${lon.toFixed(5)}-${radius}`,
    name,
    city,
    lat,
    lon,
    radius,
    fetchedAt: new Date().toISOString().slice(0, 10),
    supply: {
      lotSpaces,
      streetSpaces,
      parkingSpacesMapped,
      laneWays,
      lots: lots.filter((l) => l.capacity >= 8).sort((x, y) => y.capacity - x.capacity).slice(0, 12),
      lotCount: lots.length,
    },
    roads: { totalKm: Math.round(roadKm * 10) / 10, arterialKm: Math.round(arterialKm * 10) / 10 },
    poiCounts,
  };
}

export interface PlaceHit {
  label: string;
  name: string;
  lat: number;
  lon: number;
}

interface NominatimItem {
  lat: string;
  lon: string;
  display_name: string;
  name?: string;
}

interface PhotonFeature {
  properties: {
    name?: string;
    district?: string;
    city?: string;
    county?: string;
    state?: string;
    countrycode?: string;
    osm_key?: string;
    osm_value?: string;
  };
  geometry: { coordinates: [number, number] };
}

/** Photon (komoot) search, used on static hosting where Nominatim CORS is not available. */
async function searchPlacesPhoton(q: string): Promise<PlaceHit[]> {
  const params = new URLSearchParams({
    q,
    limit: '10',
    lang: 'en',
    bbox: '-79.8,44.9,-57.1,62.6',
  });
  const res = await fetch('https://photon.komoot.io/api/?' + params.toString());
  if (!res.ok) throw new Error(`Search failed (HTTP ${res.status})`);
  const data = (await res.json()) as { features?: PhotonFeature[] };
  const hits: PlaceHit[] = [];
  const seen = new Set<string>();
  for (const f of data.features ?? []) {
    const p = f.properties;
    const [lon, lat] = f.geometry.coordinates;
    if (p.countrycode !== 'CA') continue;
    if (!/qu[eé]bec/i.test(p.state ?? '')) continue;
    if (lat < 44.9 || lat > 62.6 || lon < -79.8 || lon > -57.1) continue;
    const name = p.name || p.city || p.district || '';
    if (!name) continue;
    const parts = [name, p.district, p.city, p.state, 'Canada'].filter((x, i, arr) => x && arr.indexOf(x) === i);
    const label = parts.join(', ');
    if (seen.has(label)) continue;
    seen.add(label);
    hits.push({ label, name, lat, lon });
    if (hits.length >= 4) break;
  }
  return hits;
}

/** Address and place search limited to Quebec. */
export async function searchPlaces(q: string): Promise<PlaceHit[]> {
  const params = new URLSearchParams({
    q,
    format: 'jsonv2',
    limit: '4',
    countrycodes: 'ca',
    viewbox: '-79.8,62.6,-57.1,44.9',
    bounded: '1',
    'accept-language': 'en',
  });
  try {
    const res = await fetch('/nominatim/search?' + params.toString());
    if (!res.ok) throw new Error(`Search failed (HTTP ${res.status})`);
    const data = (await res.json()) as NominatimItem[];
    return data.map((d) => ({
      label: d.display_name,
      name: d.name || d.display_name.split(',')[0],
      lat: parseFloat(d.lat),
      lon: parseFloat(d.lon),
    }));
  } catch {
    // Static hosting: no /nominatim proxy. Use Photon, which allows CORS.
    return searchPlacesPhoton(q);
  }
}
