// Campus statues, UC Berkeley: The Football Players (Tilden, 1898), The Last Dryad (A. Stirling Calder), Grizzly Bear
// (Puccinelli, 1955) and the Pelican (Frances Rich, 1958). Stylised from Wikimedia Commons photos; see opus/NOTES.md.
// Each statue is built in a local frame (y 0 = ground, +z = the side photographed) and placed with ctx.sampleGround.
import * as THREE from 'three';
import { envGradient, envNight } from '../doe/tex.js?v=2';
import { seg, ball, box, lathe, tube, human, merge, inscTex, noiseTex } from './rig.js';

// ---------------------------------------------------------------- where (OSM nodes; face = world direction the photographed side looks to)
export const PLACES = {
  football: { at: [-430, 144], face: [-0.5, 0.86] },
  dryad: { at: [92, 34], face: [0.25, 0.97] },
  pelican: { at: [-27, 162], face: [-0.7, 0.7] },
  grizzly: { at: [-243, 233], face: [0, 1] },
};

const P = () => ({ bronze: [], stone: [], granite: [], dark: [], insc: [] });

// ---------------------------------------------------------------- The Football Players
function footballPlayers() {
  const p = P();
  const steps = [[2.0, 1.6, 0, 0.25], [1.7, 1.3, 0.25, 0.6], [1.25, 0.92, 0.6, 1.6], [1.5, 1.14, 1.6, 1.78], [1.38, 1.02, 1.78, 1.95]];
  for (const [w, d, y0, y1] of steps) p.stone.push(box([0, (y0 + y1) / 2, 0], w, y1 - y0, d));
  const Y0 = 1.95;
  p.bronze.push(lathe([[0, Y0], [0.74, Y0], [0.76, Y0 + 0.04], [0.72, Y0 + 0.1], [0.7, Y0 + 0.2], [0, Y0 + 0.2]], 32));
  const y = Y0 + 0.2;
  const T = (a) => [a[0], a[1] + y, a[2]];
  const S = {
    pelvis: [-0.10, 0.98, 0], chest: [-0.08, 1.30, 0.02], neck: [-0.05, 1.52, 0.05], head: [-0.02, 1.66, 0.1],
    sL: [-0.27, 1.46, 0], sR: [0.16, 1.44, 0], eL: [-0.45, 1.20, 0.05], eR: [0.30, 1.16, 0.06], hL: [-0.55, 0.95, 0.1], hR: [0.25, 0.80, 0.08],
    hipL: [-0.17, 0.95, 0], hipR: [0.0, 0.95, 0], kL: [-0.20, 0.55, 0.03], kR: [0.10, 0.58, 0.14], aL: [-0.14, 0.14, 0], aR: [0.08, 0.42, 0.14], fL: [-0.12, 0.04, 0.2], fR: [0.1, 0.05, 0.2],
  };
  const K = {
    pelvis: [0.30, 0.34, 0.12], chest: [0.24, 0.58, 0.17], neck: [0.16, 0.74, 0.2], head: [0.09, 0.84, 0.24],
    sL: [-0.02, 0.68, 0.2], sR: [0.34, 0.70, 0.06], eL: [-0.06, 0.55, 0.28], eR: [0.46, 0.50, 0.2], hL: [0.02, 0.43, 0.2], hR: [0.12, 0.44, 0.26],
    hipL: [0.24, 0.33, 0.06], hipR: [0.4, 0.33, 0.06], kL: [0.0, 0.12, 0.3], kR: [0.45, 0.12, 0.3], aL: [0.2, 0.05, -0.1], aR: [0.5, 0.05, -0.1],
  };
  const mv = (J) => Object.fromEntries(Object.entries(J).map(([k, v]) => [k, T(v)]));
  p.bronze.push(...human(mv(S)), ...human(mv(K)));
  const s = mv(S);
  p.bronze.push(seg(s.hipL, [s.kL[0], s.kL[1] + 0.12, s.kL[2]], 0.13, 0.115), seg(s.hipR, [s.kR[0], s.kR[1] + 0.12, s.kR[2]], 0.13, 0.115));
  p.bronze.push(ball(T([-0.4, 1.08, 0.12]), 0.15, 0.2, 0.15));
  p.bronze.push(ball(T([-0.02, 1.72, 0.1]), 0.1, 0.07, 0.11));
  p.bronze.push(ball(T([0.10, 0.89, 0.25]), 0.1, 0.07, 0.11));
  p.bronze.push(box(T([0.12, 0.05, 0.25]), 0.12, 0.1, 0.3), box(T([-0.12, 0.05, 0.25]), 0.12, 0.1, 0.3));
  p.insc.push({ w: 1.25, h: 0.98, y: 1.1, z: 0.46 + 0.005, lines: [['THE PRIZE OF', 120], ['SUPERIORITY IN', 172], ['FOOTBALL WON BY', 224], ['THE UNIVERSITY', 276], ['OF CALIFORNIA', 328], ['1898 AND 1899', 392]] });
  return p;
}

