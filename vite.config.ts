import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

// Free OpenStreetMap services used by the app. The dev/preview server proxies
// them so the browser never hits CORS limits and the User-Agent is polite.
const overpassTargets: Array<{ origin: string; path: string }> = [
  { origin: 'https://overpass.openstreetmap.fr', path: '/api/interpreter' },
  { origin: 'https://maps.mail.ru', path: '/osm/tools/overpass/api/interpreter' },
  { origin: 'https://overpass-api.de', path: '/api/interpreter' },
  { origin: 'https://overpass.private.coffee', path: '/api/interpreter' },
];

const proxy: Record<string, ProxyOptions> = {};

overpassTargets.forEach(({ origin, path }, i) => {
  const key = `/overpass/${i}`;
  proxy[key] = {
    target: origin,
    changeOrigin: true,
    rewrite: (p) => path + p.slice(key.length).replace(/^\/api\/interpreter/, ''),
    headers: { 'User-Agent': 'StationneQC-prototype/0.1 (open data demo)' },
  };
});

proxy['/nominatim'] = {
  target: 'https://nominatim.openstreetmap.org',
  changeOrigin: true,
  rewrite: (p) => p.replace(/^\/nominatim/, ''),
  headers: { 'User-Agent': 'StationneQC-prototype/0.1 (open data demo)' },
};

// Extra allowed hostnames come from the environment (comma separated), so the
// config stays portable and the preview hostname is not hard-coded.
const extraHosts = (process.env.PREVIEW_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((h) => h.trim())
  .filter(Boolean);
const hostOptions = {
  host: '0.0.0.0',
  port: 3000,
  ...(extraHosts.length > 0 ? { allowedHosts: extraHosts } : {}),
  proxy,
};

export default defineConfig({
  // Relative asset paths so the same build works at the domain root and under
  // a GitHub Pages project path such as /stationne-qc/.
  base: './',
  plugins: [react()],
  server: hostOptions,
  preview: hostOptions,
});
