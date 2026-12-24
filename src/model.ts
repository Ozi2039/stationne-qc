import type { Archetype, DayType, Report, Weather, ZoneData } from './types';

// ---------------------------------------------------------------------------
// Parking odds model (transparent estimate, not measured occupancy)
//
// Supply (spaces) comes from OpenStreetMap: parking lots (capacity tag or
// mapped area / 28 m² per space) and on-street parking (tagged parking lanes,
// or an estimate from road length when lanes are not mapped).
//
// Demand is a weight built from nearby points of interest, shaped by time of
// day, day of week, season, weather and events. Weight x ALPHA = expected
// parked cars. Expected free spaces = supply - expected cars. The chance of
// finding at least one free space is 1 - e^(-free ratio / RELATIVE_VACANCY),
// a Poisson vacancy estimate scaled to the zone supply.
//
// The constants are calibrated on typical downtown values, NOT on measured
// parking counts. See the "How this works" section in the app.
// ---------------------------------------------------------------------------

export const POI_WEIGHTS: Record<string, number> = {
  'food.restaurant': 8,
  'food.fast_food': 5,
  'food.cafe': 4,
  'food.bar': 8,
  'food.pub': 8,
  'food.biergarten': 8,
  'food.ice_cream': 3,
  'food.food_court': 6,
  'shop.supermarket': 50,
  'shop.department_store': 100,
  'shop.mall': 200,
  'shop.convenience': 3,
  'shop.bakery': 3,
  'shop.other': 3,
  'office.office': 10,
  'tourism.hotel': 22,
  'tourism.museum': 40,
  'tourism.gallery': 15,
  'tourism.attraction': 50,
  'tourism.viewpoint': 4,
  'tourism.zoo': 100,
  'tourism.theme_park': 120,
  'leisure.stadium': 140,
  'leisure.sports_centre': 25,
  'leisure.fitness_centre': 8,
  'leisure.cinema': 70,
  'leisure.theatre': 30,
  'leisure.nightclub': 15,
  'leisure.bowling_alley': 20,
  'leisure.swimming_pool': 15,
  'leisure.trampoline_park': 20,
  'institution.hospital': 140,
  'institution.clinic': 20,
  'institution.doctors': 8,
  'institution.library': 15,
  'institution.school': 20,
  'institution.college': 70,
  'institution.university': 100,
  'institution.place_of_worship': 10,
  'institution.townhall': 10,
  'institution.bank': 5,
  'institution.pharmacy': 3,
  'institution.marketplace': 30,
  'transit.bus_station': 15,
  'transit.ferry_terminal': 20,
  'transit.railway_station': 30,
};

export const CATEGORY_LABELS: Record<string, string> = {
  food: 'Restaurants & bars',
  shop: 'Shops & groceries',
  office: 'Offices',
  tourism: 'Tourism & hotels',
  leisure: 'Leisure & events',
  institution: 'Institutions',
  transit: 'Transit',
};

export const ARCHETYPE_LABELS: Record<Archetype, string> = {
  commercial: 'Commercial hub',
  leisure: 'Tourist / leisure',
  institutional: 'Institution / campus',
  residential: 'Mostly residential',
};

// Relative demand by hour (index 0..23 = 0:00..23:00), per zone type and day.
type Profile = number[];