// ---------------------------------------------------------------- The Last Dryad
function lastDryad() {
  const p = P();
  p.stone.push(lathe([[0, 0], [0.66, 0], [0.66, 0.1], [0.56, 0.12], [0.56, 1.22], [0.62, 1.26], [0.62, 1.38], [0, 1.38]], 8).rotateY(Math.PI / 8));
  p.bronze.push(lathe([[0, 1.38], [0.7, 1.38], [0.7, 1.45], [0.62, 1.5], [0, 1.5]], 6));
  p.insc.push({ w: 0.46, h: 0.3, y: 0.62, z: 0.56 * Math.cos(Math.PI / 8) + 0.004, lines: [['THE LAST DRYAD', 100], ['A. STIRLING CALDER', 150], ['1870-1945', 200]], bg: '#6d8a7c', ink: '#223b33', size: 0.5, plaque: true });
  const y = 1.5, T = (a) => [a[0], a[1] + y, a[2]];
  const trunk = [[-0.2, 0.0, 0], [-0.22, 0.4, 0], [-0.2, 0.8, 0], [-0.08, 1.0, 0], [0.1, 1.04, 0]].map(T);
  p.bronze.push(...tube(trunk, [0.26, 0.2, 0.17, 0.15, 0.14], 12));
  p.bronze.push(lathe([[0, y - 0.01], [0.42, y - 0.01], [0.3, y + 0.15], [0.2, y + 0.3], [0, y + 0.3]], 14).translate(-0.2, 0, 0));
  p.bronze.push(seg(T([0.15, 1.0, 0]), T([0.5, 1.28, 0]), 0.14, 0.11, 8));
  const J = {
    pelvis: [0.09, 1.1, 0], chest: [0.04, 1.6, 0.0], neck: [-0.02, 1.77, 0.04], head: [-0.03, 1.9, 0.07],
    sL: [-0.14, 1.68, 0], sR: [0.2, 1.64, 0], eL: [-0.26, 1.62, 0.1], eR: [0.30, 1.50, 0.1], hL: [-0.14, 1.82, 0.14], hR: [-0.10, 1.78, 0.16],
    hipL: [0.0, 1.05, 0], hipR: [0.17, 1.04, 0], kL: [-0.32, 1.43, 0.12], kR: [0.15, 0.86, 0.12], aL: [-0.26, 0.90, 0.1], aR: [0.38, 0.20, 0.08], fL: [-0.28, 0.78, 0.2], fR: [0.43, 0.03, 0.13],
  };
  const jj = Object.fromEntries(Object.entries(J).map(([k, v]) => [k, T(v)]));
  p.bronze.push(...human(jj, { s: 0.95, fem: true }));
  p.bronze.push(ball(T([-0.03, 1.94, 0.06]), 0.115, 0.11, 0.12));
  return p;
}

