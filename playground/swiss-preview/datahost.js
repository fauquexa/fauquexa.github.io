// Where the map tiles come from, and which tiles exist. All per-kilometre data (relief, forest, fields, roads, house attributes) is
// read from MAP; everything else (models, textures, labels, indexes of the houses) stays beside the page.
// MAP = './data/' (GitHub) or the address of the Cloudflare bucket, e.g. 'https://map.example.ch/v1/' (tools/country/README.md).
const REMOTE = 'https://map.swiss3d.workers.dev/v1/';
export const MAP = REMOTE || new URL('./data/', import.meta.url).href;
export const HAS = { relief: 1, forest: 2, fields: 4, roads: 8, roadsG: 16, bldg: 32 };
// coverage.bin (tools/country/coverage.py): 360 x 230 bytes, one per LV95 square kilometre from E 2480, N 1070, one bit per layer above
const E0K = 2480, N0K = 1070, W = 360, H = 230;
let grid = null;
// MAP file with a safety net: if the bucket does not answer (no network to it, daily request limit), the copy beside the page is used.
const HERE = new URL('./data/', import.meta.url).href;
let down = false, miss = 0;
export async function mapFetch(url, opts) {
  if (!REMOTE || !url.startsWith(REMOTE)) return fetch(url, opts);
  for (let k = 0; k < 2 && !down; k++) {     // a short network hiccup: one more try before the copy
    try { const r = await fetch(url, opts); if (r.ok) { miss = 0; return r; } if (r.status === 429 || r.status >= 500) down = true; break; }
    catch (e) { if (e?.name === 'AbortError') throw e; if (++miss >= 12) down = true; else await new Promise((f) => setTimeout(f, 500)); }
  }
  return fetch(HERE + url.slice(REMOTE.length), opts);
}
const readCover = (base, signal) => fetch(base + 'coverage.bin', { signal }).then((r) => { if (!r.ok) throw new Error(r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); });
export const coverReady = (REMOTE ? readCover(REMOTE, AbortSignal.timeout?.(8000)).catch((e) => { console.warn('map host', e); down = true; return readCover(HERE); }) : readCover(HERE))
  .then((b) => { grid = new Uint8Array(b); }).catch((e) => { console.warn('coverage', e); grid = new Uint8Array(W * H); });
export const covered = (e, n, bit) => { const x = e - E0K, y = n - N0K; return !!grid && x >= 0 && y >= 0 && x < W && y < H && (grid[y * W + x] & bit) > 0; };   // e, n in km; false until coverReady
export const coverLoaded = () => !!grid;
