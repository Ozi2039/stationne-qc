import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react';
import seedZones from './data/zones.json';
import type { DayType, Report, ReportStatus, Weather, ZoneData } from './types';
import {
  ALPHA,
  ARCHETYPE_LABELS,
  RELATIVE_VACANCY,
  dayTypeOf,
  estimateAt,
  statusFor,
  topCategories,
} from './model';
import { fetchLiveZone, searchPlaces, type PlaceHit } from './osm';
import MapView from './components/MapView';
import Gauge from './components/Gauge';
import DayChart from './components/DayChart';

const SEED_ZONES = seedZones as unknown as ZoneData[];
const REPORT_KEY = 'stationneqc.reports.v1';
const LIVE_RADIUS = 400;

const DAY_LABELS: Record<DayType, string> = {
  weekday: 'Mon–Fri',
  saturday: 'Saturday',
  sunday: 'Sunday',
};

function pctText(p: number): string {
  return `${Math.min(99, Math.max(1, Math.round(p * 100)))}%`;
}

function loadReports(): Report[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(REPORT_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((r): r is Report => {
      if (!r || typeof r !== 'object') return false;
      const x = r as Partial<Report>;
      return (
        (x.status === 'free' || x.status === 'full') &&
        typeof x.at === 'number' &&
        typeof x.lat === 'number' &&
        typeof x.lon === 'number'
      );
    });
  } catch {
    return [];
  }
}