// ---------------------------------------------------------------- Grizzly Bear (granite on a granite boulder), faces -x
function grizzly() {
  const p = P();
  p.granite.push(ball([0, 0.1, 0], 1.05, 0.26, 0.55, 16, 8));
  p.granite.push(box([0, 0.33, 0], 1.25, 0.1, 0.56));
  const y = 0.38;
  p.granite.push(ball([0.15, y + 0.4, 0], 0.55, 0.23, 0.22, 22, 12));      // body
  p.granite.push(ball([-0.2, y + 0.46, 0], 0.27, 0.22, 0.22, 14, 10));     // shoulder hump
  p.granite.push(ball([-0.55, y + 0.47, 0], 0.17, 0.14, 0.14, 14, 10));     // head, lowered, mouth open
  p.granite.push(box([-0.72, y + 0.43, 0], 0.18, 0.08, 0.1));
  p.granite.push(box([-0.71, y + 0.36, 0], 0.16, 0.03, 0.09));
  p.granite.push(ball([-0.53, y + 0.59, 0.1], 0.035, 0.04, 0.025, 6, 4), ball([-0.53, y + 0.59, -0.1], 0.035, 0.04, 0.025, 6, 4));
  for (const [x, z, f] of [[-0.3, 0.13, 1], [-0.3, -0.13, 1], [0.55, 0.13, 0], [0.55, -0.13, 0]]) {
    p.granite.push(seg([x, y + 0.34, z], [x - 0.04, y + 0.03, z], f ? 0.1 : 0.12, 0.085, 10));
    p.granite.push(box([x - 0.09, y + 0.025, z], 0.2, 0.06, 0.12));
  }
  return p;
}

// ---------------------------------------------------------------- Pelican (Anthony Hall), bronze on a cobble pad; bird heads +x
function pelican() {
  const p = P();
  p.dark.push(lathe([[0, 0], [1.0, 0], [1.02, 0.03], [0.95, 0.07], [0, 0.07]], 20).scale(1, 1, 0.8));
  p.bronze.push(ball([0, 0.46, 0], 0.46, 0.33, 0.27, 20, 14));
  p.bronze.push(seg([-0.2, 0.3, 0], [-0.62, 0.12, 0], 0.22, 0.05, 10));
  p.bronze.push(...tube([[0.3, 0.42, 0], [0.46, 0.62, 0], [0.38, 0.86, 0], [0.26, 1.06, 0]], [0.14, 0.1, 0.075, 0.07], 10));
  p.bronze.push(ball([0.26, 1.08, 0], 0.1, 0.085, 0.075));
  p.bronze.push(seg([0.32, 1.09, 0], [0.97, 1.05, 0], 0.045, 0.012, 8));
  p.bronze.push(seg([0.32, 1.04, 0], [0.97, 1.02, 0], 0.03, 0.01, 8));
  const pouch = new THREE.Shape(); pouch.moveTo(0, 0); pouch.lineTo(0.6, 0.03); pouch.quadraticCurveTo(0.35, -0.24, 0.0, -0.1); pouch.lineTo(0, 0);
  p.bronze.push(new THREE.ShapeGeometry(pouch).translate(0.34, 1.0, 0));
  // wing: a fan of overlapping flight feathers radiating from the shoulder, plus a covert panel, raised and leaning back
  const wing = (z, sc, lean) => {
    const out = [], cx = 0.04, cy = 0.62;
    for (let i = 0; i < 15; i++) {
      const t = i / 14, ang = (106 + 34 * t) * Math.PI / 180, len = (1.45 - 0.55 * t * t) * sc, w0 = 0.14 * sc, w1 = 0.09 * sc;
      const sh = new THREE.Shape(); sh.moveTo(-w0 / 2, 0.1); sh.lineTo(w0 / 2, 0.1); sh.lineTo(w1 / 2, len); sh.lineTo(0, len + 0.07 * sc); sh.lineTo(-w1 / 2, len);
      const g = new THREE.ExtrudeGeometry(sh, { depth: 0.025, bevelEnabled: false });
      g.rotateZ(ang - Math.PI / 2); g.translate(cx, cy, 0.012 * i); out.push(g);
    }
    const cov = new THREE.Shape(); cov.moveTo(0.28 * sc, -0.1); cov.lineTo(-0.38 * sc, 0.1); cov.lineTo(-0.5 * sc, 0.95 * sc); cov.lineTo(0.05 * sc, 0.5 * sc); cov.lineTo(0.28 * sc, 0.2 * sc);
    out.push(new THREE.ExtrudeGeometry(cov, { depth: 0.05, bevelEnabled: false }).translate(cx - 0.02, cy, 0.03));
    const g = merge(out); g.translate(0, -cy, 0); g.rotateX(lean); g.translate(0, cy, z); return g;
  };
  p.bronze.push(wing(0.2, 1, -0.08), wing(-0.3, 0.9, 0.08));
  p.bronze.push(box([0.0, 0.1, 0.0], 0.5, 0.1, 0.3));
  return p;
}

