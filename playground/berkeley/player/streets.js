// The parked cars of the streets module (static instances in the campus parking lots) can be taken too: the instance is
// hidden in every lighting variant of that module, and the player gets a LIFE-style car of the same kind and colour.

const TYPE_MAP = [0, 1, 2, 3, 2];          // streets sedan, hatch, suv, van, pickup -> life sedan, hatch, SUV, van, SUV
const NAMES = ['sedan', 'hatch', 'suv', 'van', 'pickup'];
const CELL = 16;

function lin(hex) {
  const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return (Math.round(f((hex >> 16) & 255) * 255) << 16) | (Math.round(f((hex >> 8) & 255) * 255) << 8) | Math.round(f(hex & 255) * 255);
}

export async function createStreetsCars(THREE, landmarks, markShadows) {
  const L = landmarks.find((l) => l.id === 'streets');
  if (!L) return null;
  const { DATA } = await import('../landmarks/streets/data.js?v=4');
  const cars = DATA.cars, n = cars.length;
  const X = new Float32Array(n), Z = new Float32Array(n), TH = new Float32Array(n), T = new Uint8Array(n), K = new Int32Array(n), taken = new Uint8Array(n);
  const perType = [0, 0, 0, 0, 0];
  const grid = new Map();
  for (let i = 0; i < n; i++) {
    const [x, z, ang, type] = cars[i];
    X[i] = x; Z[i] = z; TH[i] = Math.atan2(Math.cos(ang), Math.sin(ang)); T[i] = type; K[i] = perType[type]++;
    const key = Math.floor(x / CELL) * 4096 + Math.floor(z / CELL);
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  }
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const res = { x: 0, y: 0, z: 0, th: 0, type: 0, paint: 0 };
  const api = {
    d: 9,
    nearest(x, z, maxD) {
      let best = -1; api.d = 9;
      const c0 = Math.floor(x / CELL), r0 = Math.floor(z / CELL);
      for (let c = c0 - 1; c <= c0 + 1; c++) for (let r = r0 - 1; r <= r0 + 1; r++) {
        const list = grid.get(c * 4096 + r); if (!list) continue;
        for (const i of list) {
          if (taken[i]) continue;
          const dx = x - X[i], dz = z - Z[i], fx = Math.sin(TH[i]), fz = Math.cos(TH[i]);
          const a = dx * fx + dz * fz, l = dx * fz - dz * fx;
          const d = Math.hypot(Math.max(0, Math.abs(a) - 2.3), Math.max(0, Math.abs(l) - 0.92));
          if (d < maxD && d < api.d) { api.d = d; best = i; }
        }
      }
      return best;
    },
    type(i) { return TYPE_MAP[T[i]]; },
    take(i) {
      taken[i] = 1;
      for (const k in L.variants) {
        Promise.resolve(L.variants[k]).then((root) => {
          for (const part of ['_body', '_dark']) {
            const m = root.getObjectByName('cars_' + NAMES[T[i]] + part);
            if (m && m.isInstancedMesh) { m.setMatrixAt(K[i], zero); m.instanceMatrix.needsUpdate = true; }
          }
          if (markShadows) markShadows();
        });
      }
      res.x = X[i]; res.z = Z[i]; res.y = 50; res.th = TH[i]; res.type = TYPE_MAP[T[i]]; res.paint = lin(DATA.colors[cars[i][4]] ?? 0x888888);
      return res;
    },
  };
  return api;
}