export default function App() {
  const nowRef = useRef(new Date());
  const month = nowRef.current.getMonth();

  const [dayType, setDayType] = useState<DayType>(() => dayTypeOf(new Date()));
  const [hour, setHour] = useState<number>(() => new Date().getHours());
  const [weather, setWeather] = useState<Weather>('clear');
  const [event, setEvent] = useState(false);
  const [zone, setZone] = useState<ZoneData>(SEED_ZONES[0]);
  const [zoneKey, setZoneKey] = useState('seed-initial');
  const [city, setCity] = useState(SEED_ZONES[0].city);
  const [reports, setReports] = useState<Report[]>(loadReports);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PlaceHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchMsg, setSearchMsg] = useState('');
  const [loadingZone, setLoadingZone] = useState(false);
  const [zoneMsg, setZoneMsg] = useState('');
  const tickRef = useRef(0);

  const cities = useMemo(() => Array.from(new Set(SEED_ZONES.map((z) => z.city))), []);

  const estimate = useMemo(
    () => estimateAt(zone, dayType, hour, { weather, event, reports, month }),
    [zone, dayType, hour, weather, event, reports, month]
  );

  const curve = useMemo(() => {
    const out: number[] = [];
    for (let h = 0; h < 24; h++) {
      out.push(estimateAt(zone, dayType, h, { weather, event, reports, month }).probability);
    }
    return out;
  }, [zone, dayType, weather, event, reports, month]);

  const status = statusFor(estimate.probability);
  const bestHour = useMemo(() => {
    let best = 7;
    for (let h = 8; h <= 22; h++) if (curve[h] > curve[best]) best = h;
    return best;
  }, [curve]);
  const drivers = useMemo(() => topCategories(zone, month, 3), [zone, month]);
  const activeReports = estimate.reports.free + estimate.reports.full;

  const selectSeed = (z: ZoneData) => {
    if (loadingZone) return;
    tickRef.current += 1;
    setZone(z);
    setCity(z.city);
    setZoneKey(`seed-${z.id}-${tickRef.current}`);
    setZoneMsg('');
  };

  const selectCity = (c: string) => {
    setCity(c);
    const first = SEED_ZONES.find((z) => z.city === c);
    if (first) selectSeed(first);
  };

  const pickPoint = useCallback(async (lat: number, lon: number, label?: string) => {
    setLoadingZone(true);
    setZoneMsg('');
    setHits([]);
    try {
      const z = await fetchLiveZone(lat, lon, LIVE_RADIUS, label ?? 'Map point', '');
      tickRef.current += 1;
      setZone(z);
      setCity('');
      setZoneKey(`live-${tickRef.current}`);
    } catch {
      setZoneMsg('Could not reach the free map data service for this point. Try again in a moment, or pick a zone from the list.');
    } finally {
      setLoadingZone(false);
    }
  }, []);

  const handlePick = useCallback(
    (lat: number, lon: number) => {
      void pickPoint(lat, lon);
    },
    [pickPoint]
  );

  const submitSearch = async (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    setSearchMsg('');
    try {
      const found = await searchPlaces(q);
      setHits(found);
      if (found.length === 0) setSearchMsg('No place found in Quebec for that search.');
    } catch {
      setSearchMsg('Address search is not available right now.');
    } finally {
      setSearching(false);
    }
  };

  const useNow = () => {
    const d = new Date();
    setDayType(dayTypeOf(d));
    setHour(d.getHours());
  };

  const addReport = (value: ReportStatus) => {
    const r: Report = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      lat: zone.lat,
      lon: zone.lon,
      status: value,
      at: Date.now(),
    };
    setReports((prev) => {
      const next = [...prev, r].slice(-200);
      try {
        localStorage.setItem(REPORT_KEY, JSON.stringify(next));
      } catch {
        // storage may be off; reports still live in memory for this session
      }
      return next;
    });
  };

  const cityZones = city === '' ? [zone] : SEED_ZONES.filter((z) => z.city === city);

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden="true">
            P
          </span>
          <div>
            <h1>StationneQC</h1>
            <p>Parking odds for Quebec, from open map data</p>
          </div>
        </div>
        <form className="search" role="search" onSubmit={submitSearch}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search an address, street or place in Quebec"
            aria-label="Search an address, street or place in Quebec"
          />
          <button type="submit" disabled={searching || loadingZone}>
            {searching ? 'Searching…' : 'Find'}
          </button>
          {(hits.length > 0 || searchMsg) && (
            <div className="hits">
              {searchMsg && <p className="msg">{searchMsg}</p>}
              {hits.map((h) => (
                <button
                  key={h.label}
                  type="button"
                  onClick={() => {
                    setQuery(h.name);
                    void pickPoint(h.lat, h.lon, h.name);
                  }}
                >
                  <strong>{h.name}</strong>
                  <span>{h.label}</span>
                </button>
              ))}
            </div>
          )}
        </form>
      </header>

      <main className="layout">
        <section className="map-wrap">
          <MapView
            lat={zone.lat}
            lon={zone.lon}
            radius={zone.radius}
            color={status.color}
            zoneKey={zoneKey}
            onPick={handlePick}
          />
          <div className="map-hint">Click the map to test any spot in Quebec</div>
          {loadingZone && <div className="map-loading">Reading parking lots and places around that point…</div>}
        </section>

        <aside className="panel">
          <div className="card">
            <div className="row row-between">
              <label className="field-label" htmlFor="city">
                Pick a city
              </label>
              {loadingZone && <span className="muted small">Loading point…</span>}
            </div>
            <select id="city" value={city} onChange={(e) => selectCity(e.target.value)} disabled={loadingZone}>
              {city === '' && <option value="">Map point</option>}
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <div className="chips">
              {cityZones.map((z) => (
                <button
                  key={z.id}
                  type="button"
                  className={`chip ${zone.id === z.id ? 'chip-on' : ''}`}
                  onClick={() => selectSeed(z)}
                  disabled={loadingZone}
                >
                  {z.name}
                </button>
              ))}
            </div>
            {zoneMsg && <p className="msg msg-err">{zoneMsg}</p>}
          </div>

          <div className="card result">
            <div className="result-head">
              <div>
                <p className="eyebrow">Chance of a free spot</p>
                <h2>{zone.name}</h2>
                <p className="muted">
                  {zone.city || 'Selected point'} · {zone.radius} m zone
                </p>
              </div>
              <Gauge value={estimate.probability} label={status.label} color={status.color} />
            </div>
            <p className="verdict" style={{ color: status.color }}>
              {status.label}: about {pctText(estimate.probability)} chance of finding a free spot
            </p>
            <div className="stats">
              <div>
                <strong>{estimate.free}</strong>
                <span>free spaces (est.) of {estimate.supply.total}</span>
              </div>
              <div>
                <strong>{ARCHETYPE_LABELS[estimate.archetype]}</strong>
                <span>zone type</span>
              </div>
              <div>
                <strong>
                  {estimate.supply.lots} + {estimate.supply.street}
                </strong>
                <span>lot + street spaces</span>
              </div>
            </div>
            <p className="note">An estimate from open map data, not live parking sensors. See “How this works” below.</p>
          </div>

          <div className="card">
            <div className="row row-between">
              <label className="field-label" htmlFor="hour">
                When will you arrive?
              </label>
              <button type="button" className="link" onClick={useNow}>
                Use current time
              </button>
            </div>
            <div className="seg" role="group" aria-label="Day type">
              {(['weekday', 'saturday', 'sunday'] as DayType[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  className={dayType === d ? 'seg-on' : ''}
                  onClick={() => setDayType(d)}
                  aria-pressed={dayType === d}
                >
                  {DAY_LABELS[d]}
                </button>
              ))}
            </div>
            <div className="hour-row">
              <input
                id="hour"
                type="range"
                min={0}
                max={23}
                step={1}
                value={hour}
                onChange={(e) => setHour(Number(e.target.value))}
                aria-valuetext={`${hour}:00`}
              />
              <output htmlFor="hour" className="hour-out">
                {String(hour).padStart(2, '0')}:00
              </output>
            </div>
            <DayChart values={curve} hour={hour} onSelect={setHour} />
            <p className="muted small">
              Best arrival hour that day: <strong>{String(bestHour).padStart(2, '0')}:00</strong> ({pctText(curve[bestHour])}). Click a bar to change the hour.
            </p>
          </div>

          <div className="card">
            <p className="eyebrow">Supply in this zone</p>
            <ul className="supply">
              <li>
                <span>Parking lots ({zone.supply.lotCount})</span>
                <strong>{zone.supply.lotSpaces} spaces</strong>
              </li>
              <li>
                <span>On-street parking</span>
                <strong>{estimate.supply.street} spaces</strong>
              </li>
              <li>
                <span>Total used by the model</span>
                <strong>{estimate.supply.total} spaces</strong>
              </li>
            </ul>
            <p className="muted small">
              {estimate.supply.streetEstimated
                ? `Street spaces are estimated from ${zone.roads.totalKm} km of roads, because parking lanes are rarely mapped in OpenStreetMap.`
                : 'Street spaces come from mapped parking lanes in OpenStreetMap.'}
              {weather === 'snow' && ' Snowbanks cut street spaces by 22%.'}
            </p>
            {zone.supply.lots.length > 0 && (
              <details className="more">
                <summary>Biggest parking lots nearby</summary>
                <ul className="lots">
                  {zone.supply.lots.slice(0, 6).map((l, i) => (
                    <li key={`${l.name}-${i}`}>
                      <span>{l.name || `Unnamed ${l.parking.replace(/_/g, ' ')} lot`}</span>
                      <span className="muted">
                        {l.capacity} spaces{l.estimated ? ' (area est.)' : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          <div className="card">
            <p className="eyebrow">Adjustments</p>
            <div className="row wrap">
              <div className="mini-field">
                <label className="field-label" htmlFor="weather">
                  Weather
                </label>
                <select id="weather" value={weather} onChange={(e) => setWeather(e.target.value as Weather)}>
                  <option value="clear">Clear</option>
                  <option value="rain">Rain</option>
                  <option value="snow">Snow / snowbanks</option>
                </select>
              </div>
              <label className="check">
                <input type="checkbox" checked={event} onChange={(e) => setEvent(e.target.checked)} />
                Big event nearby
              </label>
            </div>
            <p className="muted small">
              Top demand drivers nearby:{' '}
              {drivers.length > 0 ? drivers.map((d) => `${d.label} (${d.weight})`).join(' · ') : 'none mapped'}
            </p>
          </div>

          <div className="card">
            <p className="eyebrow">Community check</p>
            <p className="muted small">
              Tell the model what you see. Reports count for 2 hours and shift the odds for this zone.
            </p>
            <div className="row">
              <button type="button" className="btn btn-free" onClick={() => addReport('free')}>
                I see free spots
              </button>
              <button type="button" className="btn btn-full" onClick={() => addReport('full')}>
                It is full here
              </button>
            </div>
            <p className="muted small">
              {activeReports === 0
                ? 'No recent reports in this zone.'
                : `${estimate.reports.free} free / ${estimate.reports.full} full report(s) in the last 2 hours.`}{' '}
              Saved on this device only.
            </p>
          </div>

          <details className="card how">
            <summary>How this works and what it cannot do</summary>
            <p>
              <strong>Supply:</strong> parking lots and parking lanes mapped in OpenStreetMap around the point. Lot size
              comes from the <code>capacity</code> tag, or from the mapped area (about 28 m² per space). Street spaces
              come from mapped parking lanes, or from road length when lanes are missing.{' '}
            </p>
            <p>
              <strong>Demand:</strong> nearby restaurants, shops, offices, hotels, attractions and institutions each add
              weight. Time of day, day of week, season, weather and events shape that weight. Weight × {ALPHA} gives the
              expected number of parked cars.
            </p>
            <p>
              <strong>Odds:</strong> expected free spaces = supply − expected cars. The chance of finding at least one
              free space follows 1 − e<sup>−free ratio / {RELATIVE_VACANCY}</sup>, a Poisson estimate scaled to the zone,
              where the free ratio is expected free spaces divided by supply. About {Math.round(RELATIVE_VACANCY * 100)}%
              expected vacancy gives 63% odds. When demand passes supply, odds fall to the floor of 2%.
            </p>
            <p>
              <strong>Not used:</strong> Google Maps popular times has no public API, and scraping it breaks Google’s
              terms. Waze for Cities data is for partner cities and shows traffic, not parking spots. No Quebec city
              publishes live occupancy sensors in open data today. So this is a transparent estimate, not a live count.
            </p>
            <p>
              <strong>How to make it accurate:</strong> collect community reports here, ask the city for anonymised
              Copilote+ payment counts per sector, add cameras or sensors at key lots, then calibrate the model against
              those counts. Accuracy claims need that data.
            </p>
            <p className="muted small">
              Map data © OpenStreetMap contributors (ODbL). Seed zone data fetched {SEED_ZONES[0].fetchedAt}.
            </p>
          </details>
        </aside>
      </main>
    </div>
  );
}