const triCount = (g) => (g.index ? g.index.count : g.attributes.position.count) / 3;

export async function build(THREE_, ctx) {
  const t0 = performance.now();
  const NIGHT = (ctx.time || 'day') === 'night';
  const env = NIGHT ? envNight() : envGradient();
  const stoneTex = noiseTex([196, 186, 160], 30, 256, 5);
  const grTex = noiseTex([158, 160, 162], 46, 256, 9);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const mats = {
    bronze: std({ color: 0x557a6d, metalness: 0.5, roughness: 0.55, envMap: env, envMapIntensity: 0.9, side: THREE.DoubleSide }),
    stone: std({ color: 0xffffff, map: stoneTex, metalness: 0, roughness: 0.92, envMap: env, envMapIntensity: 0.3 }),
    granite: std({ color: 0xe0dcd6, map: grTex, metalness: 0.05, roughness: 0.78, envMap: env, envMapIntensity: 0.35 }),
    dark: std({ color: 0x77736a, roughness: 0.95 }),
  };
  const root = new THREE.Group(); root.name = 'statues'; let tris = 0;
  const builders = { football: footballPlayers, dryad: lastDryad, pelican, grizzly };
  for (const [name, mk] of Object.entries(builders)) {
    const part = mk(), g = new THREE.Group(); g.name = 'statue_' + name;
    for (const [k, list] of Object.entries(part)) {
      if (k === 'insc' || !list.length) continue;
      const geo = merge(list);
      if (k === 'stone' || k === 'granite' || k === 'dark') {
        const pos = geo.attributes.position, uv = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) { uv[2 * i] = pos.getX(i) + pos.getZ(i) * 0.7; uv[2 * i + 1] = pos.getY(i) + pos.getZ(i) * 0.3; }
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      }
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, mats[k]); m.castShadow = m.receiveShadow = true; g.add(m); tris += triCount(geo);
    }
    for (const q of part.insc) {
      const lines = q.lines.map(([t, y]) => ({ t, y, size: (q.size || 0.78) * 52 }));
      const tex = inscTex(lines, 512, Math.round(512 * q.h / q.w), { bg: q.bg || '#c3baa4', ink: q.ink || '#7a7260' });
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(q.w * (q.plaque ? 1 : 0.9), q.h * (q.plaque ? 1 : 0.9)), new THREE.MeshStandardMaterial({ map: tex, roughness: q.plaque ? 0.5 : 0.9, metalness: q.plaque ? 0.3 : 0, envMap: env, envMapIntensity: 0.3 }));
      pl.position.set(0, q.y, q.z); pl.receiveShadow = true; g.add(pl); tris += 2;
    }
    const pl = PLACES[name], [x, z] = pl.at;
    let gy = 1e9; for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.8, 0.8], [-0.8, -0.8]]) { const h = ctx.sampleGround(x + dx, z + dz); if (isFinite(h)) gy = Math.min(gy, h); }
    g.position.set(x, gy - 0.12, z); g.rotation.y = Math.atan2(pl.face[0], pl.face[1]);
    root.add(g);
  }
  root.userData.tris = tris; console.log('[statues] triangles', tris, 'build ms', Math.round(performance.now() - t0));
  return root;
}
