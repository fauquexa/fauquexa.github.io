// Runtime shared by the Porter family (pc6.js, pc6s.js, pc8d.js): one airframe with exchangeable groups of nodes. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './pc6/acmat.js?v=c1227e';
import { TurbopropSound } from './acsound.js?v=c1227e';
import { PistonSound } from './pistonsound.js?v=c1227e';
import { boardCrew } from './crew.js?v=c1227e';
const deg = Math.PI / 180, _v = new THREE.Vector3(), LR = ['L', 'R'];

/** two engines never turn at exactly the same speed: their slow beat is what a twin sounds like */
class TwinSound {
  constructor(p) { this.e = [.84, .6].map((k) => new PistonSound({ ...p, level: (p.level ?? 1) * k })); }
  get n() { return this.e[0].n; }
  start(ctx, out) { return Promise.all(this.e.map((q) => q.start(ctx, out))); }
  update(o = {}) { const r = o.rpm ?? 2000; this.e[0].update(o); this.e[1].update({ ...o, rpm: r * 1.0045 + 3 }); }
  stop() { for (const q of this.e) q.stop(); }
}

/** instrument canvas: two displays above, 8 x 4 round instruments below */
function screens() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d'), T = (s, x, y, col = '#e8f0f4', f = 15) => { g.fillStyle = col; g.font = `600 ${f}px sans-serif`; g.fillText(s, x, y); }; g.fillStyle = '#020304'; g.fillRect(0, 0, 1024, 1024);
  { const s = g.createLinearGradient(0, 0, 0, 270); s.addColorStop(0, '#0a4fae'); s.addColorStop(1, '#5ba4e6'); g.fillStyle = s; g.fillRect(0, 0, 512, 270); const e = g.createLinearGradient(0, 270, 0, 512); e.addColorStop(0, '#8a6a3c'); e.addColorStop(1, '#4a3014'); g.fillStyle = e; g.fillRect(0, 270, 512, 242);
    g.strokeStyle = '#fff'; g.lineWidth = 2; for (let k = -4; k < 5; k++) if (k) { const w = k % 2 ? 18 : 42; g.beginPath(); g.moveTo(256 - w, 250 + k * 28); g.lineTo(256 + w, 250 + k * 28); g.stroke(); } g.beginPath(); g.arc(256, 250, 160, -2.6, -.54); g.stroke(); g.fillStyle = '#ffd400'; g.fillRect(170, 247, 50, 6); g.fillRect(292, 247, 50, 6);
    g.fillStyle = 'rgba(8,10,14,.62)'; g.fillRect(24, 60, 76, 330); g.fillRect(396, 60, 92, 330); for (let k = 0; k < 9; k++) { T(String(140 - k * 10), 46, 84 + k * 38, '#dfe8ee', 18); T(String(8400 - k * 100), 410, 84 + k * 38, '#dfe8ee', 18); } g.fillStyle = '#000'; g.fillRect(28, 214, 70, 36); g.fillRect(398, 214, 88, 36); T('100', 40, 241, '#fff', 26); T('8000', 408, 241, '#fff', 26);
    g.fillStyle = 'rgba(5,7,10,.8)'; g.beginPath(); g.arc(256, 480, 110, 0, 7); g.fill(); g.strokeStyle = '#cfe'; g.lineWidth = 1.5; for (let k = 0; k < 72; k++) { const a = k * 5 * deg, r = k % 2 ? 104 : 96; g.beginPath(); g.moveTo(256 + 110 * Math.sin(a), 480 - 110 * Math.cos(a)); g.lineTo(256 + r * Math.sin(a), 480 - r * Math.cos(a)); g.stroke(); } T('124.700   119.625', 150, 26, '#0f6', 17); }
  g.save(); g.translate(512, 0); g.beginPath(); g.rect(0, 0, 512, 512); g.clip(); g.fillStyle = '#7d5a34'; g.fillRect(0, 0, 512, 512); for (let i = 0; i < 230; i++) { g.fillStyle = ['#4d7038', '#6d7f3c', '#a07040', '#b98a5a', '#8a4a30', '#d0b088'][i % 6]; g.beginPath(); g.ellipse((i * 137) % 512, (i * 89) % 512, 12 + (i * 13) % 34, 6 + (i * 7) % 18, i, 0, 7); g.fill(); } g.fillStyle = '#1c4c9c'; for (const [x, y, a, b, r] of [[210, 300, 80, 13, -.6], [330, 160, 60, 15, .5], [420, 380, 46, 10, .1]]) { g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill(); }
  g.strokeStyle = '#f3f'; g.lineWidth = 3; g.beginPath(); g.moveTo(140, 500); g.lineTo(260, 280); g.lineTo(400, 60); g.stroke(); g.fillStyle = 'rgba(4,8,10,.92)'; g.fillRect(0, 0, 104, 512); ['TRQ', 'ITT', 'NG', 'NP', 'FF', 'OIL', 'FUEL'].forEach((s, i) => { g.lineWidth = 5; g.strokeStyle = '#27e06a'; g.beginPath(); g.arc(44, 52 + i * 68, 22, 2.4, 5.4 + .15 * i); g.stroke(); T(s, 66, 58 + i * 68, '#dfe', 14); }); g.restore();
  const dial = (i, name, needle, marks = 10, face = '#0b0c0d') => { const x = 64 + (i % 8) * 128, y = 576 + Math.floor(i / 8) * 128; g.fillStyle = face; g.beginPath(); g.arc(x, y, 60, 0, 7); g.fill(); g.strokeStyle = '#f2f0e4'; for (let k = 0; k < marks * 2; k++) { const a = k * Math.PI / marks, r = k % 2 ? 53 : 48; g.lineWidth = k % 2 ? 1.4 : 3; g.beginPath(); g.moveTo(x + 58 * Math.sin(a), y - 58 * Math.cos(a)); g.lineTo(x + r * Math.sin(a), y - r * Math.cos(a)); g.stroke(); } T(name, x - name.length * 4, y + 24, '#e8e6da', 12); g.lineWidth = 4; g.strokeStyle = '#fbfaf2'; g.beginPath(); g.moveTo(x - 10 * Math.sin(needle), y + 10 * Math.cos(needle)); g.lineTo(x + 44 * Math.sin(needle), y - 44 * Math.cos(needle)); g.stroke(); g.fillStyle = '#222'; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); };
  [['', 0], ['KT', 2.2], ['ALT', .9], ['TURN', 0], ['HDG', .6], ['V/S', -1.57], ['RPM', 1.6], ['MAN', .4], ['FUEL', 1], ['OIL', .5], ['CHT', .9], ['AMP', 0], ['FF', 1.2], ['VAC', .2], ['CLK', 2.6], ['EGT', .7]].forEach(([n, a], i) => dial(i, n, a, i === 4 ? 18 : 10));
  { g.fillStyle = '#0a0b0c'; g.fillRect(0, 768, 128, 128); g.strokeStyle = g.fillStyle = '#efeadb'; g.lineWidth = 2; for (let k = 0; k < 13; k++) { g.beginPath(); g.moveTo(6 + k * 10, 772); g.lineTo(6 + k * 10, k % 3 ? 780 : 787); g.stroke(); } g.font = '700 24px sans-serif'; ['33', 'N', '3'].forEach((q, i) => g.fillText(q, [18, 55, 95][i], 814)); g.fillStyle = '#ff5030'; g.fillRect(63, 770, 2, 66); }      // compass card
  { const x = 64, y = 576; g.save(); g.beginPath(); g.arc(x, y, 52, 0, 7); g.clip(); g.fillStyle = '#3b7fc4'; g.fillRect(x - 60, y - 60, 120, 60); g.fillStyle = '#5a3d20'; g.fillRect(x - 60, y, 120, 60); g.restore(); g.strokeStyle = '#ffd400'; g.lineWidth = 4; g.beginPath(); g.moveTo(x - 30, y); g.lineTo(x - 10, y); g.moveTo(x + 10, y); g.lineTo(x + 30, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const _q = new THREE.Quaternion(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _u = new THREE.Vector3();
/** triangle list of o without the triangles whose centre (origin = centre of gravity) satisfies cut(x, y, z) */
function without(o, root, cut) {
  const i = o.geometry.index, p = o.geometry.attributes.position, keep = []; o.updateMatrix(); const m = o.matrix.clone(); if (o.parent !== root) { o.parent.updateMatrix(); m.premultiply(o.parent.matrix); }
  for (let t = 0; t < i.count; t += 3) { _u.set(0, 0, 0); for (let j = 0; j < 3; j++) _u.add(_a.fromBufferAttribute(p, i.getX(t + j)).applyMatrix4(m)); _u.divideScalar(3); if (!cut(_u.x, _u.y, _u.z)) keep.push(i.getX(t), i.getX(t + 1), i.getX(t + 2)); }
  return new THREE.BufferAttribute(new i.array.constructor(keep), 1);
}
/** colours of o changed by tint(x, y, z, [r, g, b, occlusion]) (0..255, in place) */
function tinted(o, root, tint) {
  const c = o.geometry.attributes.color, p = o.geometry.attributes.position, q = new Uint8Array(c.count * 4), v = [0, 0, 0, 0]; o.updateMatrix(); const m = o.matrix.clone(); if (o.parent !== root) { o.parent.updateMatrix(); m.premultiply(o.parent.matrix); }
  for (let i = 0; i < c.count; i++) { for (let k = 0; k < 4; k++) v[k] = Math.round(c.getComponent(i, k) * 255); _u.fromBufferAttribute(p, i).applyMatrix4(m); tint(_u.x, _u.y, _u.z, v); q.set(v, i * 4); }
  return new THREE.BufferAttribute(q, 4, true);
}
/** Undercarriage kits (floats, wheel-skis): one more small file, fetched only by the variants that name it in `kit`.
 *  kit: { file, surface, parked, hide: [nodes of the wheeled aircraft], cut(x, y, z) = true for triangles of the airframe that go too, ride: { node: parent } } */
async function loadKit(k, url, { M, S, N, root, mats, lod, self }) {
  const [g, c, d] = await Promise.all([loadGLBZ(url(k.file + '.glbz')), loadTexture(url(k.tex + '.webp')), loadTexture(url(k.tex + '_d.webp'), { srgb: false, rg: true })]), skin = M.paint(c, d, 2048), own = [], K = { ...k, own, tex: [c, d], nodes: {}, cuts: [] };
  g.scene.updateMatrixWorld(true); for (const o of [...g.scene.children]) { own.push(o); root.add(o); }
  for (const o of own) o.traverse((q) => { if (q.name) K.nodes[q.name] ??= q; if (q.isMesh) { q.material = q.material.name === 'paint' ? skin : mats[q.material.name]; q.onBeforeRender = self.relative; const l = lod.out[q.userData.lod]; if (l) { l.push(q); q.visible = q.userData.lod === lod.a; } } });
  for (const n in k.ride ?? {}) { const p = N[k.ride[n]], o = K.nodes[n]; o.position.sub(p.position); p.add(o); }
  for (const n in K.nodes) K.nodes[n].userData.at = K.nodes[n].position.clone();
  if (k.cut) for (const n of ['airframe']) for (const o of N[n].children) {                   // the same mesh with a shorter list of triangles; the full list stays untouched
    if (o.isMesh && o.material === mats.parts) K.cuts.push({ o, full: o.geometry.index, less: without(o, root, k.cut) });
  }
  K.tints = []; for (const n in k.tint ?? {}) for (const o of N[n].children) if (o.isMesh && o.material === mats.parts) K.tints.push({ o, was: o.geometry.attributes.color, now: tinted(o, root, k.tint[n]) });
  return K;
}

/** def: { id, v, flights: { key: flight }, props: { node: { blades, diameter, dir } }, groups: [prefixes of all exchangeable nodes], variants: { name: { skin, flight, tips, show: [prefixes] } } } */
export async function loadPorter(def, { renderer, uniforms, variant, seed }) {
  const url = (f) => new URL('./' + def.id + '/' + f + '?v=' + def.v, import.meta.url).href, VAR = def.variants, first = Object.keys(VAR)[0]; if (!VAR[variant]) variant = first;
  const kits = {}, tex = {}, skin = async (v) => (tex[VAR[v].skin] ??= await loadTexture(url(`livery_${VAR[v].skin}.webp`))), [gltf, col, det] = await Promise.all([loadGLBZ(url(def.id + '.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = def.id; group.add(root);
  const mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass([.10, .12, .13, .075]), cabinGlass: M.glass([.05, .06, .065, .34]), screen: M.screen(screens()) }, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; }); if (N.headL) N.headF = N.headL;
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name;
    if (m === 'glow') { const k = o.parent.name; o.material = glow[k] ??= M.glow(k.startsWith('navL') ? 0xff2a12 : k.startsWith('navR') ? 0x18ff50 : k === 'beacon' ? 0xff3018 : 0xfff2dd, k.startsWith('nav') ? 5 : k.startsWith('strobe') || k === 'beacon' ? 30 : 11); } else o.material = mats[m === 'glass' && o.parent.name === 'glass' ? 'cabinGlass' : m];
    if (m === 'glass') o.renderOrder = 4;
  });
  for (const n in def.drop ?? {}) for (const o of N[n].children) if (o.isMesh && o.material === mats.parts) o.geometry.setIndex(without(o, root, def.drop[n]));
  const sph = new THREE.Vector3(0, .5, 1.0), extras = root.userData, lod = new Lod(root), self = new SelfShadow(S, 9.4);
  // one blurred disc for every propeller
  const props = Object.keys(def.props).map((k) => N[k]).map((o) => {
    const p = def.props[o.name], R = p.diameter / 2, g = new THREE.CircleGeometry(R, 72), q = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < q.count; i++) u.setXY(i, q.getX(i) / (2 * R) + .5, q.getY(i) / (2 * R) + .5); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(q.count * 4).fill(1), 4));
    const m = M.disc(p.blades, [1 - .05 / R, .04 / R, 1 - .01 / R, .01 / R]), d = new THREE.Mesh(g, m); d.position.copy(o.position); d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...o.userData.axis)); d.renderOrder = 5; root.add(d); self.skip.add(d); return { o, d, m, dir: p.dir ?? 1, blades: [...Array(p.blades).keys()].map((i) => N[`${o.name}_b${i}`]) };
  });
  const alt = Object.keys(N).filter((n) => !N[n].isMesh && def.groups.some((g) => n.startsWith(g))), st = { p: 0, r: 0, y: 0, f: 0, np: 0, ang: 0, wheel: 0, t: 0, cfg: VAR[variant] };
  const kitOf = (v) => VAR[v].kit && (kits[VAR[v].kit] ??= loadKit(def.kits[VAR[v].kit], url, { M, S, N, root, mats, lod, self })), away = [...new Set(Object.values(def.kits ?? {}).flatMap((k) => k.hide ?? []))];
  const wear = (K) => {        // K: loaded kit or undefined
    if (K === st.kit && st.worn) return; st.worn = true; const old = st.kit; if (old) { for (const o of old.own) o.visible = false; for (const c of old.cuts) c.o.geometry.setIndex(c.full); for (const c of old.tints) c.o.geometry.setAttribute('color', c.was); }
    for (const n of away) N[n].visible = !K?.hide?.includes(n); st.kit = K; api.surface = K?.surface; api.wheels = K?.parked ?? wheels; st.wr = st.wa = 0; st.ski = K?.surface.kind === 'ski' ? 1 : 0; if (!K) return;
    for (const o of K.own) o.visible = true; for (const c of K.cuts) c.o.geometry.setIndex(c.less); for (const c of K.tints) c.o.geometry.setAttribute('color', c.now);
  };
  /** water rudders follow the pedals and come up with speed; skis stand below the wheels except on hard ground; their cables follow */
  const kitMove = (dt, { V, wow, water, snow, skis }) => {
    const K = st.kit, k = K.nodes; if (K.surface.kind === 'float') {
      const e = (n, v, tau) => (st[n] = dt > 0 ? follow(st[n], v, dt, tau) : v), down = e('wr', water > .25 ? 1 - sstep(6, 11, V) : 0, .5), turn = e('wa', st.y * 28 * deg * down, .15); for (const s of LR) { hinge(k['wrPost' + s], turn); hinge(k['wrBlade' + s], k['wrBlade' + s].userData.down * .69 * down); } return;
    }
    const want = skis ?? (wow > .02 && snow < .02 ? 0 : 1); st.ski = dt > 0 ? st.ski + clamp(want - st.ski, -dt / 2.5, dt / 2.5) : want;
    for (const s of LR) {
      const o = k['ski' + s], g = N['gear' + s], T = o.userData.travel * st.ski; o.position.copy(o.userData.at).addScaledVector(_a.fromArray(o.userData.dir), T);
      for (const c of ['cable0' + s, 'cable1' + s]) { const w = k[c]; _b.fromArray(w.userData.p1); _u.copy(_b).sub(w.position); const l = _u.length(); _u.divideScalar(l); _b.sub(g.position).addScaledVector(_a.fromArray(o.userData.dir), T).applyQuaternion(g.quaternion).add(g.position).sub(w.position); const m = _b.length(); w.quaternion.setFromUnitVectors(_u, _b.divideScalar(m)); w.scale.setScalar(m / l); }
    }
  };
  const dress = (v) => {
    const c = st.cfg = VAR[v]; for (const n of alt) N[n].visible = c.show.some((g) => n.startsWith(g)) && !c.hide?.includes(n); for (const p of props) { p.on = p.o.visible; p.d.visible = p.on; } for (const k in glow) if (/(H4|H2|D)$/.test(k)) N[k].visible = k.endsWith(c.tips); api.flight = def.flights[c.flight];
    const s = api.flight.sound, want = s.twin ? TwinSound : s.piston ? PistonSound : TurbopropSound; if (!(api.sound instanceof want)) { const on = api.sound?.n; api.sound?.stop(); const q = api.sound = new want(s), start = q.start.bind(q); q.start = (ctx, out = ctx.destination) => { st.out = [ctx, out]; return start(ctx, out); }; if (on) q.start(...st.out); }        // goes on through the output it was given first (volume, mute)
  };
  const G = extras.ground, tilt = Math.atan2(G.main[0] - G.nose[0], G.main[1] - G.nose[1]), wheels = (extras.cg[1] - G.nose[0]) * Math.cos(tilt) - (extras.cg[2] - G.nose[1]) * Math.sin(tilt), eye = extras.eyeL;        // tail-dragger: height of the origin when parked; pilot's eye
  const look = LR.map(() => ({ a: 0, to: 0, t: 1 }));
  const api = {
    group, flight: null, materials: M, nodes: N, extras, variant, lod, sound: null, eye, wheels,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr, flaps 0..1; trim -1..1; V m/s; wow = weight on wheels 0..1; the undercarriage is fixed */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, flaps = 0, V = 0, camPos = null, wow = 0, rpm = null, lights = true, blur = null, look: lk = 0, trim = 0, water = 0, snow = 0, skis = null } = {}) {
      const hard = wow; wow = Math.max(wow, snow);
      const F = api.flight, D = F.deflection; st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .07); e('r', clamp(roll, -1, 1), .07); e('y', clamp(yaw, -1, 1), .08); e('f', clamp(flaps, 0, 1), 1.2);
      const el = -st.p * (st.p > 0 ? D.elevatorUp : D.elevatorDown) * deg, ail = (v) => (v > 0 ? -D.aileronUp : -D.aileronDown) * v * deg;
      for (const s of LR) { hinge(N['elevator' + s], el); hinge(N['stab' + s], trim * 4 * deg); hinge(N['flap' + s], st.f * D.flaps[D.flaps.length - 1] * deg); hinge(N['stick' + s], st.p * .16); hinge(N['gear' + s], -N['gear' + s].userData.droop * (1 - wow)); } hinge(N.rudder, st.y * D.rudder * deg); hinge(N.aileronR, ail(st.r)); hinge(N.aileronL, ail(-st.r)); hinge(N.tailGear, -st.y * 25 * deg * wow);
      if (st.kit) kitMove(dt, { V, wow: hard, water, snow, skis });
      LR.forEach((s, i) => { const h = look[i]; h.t -= dt; if (h.t < 0) { h.t = 2 + 4 * Math.random(); h.to = (Math.random() - .5) * .7; } h.a = follow(h.a, h.to, dt, .4); if (N['head' + s]) hinge(N['head' + s], (i ? .6 : 1) * lk + h.a - st.r * .15); });
      hinge(N.levers, .25 - .7 * clamp(thr, 0, 1)); if (wow > 0) { st.wheel -= V * dt; hinge(N.wheelL, st.wheel / .305); hinge(N.wheelR, st.wheel / .305); hinge(N.tailWheel, st.wheel / .196); }
      const P = F.prop, want = rpm ?? (thr <= 0 && V < 1 ? P.groundIdle : P.rpm), rps = e('np', want, 1.1) / 60; st.ang = (st.ang + rps * 2 * Math.PI * dt) % (2 * Math.PI); st.creep = ((st.creep || 0) + dt * 1.1) % (2 * Math.PI); const b = blur ?? sstep(.35, 1.1, rps * 2 * Math.PI / 60);
      props.forEach((p, i) => { if (!p.on) return; hinge(p.o, p.dir * (st.ang + i * .4)); for (const q of p.blades) q.visible = b < .98; p.d.visible = b > .02; p.m.uniforms.uBlur.value = b; p.m.uniforms.uPhase.value = p.dir * st.creep + i * .4; p.d.updateMatrixWorld(); p.m.uniforms.uCtr.value.copy(p.d.matrixWorld); });
      if (camPos && N.headL) N.headL.visible = camPos.distanceTo(_v.fromArray(eye).applyQuaternion(group.quaternion).multiplyScalar(group.scale.x).add(group.position)) > .45 * group.scale.x;        // seen from the pilot's eye the own head is not drawn
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position))); const L = lights ? 1 : 0, fl = (o) => { const q = (st.t + o) % 1.3; return q < .05 || (q > .12 && q < .17) ? 1 : 0; };
      for (const k in glow) glow[k].uniforms.uOn.value = k.startsWith('nav') ? L : k.startsWith('strobe') ? L * fl(0) * (st.cfg.strobes === false ? 0 : 1) : k === 'beacon' ? L * fl(.65) : L * (V < 45 ? 1 : 0);
    },
    async setVariant(name) { if (!VAR[name]) name = first; api.variant = name; const [map, kit] = await Promise.all([skin(name), kitOf(name)]); if (api.variant !== name) return; mats.paint.uniforms.uMap.value = map; dress(name); wear(kit); },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); for (const k of Object.values(kits)) Promise.resolve(k).then((q) => q.tex.forEach((t) => t.dispose())); root.traverse((o) => o.geometry?.dispose()); api.sound?.stop(); },
  };
  root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); dress(variant); wear(await kitOf(variant));
  api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: LR.filter((q) => N['pilot' + q]).map((q) => ({ body: 'pilot' + q, head: 'head' + q, gear: 'headset', shades: .5, ...def.crew?.[q] })) }); return api;
}
