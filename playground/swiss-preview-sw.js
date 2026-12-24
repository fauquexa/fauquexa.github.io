// Local store for the Switzerland map: terrain, aerial and building tiles come from this browser after the first visit.
// swisstopo tiles never change under one address, so they are cache-first. The map's own data files (./swiss-preview/data/)
// are cache-first too and refreshed in the background once a day; raise DATA when they are regenerated.
// Pages and scripts are not touched (they carry version tags).
const DATA = 'swiss-data-1', TILES = 'swiss-tiles-1', MAX = { [TILES]: 14000, [DATA]: 6000 }, DAY = 864e5;
const HOSTS = new Set(['wmts.geo.admin.ch', '3d.geo.admin.ch', 'vectortiles.geo.admin.ch']);
let puts = 0;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('swiss-') && k !== DATA && k !== TILES) await caches.delete(k);
  const c = await caches.open(DATA); for (const q of await c.keys()) if (/\/data\/(roads|traffic)\//.test(q.url)) await c.delete(q);   // 24.12.2026: bridges at their surveyed height, traffic in its lanes
  await self.clients.claim();
})()));
async function trim(name) {   // oldest first (keys() keeps the order of insertion)
  const c = await caches.open(name), ks = await c.keys(); if (ks.length <= MAX[name]) return;
  for (const k of ks.slice(0, ks.length - MAX[name] + 1500)) await c.delete(k);
}
async function put(name, req, res) {
  try { const c = await caches.open(name); await c.put(req, res); if (++puts % 400 === 0) await trim(name); }
  catch (e) { if (e?.name === 'QuotaExceededError') { MAX[name] = Math.max(1000, MAX[name] >> 1); await trim(name).catch(() => {}); } }
}
self.addEventListener('fetch', (e) => {
  const q = e.request; if (q.method !== 'GET' || q.headers.has('range')) return;
  const u = new URL(q.url), own = u.origin === self.location.origin;
  const name = own ? (/\/swiss-preview\/(data|vendor)\//.test(u.pathname) ? DATA : null) : HOSTS.has(u.hostname) ? TILES : null;
  if (!name || q.cache === 'no-store' || q.cache === 'reload') return;
  e.respondWith((async () => {
    const hit = await (await caches.open(name)).match(q.url).catch(() => null);
    if (hit) {
      if (own && Date.now() - Date.parse(hit.headers.get('date') || 0) > DAY) e.waitUntil(fetch(q.url, { cache: 'no-cache' }).then((r) => (r.ok ? put(name, q.url, r) : null)).catch(() => {}));
      return hit;
    }
    const r = await fetch(q);
    if (r.status === 200 && r.type !== 'opaque') e.waitUntil(put(name, q.url, r.clone()));
    return r;
  })());
});
