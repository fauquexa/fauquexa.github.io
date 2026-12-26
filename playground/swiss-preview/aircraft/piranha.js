// ALR Piranha 6, a light Swiss fighter project of about 1981 that was never built. Geometry + paint: tools/aircraft/piranha.py, piranha_air.py, piranha_livery.py; sources: piranha.md. Interface: see index.js.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './acmat.js?v=c1227f';
import { JetSound } from './acsound.js?v=c1227f';
import { dials } from './dials.js?v=c1227f';
import { PIRANHA_FLIGHT } from './piranha_flight.js?v=c1227f';
const V_ = '1', url = (f) => new URL('./piranha/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3(), _a = new THREE.Vector3(), _q = new THREE.Quaternion(), LR = ['L', 'R'];
export const LIVERIES = { 'White, as the flying model': 'freeflight', 'Two greys, with Swiss crosses': 'grey' };
export const VARIANTS = Object.keys(LIVERIES);
const swap = (m, ...q) => { for (const [a, b] of q) { if (!m.fragmentShader.includes(a)) console.warn('piranha.js: shader text not found:', a); m.fragmentShader = m.fragmentShader.replace(a, b); } return m; };
// jet flame of the reheat, taken over from mirage3rs.js
const NOISE = /* glsl */`
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + 1.0), f.x), f.y); }
float fbm(vec2 p) { return 0.55 * vn(p) + 0.3 * vn(p * 2.03 + 7.1) + 0.15 * vn(p * 4.1 + 3.3); }`;
const FLAME_V = /* glsl */`
#ifdef JETP
uniform mat4 uJetP;
#endif
uniform float uX0, uLen; varying vec3 vR, vN; varying float vS, vA;
void main() { vec4 eye = modelViewMatrix * vec4(position, 1.0); vR = eye.xyz; vN = normalMatrix * normal; vS = clamp((position.z - uX0) / uLen, 0.0, 1.0); vA = atan(position.x, position.y);
#ifdef JETP
  gl_Position = uJetP * eye;
#else
  gl_Position = projectionMatrix * eye;
#endif
}`;
const PLUME_F = /* glsl */`
uniform float uT, uI, uCore;
varying vec3 vR, vN; varying float vS, vA;
${NOISE}
void main() {
  vec3 V = -normalize(vR), n = normalize(vN);
  float face = pow(abs(dot(n, V)), 1.2);                       // thick through the middle, thin at the rim
  float fl = 0.7 + 0.6 * fbm(vec2(vS * 9.0 - uT * 76.0, vA * 2.0 + uT * 10.0));
  vec3 col; float a;
  if (uCore > 0.5) {
    // core: yellow-orange from the lip, shock diamonds (bright yellow bands, pale at the centre) fading down the jet
    float dia = 0.0;
    for (int k = 0; k < 5; k++) { float c = 0.1 + float(k) * 0.17; dia += exp(-pow((vS - c) / (0.03 + 0.008 * float(k)), 2.0)) * (1.0 - float(k) * 0.18); }
    col = mix(vec3(1.0, 0.62, 0.26), vec3(1.0, 0.4, 0.1), smoothstep(0.0, 0.6, vS)) + vec3(0.35, 0.3, 0.14) * dia;
    a = face * (0.42 + 1.15 * dia) * (1.0 - smoothstep(0.45, 1.0, vS)) * fl;
  } else {
    // outer flame: orange to deep red down the jet, ragged and eroding into turbulence toward the tail
    float er = fbm(vec2(vS * 6.0 - uT * 52.0, vA * 2.5 - uT * 6.0));
    col = mix(vec3(1.0, 0.42, 0.12), vec3(0.75, 0.12, 0.03), smoothstep(0.05, 0.75, vS));
    a = face * 0.55 * (1.0 - smoothstep(0.15, 1.0, vS)) * fl * smoothstep(vS * 0.75 - 0.05, vS * 0.75 + 0.3, er + 0.25);
  }
  gl_FragColor = vec4(col * 1.35, clamp(a * uI, 0.0, 1.0));
}`;
/** moving map, engine page and warnings: four unused cells of the instrument atlas are drawn anew */
function screens() {
  const t = dials(), c = t.image, g = c.getContext('2d'), C = c.width / 4, cell = (i, f) => { g.save(); g.beginPath(); g.rect((i % 4) * C, (i >> 2) * C, C, C); g.clip(); g.translate((i % 4) * C, (i >> 2) * C); g.scale(C / 256, C / 256); f(); g.restore(); };
  cell(6, () => {
    g.fillStyle = '#071512'; g.fillRect(0, 0, 256, 256); const P = (col, w, q) => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
    g.fillStyle = '#123b31'; for (const [x, y, a, b, r] of [[60, 70, 50, 22, .4], [190, 60, 44, 30, -.3], [200, 170, 40, 60, .2], [70, 190, 55, 28, -.5]]) { g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill(); }
    g.fillStyle = '#1d5f86'; g.beginPath(); g.ellipse(120, 108, 46, 9, -.55, 0, 7); g.fill(); g.beginPath(); g.ellipse(168, 128, 22, 7, .5, 0, 7); g.fill(); P('#1d5f86', 3, [[0, 150], [40, 140], [84, 128], [120, 108], [168, 128], [210, 110], [256, 118]]);
    P('#b99a4a', 2, [[128, 206], [128, 150], [96, 96], [150, 40], [214, 34]]); g.fillStyle = '#e8d27a'; for (const [x, y] of [[96, 96], [150, 40], [214, 34]]) { g.beginPath(); g.moveTo(x, y - 7); g.lineTo(x + 6, y + 5); g.lineTo(x - 6, y + 5); g.fill(); }
    g.strokeStyle = '#5fe08a'; g.lineWidth = 1.5; for (const r of [60, 120]) { g.beginPath(); g.arc(128, 206, r, Math.PI * 1.12, Math.PI * 1.88); g.stroke(); } P('#e8f4ea', 3, [[128, 192], [128, 218]]); P('#e8f4ea', 3, [[114, 204], [142, 204]]); P('#e8f4ea', 3, [[121, 216], [135, 216]]);
    g.fillStyle = '#5fe08a'; g.font = '600 15px Arial'; g.textAlign = 'center'; g.fillText('MAP', 28, 22); g.fillText('10 KM', 226, 246); g.fillText('014', 128, 20); g.fillText('FUEL 1610', 48, 246); P('#5fe08a', 1.5, [[108, 28], [148, 28]]);
  });
  t.needsUpdate = true; return t;
}

export async function load({ renderer, uniforms, variant = VARIANTS[0] }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('piranha.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const F = PIRANHA_FLIGHT, M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}, dt_ = screens(), coat = { value: .3 }; group.name = 'piranha'; group.add(root); const extras = root.userData;
  // satin paint: only a weak clear coat
  const paint = swap(M.paint(col, det), ['Fc = 0.05 + 0.70 * pow(1.0 - nv, 5.0);', 'cw = uCoat, Fc = cw * (0.05 + 0.70 * pow(1.0 - nv, 5.0));'], ['col += sun * nl * sh * (0.045', 'col += cw * sun * nl * sh * (0.045'], ['uniform vec3 uCamPos', 'uniform float uCoat; uniform vec3 uCamPos']); paint.uniforms.uCoat = coat;
  const face = swap(M.screen(dt_), ['lit(n, V, vec3(0.012), 0.12, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vec2(vUv.x, vUv.y)).rgb * 0.55 * uOn', 'lit(n, V, texture2D(uScr, vUv).rgb * 0.95 + 0.004, 0.10, 0.0, vC.a, uJetSh * selfSh(n)) + texture2D(uScr, vUv).rgb * 0.16 * uOn']);
  const mats = { paint, parts: M.parts(), inner: M.parts(2.2), ...M.crew(1.4), glass: M.glass([.78, .80, .80, .035]), screen: face }, tint = mats.glass.uniforms.uTint.value, glow = {}; root.traverse((o) => { if (o.name) N[o.name] = o; });
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name, k = o.parent.name;
    if (m === 'glow') { glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : k === 'beacon' ? 0xff3018 : 0xfff2dd, k.startsWith('nav') ? 5 : k === 'beacon' ? 22 : 11); o.material = glow[k]; } else o.material = mats[m === 'parts' && /^(cabin|seat|stick|throttle|frame)/.test(k) ? 'inner' : m];
    if (m === 'glass') o.renderOrder = 4;
  });
  // reheat: an outer flame and a core with shock diamonds, from the lip of the nozzle
  const fire = new THREE.Group(), uT = { value: 0 }, plU = [0, 1].map(() => ({ uT, uI: { value: 0 } })); fire.position.fromArray(extras.nozzle); fire.name = 'flame'; group.add(fire);
  const plume = [[[[.330, 0], [.395, .1], [.385, .3], [.31, .55], [.18, .8], [.04, 1]], 6.2], [[[.245, 0], [.25, .12], [.215, .4], [.135, .72], [.024, 1]], 3.6]].map(([q, L], i) => {
    const p = new THREE.SplineCurve(q.map(([r, z]) => new THREE.Vector2(r, z * L))).getPoints(40).map((v) => new THREE.Vector2(Math.max(v.x, .002), v.y)), geo = new THREE.LatheGeometry(p, 40); geo.rotateX(Math.PI / 2); geo.translate(0, 0, -.25);
    const m = new THREE.Mesh(geo, M.make(PLUME_F, { ...plU[i], uCore: { value: i }, uX0: { value: -.25 }, uLen: { value: L } }, { vertexShader: FLAME_V, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); m.frustumCulled = false; m.renderOrder = 5; m.visible = false; fire.add(m); return m;
  });
  const sph = new THREE.Vector3(0, .5, -.3), lod = new Lod(root), self = new SelfShadow(S, 7.4), rest = {}; for (const k in N) if (/^(noseStrut|noseGear|strut|brace|brake|gear|airbrake)/.test(k)) rest[k] = N[k].position.clone();
  async function setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; const t = await skin(name); api.variant = name; mats.paint.uniforms.uMap.value = t; }
  const st = { p: 0, r: 0, y: 0, f: 0, br: 0, ab: 0, n1: null, gear: -1, wheel: 0, t: 0, hy: 0, w: 0 }, look = { a: 0, to: 0, t: 1 };
  /** two halves of a telescopic strut: a sits on the body, b on a part that turns about its own pivot; both point at each other */
  function ram(a, b, arm) {
    const A = N[a], B = N[b], p = _v.copy(rest[b]).sub(rest[arm]).applyQuaternion(N[arm].quaternion).add(rest[arm]); B.position.copy(p); _a.copy(rest[b]).sub(rest[a]).normalize(); A.quaternion.setFromUnitVectors(_a, p.sub(rest[a]).normalize()); B.quaternion.copy(A.quaternion);
  }
  /** doors, then the legs; the front doors of the main wells close again behind the wheels */
  function gearPose(t) {
    const d = sstep(0, .20, t), out = t > .001; hinge(N.noseDoor, N.noseDoor.userData.open * d); hinge(N.noseGear, N.noseGear.userData.up * (1 - sstep(.18, .84, t))); N.noseGear.visible = N.braceAN.visible = N.braceBN.visible = out; ram('braceAN', 'braceBN', 'noseGear');
    LR.forEach((s, i) => { const g = N['gear' + s]; hinge(N['legDoor' + s], N['legDoor' + s].userData.open * d); hinge(N['wheelDoor' + s], N['wheelDoor' + s].userData.open * d * (1 - sstep(.86, 1, t))); hinge(g, g.userData.up * (1 - (i ? sstep(.24, .86, t) : sstep(.18, .80, t)))); g.visible = out; ram('braceA' + s, 'braceB' + s, 'gear' + s); N['braceA' + s].visible = N['braceB' + s].visible = out; }); st.gear = t;
  }
  function brakes(b) { for (const s of LR) { hinge(N['airbrake' + s], N['airbrake' + s].userData.max * b); ram('brakeA' + s, 'brakeB' + s, 'airbrake' + s); N['brakeA' + s].visible = N['brakeB' + s].visible = b > .02; } }
  const slide = (k, d) => N[k].position.copy(rest[k]).addScaledVector(_v.fromArray(N[k].userData.axis), -d);
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod, eye: extras.eye, wheels: 0, parkedPitch: 0,
    /** controls -1..1 (pitch + = pull, roll + = right, yaw + = right); thr 0..1 (reheat above .92, or ab 0..1), gearT (1 = down), flaps, brake 0..1; V m/s; wow = weight on wheels 0..1; look: pilot's head, + = right (radians); inside: seen from the seat */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, ab = null, gearT = 0, flaps = 0, V = 0, camPos = null, brake = 0, wow = 0, n1 = null, rpm = null, lights = true, look: lk = null, inside = false } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v), D = F.deflection; e('p', clamp(pitch, -1, 1), .06); e('r', clamp(roll, -1, 1), .05); e('y', clamp(yaw, -1, 1), .08); e('f', clamp(flaps, 0, 1), .8); e('br', clamp(brake, 0, 1), .25); e('w', clamp(wow, 0, 1), .10); e('ab', rpm === 0 ? 0 : clamp(ab ?? (thr - .92) / .08, 0, 1), .22);
      // canard: nose up = trailing edge down; the flaps of the wing serve both for roll and, drooped, for landing
      const el = st.p * (st.p > 0 ? D.canardDown : D.canardUp) * deg; hinge(N.canardL, el); hinge(N.canardR, el); hinge(N.rudder, st.y * D.rudder * deg); const fl = (v) => clamp(D.flaps[1] * st.f - D.aileron * v - 4 * st.p, -D.aileron - 4, D.flaps[1] + 8) * deg; hinge(N.flapL, fl(-st.r)); hinge(N.flapR, fl(st.r));
      brakes(st.br); hinge(N.stick, st.p * .14); hinge(N.throttle, .24 - .48 * clamp(thr, 0, 1)); look.t -= dt; if (look.t < 0) { look.t = 2 + 4 * Math.random(); look.to = (Math.random() - .5) * .6; } look.a = follow(look.a, look.to, dt, .4); e('hy', lk != null ? clamp(-lk, -.55, .55) : clamp(look.a - st.r * .15, -.5, .5), .16); hinge(N.headF, st.hy);
      if (gearT !== st.gear) gearPose(gearT); slide('noseStrut', .05 * st.w); slide('strutL', N.strutL.userData.slide * st.w); slide('strutR', N.strutR.userData.slide * st.w); if (wow > 0 && gearT > .9) { st.wheel = (st.wheel - V * dt) % 1e4; for (const s of LR) hinge(N['wheel' + s], st.wheel / .315); hinge(N.noseWheel, st.wheel / .195); }
      const I = F.sound.idle, want = n1 ?? (rpm === 0 ? 0 : I + (1 - I) * Math.sqrt(clamp(thr, 0, 1))); st.n1 = st.n1 == null ? want : follow(st.n1, want, dt, want > st.n1 ? 1.4 - .8 * st.n1 : 1.1); api.n1 = st.n1; tint.w = inside ? .015 : .035;
      const flick = .9 + .1 * Math.sin(st.t * 106); uT.value = st.t; plU[0].uI.value = st.ab * flick; plU[1].uI.value = st.ab * flick; plume[0].visible = plume[1].visible = st.ab > .01; fire.scale.z = .55 + .45 * st.ab;
      if (camPos) lod.update(camPos.distanceTo(_v.setFromMatrixPosition(group.matrixWorld)));
      const L = lights ? 1 : 0, on = { navL: L, navR: L, navT: L, beacon: L * (st.t % 1.2 < .12 ? 1 : 0), taxiLight: gearT > .98 ? L : 0 }; for (const k in glow) glow[k].uniforms.uOn.value = on[k] ?? 0;
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); }, setVariant, sound: null,
    dispose() { M.dispose(); self.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); dt_.dispose(); group.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  { const G = extras.ground, a = G.nose, b = G.main, cg = extras.cg, p = Math.atan2(b[0] - a[0], b[1] - a[1]); api.parkedPitch = api.groundPitch = p; api.wheels = -((b[0] - cg[1]) * Math.cos(p) - (b[1] - cg[2]) * Math.sin(p)); }
  const js = new JetSound(F.sound), up = js.update.bind(js); js.update = (o = {}) => up({ n1: st.n1, ...o }); api.sound = js;
  gearPose(0); brakes(0); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