const PROFILES: Record<Archetype, Record<DayType, Profile>> = {
  commercial: {
    weekday: [0.05, 0.04, 0.03, 0.03, 0.03, 0.05, 0.1, 0.25, 0.55, 0.75, 0.85, 0.9, 1.0, 0.95, 0.85, 0.85, 0.9, 0.9, 0.55, 0.35, 0.25, 0.18, 0.12, 0.08],
    saturday: [0.05, 0.04, 0.03, 0.03, 0.03, 0.04, 0.07, 0.12, 0.25, 0.45, 0.7, 0.9, 1.0, 1.0, 0.95, 0.9, 0.85, 0.7, 0.5, 0.4, 0.32, 0.25, 0.18, 0.1],
    sunday: [0.04, 0.03, 0.03, 0.03, 0.03, 0.04, 0.06, 0.1, 0.18, 0.35, 0.55, 0.75, 0.85, 0.85, 0.8, 0.75, 0.65, 0.5, 0.35, 0.25, 0.2, 0.15, 0.1, 0.06],
  },
  leisure: {
    weekday: [0.05, 0.04, 0.03, 0.03, 0.03, 0.04, 0.07, 0.12, 0.2, 0.35, 0.5, 0.65, 0.75, 0.75, 0.75, 0.75, 0.8, 0.85, 0.85, 0.8, 0.75, 0.65, 0.5, 0.25],
    saturday: [0.08, 0.06, 0.04, 0.04, 0.04, 0.05, 0.08, 0.12, 0.2, 0.35, 0.55, 0.75, 0.9, 0.95, 1.0, 0.95, 0.9, 0.85, 0.85, 0.8, 0.7, 0.55, 0.4, 0.2],
    sunday: [0.06, 0.05, 0.04, 0.04, 0.04, 0.04, 0.06, 0.1, 0.18, 0.3, 0.5, 0.7, 0.85, 0.9, 0.9, 0.85, 0.8, 0.75, 0.65, 0.5, 0.35, 0.25, 0.15, 0.08],
  },
  institutional: {
    weekday: [0.03, 0.03, 0.03, 0.03, 0.03, 0.05, 0.12, 0.35, 0.7, 0.95, 1.0, 1.0, 0.95, 0.95, 0.95, 0.9, 0.8, 0.6, 0.4, 0.3, 0.22, 0.15, 0.1, 0.06],
    saturday: [0.03, 0.03, 0.03, 0.03, 0.03, 0.04, 0.06, 0.12, 0.25, 0.4, 0.5, 0.5, 0.45, 0.45, 0.45, 0.4, 0.35, 0.3, 0.25, 0.2, 0.15, 0.12, 0.08, 0.05],
    sunday: [0.03, 0.03, 0.02, 0.02, 0.02, 0.03, 0.05, 0.1, 0.2, 0.35, 0.45, 0.45, 0.4, 0.4, 0.4, 0.35, 0.3, 0.25, 0.2, 0.15, 0.12, 0.1, 0.07, 0.04],
  },
  residential: {
    weekday: [0.55, 0.55, 0.55, 0.55, 0.55, 0.55, 0.5, 0.4, 0.35, 0.3, 0.3, 0.32, 0.35, 0.32, 0.3, 0.32, 0.4, 0.55, 0.7, 0.85, 0.95, 1.0, 0.95, 0.8],
    saturday: [0.6, 0.6, 0.6, 0.6, 0.6, 0.55, 0.45, 0.35, 0.35, 0.4, 0.5, 0.55, 0.6, 0.6, 0.55, 0.55, 0.55, 0.6, 0.7, 0.8, 0.9, 0.95, 0.9, 0.8],
    sunday: [0.6, 0.6, 0.6, 0.6, 0.6, 0.55, 0.45, 0.35, 0.35, 0.4, 0.5, 0.55, 0.6, 0.6, 0.55, 0.55, 0.55, 0.6, 0.7, 0.8, 0.9, 0.95, 0.9, 0.8],
  },
};

export const ALPHA = 0.31; // demand weight -> expected concurrent parked cars
export const RELATIVE_VACANCY = 0.1; // expected vacancy ratio (free / total) for ~63% odds
export const BASELINE_WEIGHT = 120; // generic trip attraction even when OSM has few POIs
export const STREET_SPOTS_PER_ROAD_KM = 28; // ~12 % of curb km parkable, 6 m per car
export const RESIDENTIAL_FLOOR = 0.15;
export const MIN_PROBABILITY = 0.02;
export const MAX_PROBABILITY = 0.99;

export function dayTypeOf(d: Date): DayType {
  const g = d.getDay();
  if (g === 0) return 'sunday';
  if (g === 6) return 'saturday';
  return 'weekday';
}

/** Tourism draws fewer people in winter and more in summer. Month is 0-based. */
export function seasonFactor(month: number): number {
  if (month >= 5 && month <= 8) return 1.25;
  if (month === 11 || month <= 2) return 0.72;
  return 0.92;
}

export function categoryWeights(zone: ZoneData, month: number): Record<string, number> {
  const season = seasonFactor(month);
  const out: Record<string, number> = {};
  for (const [key, count] of Object.entries(zone.poiCounts)) {
    const [cat] = key.split('.');
    const w = (POI_WEIGHTS[key] ?? 2) * count * (cat === 'tourism' ? season : 1);
    out[cat] = (out[cat] ?? 0) + w;
  }
  return out;
}

export function archetypeShares(zone: ZoneData, month: number): Record<Archetype, number> {
  const cats = categoryWeights(zone, month);
  const commercial = (cats.food ?? 0) + (cats.shop ?? 0) + (cats.office ?? 0) + (cats.transit ?? 0);
  const leisure = (cats.tourism ?? 0) + (cats.leisure ?? 0);
  const institutional = cats.institution ?? 0;
  const total = commercial + leisure + institutional;
  if (total <= 0) {
    return { commercial: 0, leisure: 0, institutional: 0, residential: 1 };
  }
  const keep = 1 - RESIDENTIAL_FLOOR;
  return {
    commercial: (keep * commercial) / total,
    leisure: (keep * leisure) / total,
    institutional: (keep * institutional) / total,
    residential: RESIDENTIAL_FLOOR,
  };
}

export function dominantArchetype(zone: ZoneData, month: number): Archetype {
  const shares = archetypeShares(zone, month);
  const entries = Object.entries(shares) as Array<[Archetype, number]>;
  entries.sort((a, b) => b[1] - a[1]);
  return entries[0][0];
}

export function topCategories(zone: ZoneData, month: number, limit = 3): Array<{ key: string; label: string; weight: number }> {
  return Object.entries(categoryWeights(zone, month))
    .map(([key, weight]) => ({ key, label: CATEGORY_LABELS[key] ?? key, weight: Math.round(weight) }))
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit);
}

