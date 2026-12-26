// Pilatus PC-7, turboprop trainer. Geometry + livery: tools/aircraft/pc7.py, pc7_air.py, pc7_livery.py. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './pc7/acmat.js?v=c1227d';
import { TurbopropSound } from './acsound.js?v=c1227d';
import { PC7_FLIGHT } from './pc7_flight.js?v=c1227d';

const V_ = '5', url = (f) => new URL('./pc7/' + f + '?v=' + V_, import.meta.url).href;
const deg = Math.PI / 180, _v = new THREE.Vector3();
export const LIVERIES = { 'PC-7 Team A-915': 'team', 'Swiss Air Force A-901': 'a901' };
export const VARIANTS = Object.keys(LIVERIES);

/** faces of the instrument board; the bezels are geometry (same table in tools/aircraft/pc7.py). Own drawing in the style of the type */
function screens() {
  const W = 1536, H = 688, w = .335, h = .150, k = W / (2 * w), c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), X = (x) => (x + w) * k, Y = (y) => (h - y) * k;
  g.fillStyle = '#2b3b32'; g.fillRect(0, 0, W, H); g.textAlign = 'center'; g.textBaseline = 'middle'; const T = (s, x, y, f = 14, col = '#e9ece8') => { g.fillStyle = col; g.font = `600 ${f}px sans-serif`; g.fillText(s, x, y); };
  const arc = (x, y, r, a, b, col, lw) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.arc(x, y, r, (a - 90) * deg, (b - 90) * deg); g.stroke(); };
  /** round dial: scale from a0 to a1 degrees (0 = up), numbers, needles [angle, length, half width], coloured arcs [from, to, colour] */
  const dial = (x, y, r, name, a0, a1, nums, nd, bands = [], sub = 5) => {
    const cx = X(x), cy = Y(y), R = r * k; g.fillStyle = '#070809'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); const n = nums.length - 1, N = n * sub; for (const [p, q, col] of bands) arc(cx, cy, R * .93, p, q, col, R * .07);
    for (let i = 0; i <= N; i++) {
      const a = (a0 + (a1 - a0) * i / N - 90) * deg, big = i % sub === 0, ri = big ? .78 : .86; g.strokeStyle = '#eceee9'; g.lineWidth = big ? R * .035 : R * .018; g.beginPath(); g.moveTo(cx + R * .95 * Math.cos(a), cy + R * .95 * Math.sin(a)); g.lineTo(cx + R * ri * Math.cos(a), cy + R * ri * Math.sin(a)); g.stroke();
      if (big) T(nums[i / sub], cx + R * .61 * Math.cos(a), cy + R * .61 * Math.sin(a), R * .22);
    }
    T(name, cx, cy + R * .30, R * .15, '#c9cdc8');
    for (const [a, L, lw] of nd) { const t = (a - 90) * deg, dx = Math.cos(t), dy = Math.sin(t); g.fillStyle = '#f4f5ef'; g.beginPath(); g.moveTo(cx + dx * R * L, cy + dy * R * L); g.lineTo(cx - dy * R * lw, cy + dx * R * lw); g.lineTo(cx - dx * R * .2, cy - dy * R * .2); g.lineTo(cx + dy * R * lw, cy - dx * R * lw); g.fill(); }
    g.fillStyle = '#1a1c1d'; g.beginPath(); g.arc(cx, cy, R * .09, 0, 7); g.fill();
  };
  const GR = '#1f9c45', RD = '#d22a1c';
  dial(-.155, .070, .040, 'KNOTS', 20, 340, ['40', '80', '120', '160', '200', '240', '280'], [[205, .82, .045]], [[62, 330, GR], [330, 336, RD]]);
  dial(-.155, -.022, .036, 'BANK', -60, 60, ['L', '', 'R'], [[0, .7, .05]], [], 3); g.fillStyle = '#e9ebe6'; g.fillRect(X(-.155) - 38, Y(-.022) + 38, 76, 15); g.fillStyle = '#111'; g.beginPath(); g.arc(X(-.155), Y(-.022) + 45.5, 7, 0, 7); g.fill();
  dial(-.232, .062, .030, 'FLAPS', 90, 180, ['0', '23', '50'], [[90, .75, .05]], [], 1); dial(-.232, -.012, .030, 'TRIM', -60, 60, ['DN', '', 'UP'], [[8, .7, .05]], [], 4); dial(-.292, .030, .022, 'G', -120, 120, ['-3', '0', '3', '6'], [[-40, .75, .05]], [[-110, 112, GR]], 3);
  dial(.135, .070, .040, 'ALT', 0, 360, ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', ''], [[128, .85, .04], [66, .52, .06]]); dial(.135, -.022, .036, 'V/S', -90, 230, ['0', '.5', '1', '2', '4'], [[-90, .8, .045]], [], 4);
  dial(.208, .092, .027, 'TORQUE', -140, 120, ['0', '10', '20', '30', '40'], [[66, .78, .05]], [[-120, 86, GR], [86, 90, RD]]); dial(.208, .030, .027, 'ITT', -140, 120, ['2', '4', '6', '8', '10'], [[34, .78, .05]], [[-60, 42, GR], [42, 46, RD]]); dial(.208, -.032, .027, 'NG %', -140, 130, ['0', '30', '60', '90', '110'], [[72, .78, .05]], [[0, 98, GR], [98, 102, RD]], 3);
  dial(.266, .078, .022, 'OIL', -130, 130, ['0', '50', '100'], [[20, .75, .06]], [[-10, 60, GR]], 4); dial(.266, .026, .022, 'FUEL L', -130, 130, ['0', '100', '240'], [[48, .75, .06]], [[-130, -110, RD]], 4); dial(.266, -.026, .022, 'FUEL R', -130, 130, ['0', '100', '240'], [[52, .75, .06]], [[-130, -110, RD]], 4);
  const efis = (y, f) => { const a = .058, b = .052; g.save(); g.beginPath(); g.rect(X(-.012 - a), Y(y + b), 2 * a * k, 2 * b * k); g.clip(); f(X(-.012), Y(y), a * k, b * k); g.restore(); };
  efis(.062, (x, y, a, b) => {
    g.fillStyle = '#1466bd'; g.fillRect(x - a, y - b, 2 * a, b + 6); g.fillStyle = '#6b431b'; g.fillRect(x - a, y + 6, 2 * a, b); g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(x - a, y + 6); g.lineTo(x + a, y + 6); g.stroke();
    for (let i = -4; i < 5; i++) if (i) { const q = i % 2 ? 12 : 27, z = y + 6 + i * 17; g.beginPath(); g.moveTo(x - q, z); g.lineTo(x + q, z); g.stroke(); if (!(i % 2)) for (const s of [-41, 41]) T(String(Math.abs(i) * 5), x + s, z, 13); }
    arc(x, y + 6, 98, -58, 58, '#fff', 2); for (const q of [-45, -30, -20, -10, 0, 10, 20, 30, 45]) { const t = (q - 90) * deg; g.beginPath(); g.moveTo(x + 98 * Math.cos(t), y + 6 + 98 * Math.sin(t)); g.lineTo(x + 108 * Math.cos(t), y + 6 + 108 * Math.sin(t)); g.stroke(); }
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(x, y - 90); g.lineTo(x - 7, y - 78); g.lineTo(x + 7, y - 78); g.fill(); g.fillStyle = '#ffd800'; g.fillRect(x - 78, y + 3, 40, 6); g.fillRect(x + 38, y + 3, 40, 6); g.fillRect(x - 3, y + 3, 6, 6); T('HDG', x - 108, y - 105, 14, '#7dff8a'); T('ALT', x + 108, y - 105, 14, '#7dff8a');
  });
  efis(-.055, (x, y, a, b) => {
    g.fillStyle = '#04070a'; g.fillRect(x - a, y - b, 2 * a, 2 * b); g.strokeStyle = '#e8f0f2'; g.lineWidth = 2; for (let i = 0; i < 72; i++) { const t = (i * 5 - 23) * deg, r = i % 2 ? 80 : 74; g.beginPath(); g.moveTo(x + 88 * Math.sin(t), y - 88 * Math.cos(t)); g.lineTo(x + r * Math.sin(t), y - r * Math.cos(t)); g.stroke(); }
    for (let i = 0; i < 12; i++) { const t = (i * 30 - 23) * deg; T(['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'][i], x + 60 * Math.sin(t), y - 60 * Math.cos(t), 15); }
    g.strokeStyle = '#ff48ff'; g.lineWidth = 4; const t = 16 * deg; for (const [p, q, o] of [[-72, -38, 0], [38, 72, 0], [-32, 32, 9]]) { g.beginPath(); g.moveTo(x + p * Math.sin(t) + o, y - p * Math.cos(t)); g.lineTo(x + q * Math.sin(t) + o, y - q * Math.cos(t)); g.stroke(); }
    g.strokeStyle = '#ffd800'; g.beginPath(); g.moveTo(x, y - 14); g.lineTo(x, y + 20); g.moveTo(x - 15, y); g.lineTo(x + 15, y); g.moveTo(x - 6, y + 17); g.lineTo(x + 6, y + 17); g.stroke(); T('023°', x, y - 104, 18); T('14.2 NM', x - 92, y - 104, 13, '#5fe0ff'); T('GS 178', x + 96, y - 104, 13, '#7dff8a');
  });
  ['BAT', 'GEN', 'INV', 'PITOT', 'NAV', 'STRB', 'LDG', 'TAXI', 'PNL'].forEach((s, i) => T(s, X(-.27 + .062 * i), Y(-.144), 11, '#d5d8d3')); T('PC-7', X(-.292), Y(.092), 17, '#c9cdc8');
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/** normals are stored with 8 bits, too coarse for sharp reflections in glass: rebuild them from the mesh and smooth them */
function smoothGlass(g) {
  const p = g.attributes.position, ix = g.index.array, n = p.count, key = new Map(), id = new Int32Array(n), P = []; for (let i = 0; i < n; i++) { const q = [p.getX(i), p.getY(i), p.getZ(i)], k = q.map((v) => Math.round(v * 5000)).join(); if (!key.has(k)) { key.set(k, P.length); P.push(q); } id[i] = key.get(k); }
  const m = P.length, old = g.attributes.normal, ref = new Float64Array(m * 3); let N = new Float64Array(m * 3); for (let i = 0; i < n; i++) { ref[id[i] * 3] = old.getX(i); ref[id[i] * 3 + 1] = old.getY(i); ref[id[i] * 3 + 2] = old.getZ(i); }
  const near = Array.from({ length: m }, () => new Set()), norm = (a) => { for (let i = 0; i < m; i++) { const L = Math.hypot(a[i * 3], a[i * 3 + 1], a[i * 3 + 2]) || 1; for (let k = 0; k < 3; k++) a[i * 3 + k] /= L; } }; for (let t = 0; t < ix.length; t += 3) for (let k = 0; k < 3; k++) { const a = id[ix[t + k]], b = id[ix[t + (k + 1) % 3]]; near[a].add(b); near[b].add(a); }
  // each vertex: plane fit of the normals round it (value and slope), so that the edges of the pane do not bend
  N.set(ref); norm(N);
  for (let r = 0; r < 3; r++) {
    const Q = new Float64Array(m * 3); for (let i = 0; i < m; i++) { const ring = new Set([i]); for (const a of near[i]) { ring.add(a); for (const b of near[a]) ring.add(b); } let nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], ax = Math.abs(nx) < .8 ? [1, 0, 0] : [0, 1, 0], u = new THREE.Vector3(...ax).cross(_v.set(nx, ny, nz)).normalize(), w = _v.set(nx, ny, nz).clone().cross(u), S = [0, 0, 0, 0, 0, 0], B = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      for (const j of ring) { const dx = P[j][0] - P[i][0], dy = P[j][1] - P[i][1], dz = P[j][2] - P[i][2], a = dx * u.x + dy * u.y + dz * u.z, b = dx * w.x + dy * w.y + dz * w.z; S[0]++; S[1] += a; S[2] += b; S[3] += a * a; S[4] += a * b; S[5] += b * b; for (let k = 0; k < 3; k++) { const v = N[j * 3 + k]; B[k][0] += v; B[k][1] += v * a; B[k][2] += v * b; } }
      const [s, a, b, aa, ab, bb] = S, c0 = aa * bb - ab * ab, c1 = ab * b - a * bb, c2 = a * ab - aa * b, det = s * c0 + a * c1 + b * c2, ok = Math.abs(det) > 1e-14; for (let k = 0; k < 3; k++) Q[i * 3 + k] = ok ? (B[k][0] * c0 + B[k][1] * c1 + B[k][2] * c2) / det : N[i * 3 + k]; }
    N = Q; norm(N);
  }
  const o = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) o[i * 3 + k] = N[id[i] * 3 + k]; g.setAttribute('normal', new THREE.BufferAttribute(o, 3));
}

