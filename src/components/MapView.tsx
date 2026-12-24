import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

interface Props {
  lat: number;
  lon: number;
  radius: number;
  color: string;
  zoneKey: string;
  onPick: (lat: number, lon: number) => void;
}

export default function MapView({ lat, lon, radius, color, zoneKey, onPick }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const circleRef = useRef<L.Circle | null>(null);
  const dotRef = useRef<L.CircleMarker | null>(null);
  const lastKeyRef = useRef<string>('');
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const startRef = useRef({ lat, lon });

  useEffect(() => {
    const host = hostRef.current;
    if (!host || mapRef.current) return;
    const map = L.map(host, { center: [startRef.current.lat, startRef.current.lon], zoom: 13, zoomControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    map.on('click', (e: L.LeafletMouseEvent) => onPickRef.current(e.latlng.lat, e.latlng.lng));
    mapRef.current = map;

    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(host);

    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      circleRef.current = null;
      dotRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!circleRef.current) {
      circleRef.current = L.circle([lat, lon], {
        radius,
        color,
        weight: 2,
        fillColor: color,
        fillOpacity: 0.16,
      }).addTo(map);
      dotRef.current = L.circleMarker([lat, lon], {
        radius: 5,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 1,
      }).addTo(map);
    } else {
      circleRef.current.setLatLng([lat, lon]);
      circleRef.current.setRadius(radius);
      circleRef.current.setStyle({ color, fillColor: color });
      dotRef.current?.setLatLng([lat, lon]);
      dotRef.current?.setStyle({ fillColor: color });
    }
    if (lastKeyRef.current !== zoneKey) {
      lastKeyRef.current = zoneKey;
      map.flyTo([lat, lon], radius >= 480 ? 13 : 14, { duration: 0.7 });
    }
  }, [lat, lon, radius, color, zoneKey]);

  return <div ref={hostRef} className="map" aria-label="Map of the selected parking zone. Click to test another point." />;
}
