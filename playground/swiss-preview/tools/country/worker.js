// Cloudflare Worker "map" (map.swiss3d.workers.dev): the only way to read the private bucket swiss-map (binding MAP).
// Free plan: 100,000 requests a day, after that error 1027 until midnight UTC instead of a bill.
const OK = new Set(['https://fauquexa.github.io', 'http://127.0.0.1:8768', 'http://localhost:8768']);
export default {
  async fetch(req, env) {
    const from = req.headers.get('origin'), H = new Headers({ vary: 'origin', 'x-content-type-options': 'nosniff' });
    if (!OK.has(from)) return new Response('This map belongs to https://fauquexa.github.io/playground/swiss-preview.html', { status: 403, headers: H });
    H.set('access-control-allow-origin', from);
    if (req.method !== 'GET') return new Response(null, { status: 405, headers: H });
    const key = decodeURIComponent(new URL(req.url).pathname.slice(1));
    const o = /^v\d+\/[\w\/.-]+$/.test(key) ? await env.MAP.get(key, { onlyIf: req.headers }) : null;
    if (!o) { H.set('cache-control', 'public, max-age=300'); return new Response('not found', { status: 404, headers: H }); }
    o.writeHttpMetadata(H); H.set('etag', o.httpEtag);
    if (!o.body) return new Response(null, { status: 304, headers: H });
    return new Response(o.body, { headers: H, encodeBody: H.has('content-encoding') ? 'manual' : 'automatic' });   // stored gzip-compressed: pass on as it is
  },
};