export interface SupplyBreakdown {
  lots: number;
  street: number;
  total: number;
  streetEstimated: boolean;
  roadEstimate: number;
}

export function supplyBreakdown(zone: ZoneData, weather: Weather): SupplyBreakdown {
  const roadEstimate = Math.round(zone.roads.totalKm * STREET_SPOTS_PER_ROAD_KM);
  const tagged = zone.supply.streetSpaces;
  const streetEstimated = roadEstimate > tagged;
  let street = Math.max(tagged, roadEstimate);
  if (weather === 'snow') street = Math.round(street * 0.78);
  const lots = zone.supply.lotSpaces;
  return { lots, street, total: Math.max(1, lots + street), streetEstimated, roadEstimate };
}

function haversineM(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(s));
}

export const REPORT_TTL_MIN = 120;

export interface ReportSummary {
  free: number;
  full: number;
  factor: number;
}

/** Recent community reports shift demand: "full" reports push it up, "free" push it down. */
export function reportAdjustment(zone: ZoneData, reports: Report[], now: number, month: number): ReportSummary {
  let freeW = 0;
  let fullW = 0;
  let free = 0;
  let full = 0;
  for (const r of reports) {
    if (haversineM(zone.lat, zone.lon, r.lat, r.lon) > zone.radius + 60) continue;
    const ageMin = (now - r.at) / 60000;
    if (ageMin < 0 || ageMin > REPORT_TTL_MIN) continue;
    const w = Math.exp(-ageMin / 60);
    if (r.status === 'free') {
      freeW += w;
      free += 1;
    } else {
      fullW += w;
      full += 1;
    }
  }
  const factor = Math.min(2, Math.max(0.5, Math.exp(0.2 * (fullW - freeW))));
  void month;
  return { free, full, factor };
}

export interface EstimateOptions {
  weather: Weather;
  event: boolean;
  reports: Report[];
  month: number;
  now?: number;
}

export interface Estimate {
  probability: number;
  vacancy: number;
  free: number;
  demandCars: number;
  demandWeight: number;
  timeFactor: number;
  archetype: Archetype;
  shares: Record<Archetype, number>;
  supply: SupplyBreakdown;
  reports: ReportSummary;
  weatherFactor: number;
  eventFactor: number;
}

export function blendedProfile(shares: Record<Archetype, number>, dayType: DayType): Profile {
  const out = new Array<number>(24).fill(0);
  for (const arch of Object.keys(shares) as Archetype[]) {
    const s = shares[arch];
    if (s <= 0) continue;
    const prof = PROFILES[arch][dayType];
    for (let h = 0; h < 24; h++) out[h] += s * prof[h];
  }
  return out;
}

export function estimateAt(zone: ZoneData, dayType: DayType, hour: number, opts: EstimateOptions): Estimate {
  const { weather, event, reports, month } = opts;
  const now = opts.now ?? Date.now();
  const h = Math.max(0, Math.min(23, Math.round(hour)));

  let weight = BASELINE_WEIGHT;
  for (const [key, count] of Object.entries(zone.poiCounts)) {
    const [cat] = key.split('.');
    weight += (POI_WEIGHTS[key] ?? 2) * count * (cat === 'tourism' ? seasonFactor(month) : 1);
  }

  const shares = archetypeShares(zone, month);
  const f = blendedProfile(shares, dayType)[h];
  const supply = supplyBreakdown(zone, weather);
  const rep = reportAdjustment(zone, reports, now, month);

  const weatherFactor = weather === 'rain' ? 1.07 : weather === 'snow' ? 1.12 : 1;
  const eventFactor = event ? 1.28 : 1;

  const demandCars = weight * f * weatherFactor * eventFactor * rep.factor * ALPHA;
  const vacancy = supply.total - demandCars;
  const scale = Math.max(15, supply.total * RELATIVE_VACANCY);
  const raw = 1 - Math.exp(-Math.max(0, vacancy) / scale);
  const probability = Math.min(MAX_PROBABILITY, Math.max(MIN_PROBABILITY, raw));

  return {
    probability,
    vacancy,
    free: Math.max(0, Math.round(vacancy)),
    demandCars,
    demandWeight: weight,
    timeFactor: f,
    archetype: dominantArchetype(zone, month),
    shares,
    supply,
    reports: rep,
    weatherFactor,
    eventFactor,
  };
}

export interface StatusInfo {
  label: string;
  color: string;
}

export function statusFor(p: number): StatusInfo {
  if (p >= 0.8) return { label: 'Very easy', color: '#15803d' };
  if (p >= 0.6) return { label: 'Easy', color: '#4d7c0f' };
  if (p >= 0.4) return { label: 'Uncertain', color: '#b45309' };
  if (p >= 0.2) return { label: 'Difficult', color: '#c2410c' };
  return { label: 'Very difficult', color: '#b91c1c' };
}