export async function load({ renderer, uniforms, variant = VARIANTS[0] }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('pc7.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}, scr = screens(); group.name = 'pc7'; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), inner: M.parts(1.7), ...M.crew(2), glass: M.glass(), screen: M.screen(scr) }, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name;
    if (m === 'glow') { const k = o.parent.name; glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff3018 : 0xfff2dd, k.startsWith('nav') ? 5 : k.startsWith('strobe') || k === 'beacon' ? 30 : 11); o.material = glow[k]; } else o.material = mats[m === 'parts' && o.parent.userData.inside ? 'inner' : m];
    if (m === 'glass') { o.renderOrder = 4; o.material.forceSinglePass = false; smoothGlass(o.geometry); }
  });
  const sph = new THREE.Vector3(0, .25, .9), extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 6.4), LR = ['L', 'R'];
  // propeller disc
  const RP = 1.18, ax = new THREE.Vector3(...N.prop.userData.axis), dg = new THREE.CircleGeometry(RP, 72); { const p = dg.attributes.position, u = dg.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / RP / 2 + .5, p.getY(i) / RP / 2 + .5); }
  dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(dg.attributes.position.count * 4).fill(1), 4));
  const dm = M.disc(3, [9, -1, 9, -1]), disc = new THREE.Mesh(dg, dm); disc.position.copy(N.prop.position); disc.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), ax); disc.renderOrder = 5; root.add(disc); self.skip.add(disc);
  const blades = [0, 1, 2].map((i) => N['blade' + i]);
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); }
  const st = { p: 0, r: 0, y: 0, f: 0, np: 0, creep: 0, ang: 0, gear: -1, wheel: 0, t: 0 }, heads = { t: 0, a: 0, b: 0, ta: 0, tb: 0 };
  const legs = ['noseStrut', 'strutL', 'strutR'].map((n) => ({ o: N[n], p: N[n].position.clone(), d: new THREE.Vector3(...N[n].userData.axis).normalize().multiplyScalar(N[n].userData.slide) }));
  const links = ['noseGearLink', 'noseStrutLink', 'gearLinkL', 'gearLinkR', 'strutLinkL', 'strutLinkR'].map((n) => N[n]);
  /** the nose door opens first and stays open; the main legs have no doors */
  function gearPose(t) {
    hinge(N.noseDoor, -N.noseDoor.userData.open * sstep(0, .25, t)); hinge(N.noseGear, -N.noseGear.userData.up * (1 - sstep(.18, .92, t)));
    LR.forEach((s, i) => { const q = 1 - sstep(.05 + .05 * i, .95 + .05 * i, t); hinge(N['gear' + s], N['gear' + s].userData.up * q); hinge(N['brace' + s], N['brace' + s].userData.up * q); }); st.gear = t;
  }
  const D = PC7_FLIGHT.deflection, G = extras.ground, gp = Math.atan2(G.main[0] - G.nose[0], G.main[1] - G.nose[1]), wheels = -((G.main[0] - extras.cg[1]) * Math.cos(gp) - (G.main[1] - extras.cg[2]) * Math.sin(gp));
  const api = {
    group, flight: PC7_FLIGHT, materials: M, nodes: N, extras, variant, lod, eye: extras.eyeF, wheels,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, gearT (1 = down), flaps (1 = 50 degrees) 0..1; no airbrake; V m/s; wow = weight on wheels 0..1 */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, gearT = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .06); e('y', clamp(yaw, -1, 1), .07); e('f', clamp(flaps, 0, 1), .9);
      const el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => -(v > 0 ? D.aileronUp : D.aileronDown) * v * deg; hinge(N.elevatorL, el); hinge(N.elevatorR, el); hinge(N.rudder, st.y * D.rudder * deg); hinge(N.aileronR, ail(st.r)); hinge(N.aileronL, ail(-st.r));
      for (const s of LR) { hinge(N['flap' + s], st.f * D.flaps[1] * deg); hinge(N['flapIn' + s], st.f * D.flaps[1] * deg); } hinge(N.flapC, st.f * D.flaps[1] * deg);
      hinge(N.stickF, st.p * .16); hinge(N.stickR, st.p * .16); heads.t -= dt; if (heads.t < 0) { heads.t = 1.5 + 3 * Math.random(); heads.ta = (Math.random() - .5) * .5; heads.tb = (Math.random() - .5) * .6; }
      heads.a = follow(heads.a, heads.ta, dt, .35); heads.b = follow(heads.b, heads.tb, dt, .45); hinge(N.headF, look + heads.a - st.r * .25); hinge(N.headR, look * .6 + heads.b - st.r * .2);
      if (gearT !== st.gear) gearPose(gearT); for (const q of legs) q.o.position.copy(q.p).addScaledVector(q.d, wow); for (const q of links) { const u = q.userData; hinge(q, Math.acos(clamp((u.d0 - u.slide * wow) / 2 / u.len, -1, 1)) - Math.acos(u.d0 / 2 / u.len)); } if (wow > 0 && gearT > .9) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .24); hinge(N.wheelR, st.wheel / .24); hinge(N.noseWheel, st.wheel / .217); }
      // constant-speed propeller: 2200 rpm in flight, about 1250 at ground idle (estimated)
      const want = rpm ?? (thr <= 0 && V < 1 ? 1250 : 2200), rps = e('np', want, 1.2) / 60; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = (st.creep + dt * 1.1) % (2 * Math.PI); hinge(N.prop, st.ang);
      const b = blur ?? sstep(.35, 1.1, rps * 2 * Math.PI / 60); for (const q of blades) q.visible = b < .98; disc.visible = b > .02; dm.uniforms.uBlur.value = b; dm.uniforms.uPhase.value = st.creep;
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position)));
      const L = lights ? 1 : 0, fl = (o) => { const q = (st.t + o) % 1.25; return q < .05 || (q > .12 && q < .17) ? 1 : 0; }, dn = gearT > .98 ? L : 0, on = { navL: L, navR: L, tailLight: L, strobeL: L * fl(0), strobeR: L * fl(0), beacon: L * fl(.6), taxiLightL: dn, taxiLightR: dn }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
      disc.updateMatrixWorld(); dm.uniforms.uCtr.value.copy(disc.matrixWorld);
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); scr.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  const ts = new TurbopropSound(PC7_FLIGHT.sound), up = ts.update.bind(ts); ts.update = (o = {}) => up({ ...o, rpm: st.np }); api.sound = ts;
  gearPose(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
