// Coordinate helpers. World frame: LV95 metres around a local origin, x = east, y = up (orthometric m), z = south.
// swisstopo approximate formulas (about 1 m), which are plenty for a fly-over map.

export const E0 = 2645000, N0 = 1160000;          // local origin (between Grindelwald and the Eiger)
export const R_EARTH = 6371000;

export function wgsToLV95(lon, lat, out) {
  const p = (lat * 3600 - 169028.66) / 10000, l = (lon * 3600 - 26782.5) / 10000;
  const l2 = l * l, p2 = p * p;
  out.E = 2600072.37 + 211455.93 * l - 10938.51 * l * p - 0.36 * l * p2 - 44.54 * l2 * l;
  out.N = 1200147.07 + 308807.95 * p + 3745.25 * l2 + 76.63 * p2 - 194.56 * l2 * p + 119.79 * p2 * p;
  // no height offset: the swisstopo terrain and building tiles carry heights above sea level (LHN95), not ellipsoidal ones
  return out;
}

export function lv95ToWgs(E, N) {
  const y = (E - 2600000) / 1e6, x = (N - 1200000) / 1e6;
  const l = 2.6779094 + 4.728982 * y + 0.791484 * y * x + 0.1306 * y * x * x - 0.0436 * y * y * y;
  const p = 16.9023892 + 3.238272 * x - 0.270978 * y * y - 0.002528 * x * x - 0.0447 * y * y * x - 0.0140 * x * x * x;
  return { lon: l * 100 / 36, lat: p * 100 / 36 };
}

const _o = {};
// lon/lat (deg) + height above sea level -> local world xyz (array or object)
export function wgsToLocal(lon, lat, h, out) {
  wgsToLV95(lon, lat, _o);
  out[0] = _o.E - E0; out[1] = h; out[2] = -(_o.N - N0);
  return out;
}
export function lv95ToLocal(E, N, h) { return [E - E0, h, -(N - N0)]; }
export function localToLV95(x, z) { return { E: x + E0, N: N0 - z }; }

// ECEF (WGS84) -> geodetic, Bowring
const A = 6378137, F = 1 / 298.257223563, B = A * (1 - F), E2 = 2 * F - F * F, EP2 = (A * A - B * B) / (B * B);
export function ecefToGeo(x, y, z, out) {
  const p = Math.hypot(x, y), th = Math.atan2(z * A, p * B);
  const st = Math.sin(th), ct = Math.cos(th);
  const lat = Math.atan2(z + EP2 * B * st * st * st, p - E2 * A * ct * ct * ct);
  const sl = Math.sin(lat), Nn = A / Math.sqrt(1 - E2 * sl * sl);
  out.lon = Math.atan2(y, x) * 180 / Math.PI; out.lat = lat * 180 / Math.PI; out.h = p / Math.cos(lat) - Nn;
  return out;
}

// Web Mercator, normalised 0..1 (y down)
export const mercX = (lon) => (lon + 180) / 360;
export const mercY = (lat) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2; };
export const mercLat = (my) => Math.atan(Math.sinh(Math.PI * (1 - 2 * my))) * 180 / Math.PI;
