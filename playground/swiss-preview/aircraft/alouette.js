// Sud Aviation SA 316 Alouette III of the Swiss Air Force. Geometry: tools/aircraft/alouette.py. Runtime after sh09.js: three blades that turn clockwise seen from above, open tail rotor with three blades, wheels on struts.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow, COMMON } from './acmat.js?v=c1227i';
import { HelicopterSound } from './rega_sound.js?v=c1227i';
import { ALOUETTE_FLIGHT as F } from './alouette_flight.js?v=c1227i';
const V_ = 1, deg = Math.PI / 180, TAU = 2 * Math.PI, _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), Xa = new THREE.Vector3(1, 0, 0), Ya = new THREE.Vector3(0, 1, 0), Za = new THREE.Vector3(0, 0, 1), LR = ['L', 'R'];
const pitchOf = ({ ground: { nose: a, main: b } }) => Math.atan2(b[0] - a[0], b[1] - a[1]), parked = (e) => { const p = pitchOf(e), b = e.ground.main; return -((b[0] - e.cg[1]) * Math.cos(p) - (b[1] - e.cg[2]) * Math.sin(p)); };
// The blades smeared over the exposure of one frame. With little sweep this is the outline of the blade itself, so the solid blades can be exchanged for it without a jump.
const BLUR = /* glsl */`
uniform float uPhase, uSweep, uN, uR, uR0, uChord, uBlur, uSide; uniform vec3 uCol[4]; uniform float uEdge[6];
${COMMON}
void main() {
  vec2 p = vUv; float r = length(p); if (r > uR || r < uR0) discard;
  float tip = smoothstep(uR, uR * 0.965, r), root = mix(0.42, 1.0, smoothstep(uR0, uR0 + 0.04 * uR, r)), w = uChord * root * mix(0.5, 1.0, tip) * 0.97 / r, st = 6.2831853 / uN, sw = max(uSweep, 1e-3);
  float d = mod(atan(p.y, p.x) - uPhase + 0.5 * st, st) - 0.5 * st, c = 0.0;
  for (int i = -1; i <= 1; i++) { float e = d + float(i) * st; c += max(min(e + 0.5 * w, 0.5 * sw) - max(e - 0.5 * w, -0.5 * sw), 0.0) / sw; }
  // swept far the edges fade out like a real exposure, and a faint disc joins the blades
  float a_ = min(abs(d) / (0.5 * (sw + w)), 1.0), far = smoothstep(0.10, 0.40, uSweep); c = mix(c, c * 1.5 * (1.0 - a_ * a_) + 0.5 * w / st, far);
  float fw = fwidth(r) + 0.01 * uR; vec3 white = uCol[0], red = uCol[1], alb = uCol[3];
  alb = mix(alb, white, smoothstep(-fw, fw, r - uEdge[0])); alb = mix(alb, red, smoothstep(-fw, fw, r - uEdge[1])); alb = mix(alb, white, smoothstep(-fw, fw, r - uEdge[2])); alb = mix(alb, red, smoothstep(-fw, fw, r - uEdge[3])); alb = mix(alb, white, smoothstep(-fw, fw, r - uEdge[4])); alb = mix(alb, uCol[2], smoothstep(-fw, fw, r - uEdge[5]));
  vec3 n = normalize(vN), V = -normalize(vR); float see = dot(n, V); if (see < 0.0) { n = -n; if (uSide > 0.5) alb *= 0.72; }
  // seen at a low angle the blades keep their thickness, the line of sight crosses more of them
  float al = clamp(c, 0.0, 1.0); al = 1.0 - pow(1.0 - min(al, 0.999), mix(1.7, 1.0, smoothstep(0.02, 0.30, abs(see)))); al *= tip * smoothstep(uR0, uR0 * mix(1.02, 1.12, smoothstep(0.10, 0.40, uSweep)), r);
  float nl = max(dot(n, uSunDir), 0.0); vec3 up = mix(uHorizon, uZenith, clamp(n.y * 0.5 + 0.5, 0.0, 1.0)) * 0.2 + uAmbient * LSKY * (0.62 + 0.38 * n.y);
  vec3 col = alb * (uSunCol * LSUN * nl * uJetSh + up + uGround * uSunCol * 0.5 * (0.5 - 0.5 * n.y)); vec3 h = normalize(uSunDir + V); col += uSunCol * uJetSh * 0.05 * pow(max(dot(n, h), 0.0), 40.0);
  gl_FragColor = vec4(aerial(col, vW, uCamPos), al * uBlur);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const TAILC = ['#e9e7e0', '#c22a1c', '#e9e7e0', '#9b9d9a'];
const lin = (h) => { const c = new THREE.Color(h); return new THREE.Vector3(c.r, c.g, c.b); };
function blurDisc(M, { R, r0, n, chord, edges, black, tint }) {
  const g = new THREE.BufferGeometry(), a = 96, k = 14, P = [], U = [], I = [], C = []; for (let i = 0; i <= k; i++) for (let j = 0; j <= a; j++) { const r = (r0 + (R * 1.004 - r0) * i / k) / Math.cos(Math.PI / a) ** (i === k ? 1 : 0), t = TAU * j / a; P.push(r * Math.cos(t), 0, -r * Math.sin(t)); U.push(r * Math.cos(t), r * Math.sin(t)); C.push(1, 1, 1, 1); if (i < k && j < a) { const q = i * (a + 1) + j; I.push(q, q + a + 1, q + 1, q + 1, q + a + 1, q + a + 2); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 4)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(I);
  const m = M.make(BLUR, { uPhase: { value: 0 }, uSweep: { value: 1 }, uN: { value: n }, uR: { value: R }, uR0: { value: r0 }, uChord: { value: chord }, uBlur: { value: 0 }, uSide: { value: black ? 1 : 0 }, uCol: { value: tint.map(lin) }, uEdge: { value: edges }, uCone: { value: 0 } }, { transparent: true, depthWrite: false, side: THREE.DoubleSide });
  m.vertexShader = m.vertexShader.replace('attribute vec4 color;', 'attribute vec4 color; uniform float uCone;').replace('void main() {', 'void main() { vec3 pos = position; { float r = length(position.xz); pos.y += uCone * max(r - 0.27, 0.0); }').replace('vec4(position, 1.0)', 'vec4(pos, 1.0)'); const o = new THREE.Mesh(g, m); o.renderOrder = 6; o.frustumCulled = false; o.visible = false; return o;
}
export async function load({ uniforms }) {
  const url = (f) => new URL(`./alouette/${f}?v=${V_}`, import.meta.url).href, [gltf, col, det] = await Promise.all([loadGLBZ(url('alouette.glbz')), loadTexture(url('livery_alouette.webp')), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), group = new THREE.Group(), root = gltf.scene, N = {}, extras = root.userData; group.name = 'alouette'; group.add(root); root.traverse((o) => { if (o.name && !o.isMesh) N[o.name] = o; });
  // blades: solid while they stand or turn slowly (they bend under their weight), dissolved into the blur when they are fast
  const tune = (m) => { m.fragmentShader = m.fragmentShader.replace('min(ggx(nh, a), 900.0) * 0.25', 'min(ggx(nh, a), 900.0) * mix(0.06, 0.25, metal)'); return m; }, solid = (m, from) => { Object.assign(m.uniforms, { uBend: { value: 0 }, uGone: { value: 0 } }); m.vertexShader = m.vertexShader.replace('attribute vec4 color;', 'attribute vec4 color; uniform float uBend; varying float vX;').replace('void main() {', 'void main() { vX = length(position.xz) * float(' + (from > .3 ? 1 : 0) + ') + length(position.yz) * float(' + (from > .3 ? 0 : 1) + '); vec3 pos = position; pos.y += uBend * pow(max(position.x, 0.0) / 5.21, 2.0);').replace('vec4(position, 1.0)', 'vec4(pos, 1.0)'); m.fragmentShader = m.fragmentShader.replace('void main() {', `uniform float uGone; varying float vX; void main() { if (vX > ${from.toFixed(2)} && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < uGone) discard;`); return m; };
  const plain = (m) => { m.fragmentShader = m.fragmentShader.replace('(g1 * g2 - 0.25) * 0.22', '(g1 * g2 - 0.25) * 0.03').replace('(g2 - 0.5) * 0.12', '(g2 - 0.5) * 0.02'); return m; };      // even trim, no clouds
  const mats = { paint: tune(M.paint(col, det)), parts: M.parts(), ...M.crew(), glass: M.glass() }, inside = plain(M.parts(2.5)), bladeM = solid(plain(M.parts()), .74), tailM = solid(plain(M.parts()), .20), glow = {}, solidMeshes = [];
  root.traverse((o) => {
    if (!o.isMesh) return; const m = o.material.name, k = o.parent.name; o.userData.kind = m;
    if (m === 'glow') { glow[k] ??= M.glow(k === 'navL' ? 0xff2a12 : k === 'navR' ? 0x18ff50 : /^beacon|strobeT/.test(k) ? 0xff3018 : 0xfff2dd, k.startsWith('nav') ? 5 : /^(beacon|strobe)/.test(k) ? 30 : 12); o.material = glow[k]; } else o.material = k === 'blade' ? bladeM : k === 'tail' ? tailM : m === 'parts' && o.parent.userData.inside ? inside : mats[m];
    if (m === 'glass') o.renderOrder = 4; if (k === 'blade') { o.frustumCulled = false; }
  });
  // the file stores positions as whole numbers with a scale on the mesh; the bending blades need metres
  for (const n of [N.blade, N.tail]) for (const o of n.children) if (o.isMesh) { const g = o.geometry, p = g.attributes.position, q = new Float32Array(p.count * 3); o.updateMatrix(); for (let i = 0; i < p.count; i++) { _v.fromBufferAttribute(p, i).applyMatrix4(o.matrix); q[3 * i] = _v.x; q[3 * i + 1] = _v.y; q[3 * i + 2] = _v.z; } g.setAttribute('position', new THREE.BufferAttribute(q, 3)); g.computeBoundingSphere(); o.position.set(0, 0, 0); o.quaternion.identity(); o.scale.set(1, 1, 1); }
  const arms = [N.arm], blades = [N.blade], links = [N.link]; for (let k = 1; k < 3; k++) { const a = N.arm.clone(true); a.quaternion.setFromAxisAngle(Ya, k * TAU / 3); N.rotor.add(a); arms.push(a); a.traverse((o) => { if (o.name === 'blade') blades.push(o); if (o.name === 'link') links.push(o); }); }
  for (const b of [...blades, N.tail]) b.traverse((o) => { if (o.isMesh) solidMeshes.push(o); });
  const hub = N.rotor.position, disc = blurDisc(M, { R: 5.51, r0: .86, n: 3, chord: .35, edges: [99, 99, 99, 99, 99, 5.28], black: true, tint: ['#4a4c48', '#4a4c48', '#c2281a', '#4a4c48'] }), discT = new THREE.Group(); discT.position.copy(hub); discT.add(disc); root.add(discT);
  const tdisc = blurDisc(M, { R: .955, r0: .17, n: 3, chord: .185, edges: [.56, .68, .80, .92, 99, 99], black: false, tint: TAILC }), tail0 = new THREE.Group(); tail0.position.copy(N.tail.position); tail0.quaternion.setFromAxisAngle(Za, -Math.PI / 2); tail0.add(tdisc); root.add(tail0);
  const lod = new Lod(root, { mid: 45, far: 300, inside: 26 }), self = new SelfShadow(M.shared, 7.4), centre = new THREE.Vector3(0, .35, 1.2), st = { p: 0, r: 0, y: 0, c: 0, wow: 0, gear: -1, wheel: 0, t: 0, phi: .62, tail: .5, rotor: 1 };
  // the drooping blades throw the shadow of their bent shape (with the straight one they would lie half in their own shade)
  const bentMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }); bentMat.onBeforeCompile = (q) => { q.uniforms.uBend = bladeM.uniforms.uBend; q.vertexShader = 'uniform float uBend;\n' + q.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += uBend * pow(max(position.x, 0.0) / 5.21, 2.0);'); };
  for (const b of blades) for (const o of b.children) if (o.isMesh) { let m = o.material; Object.defineProperty(o, 'material', { configurable: true, enumerable: true, get: () => m, set: (v) => { m = v === self.mat ? bentMat : v; } }); }
  const linkY = links.map((l) => l.position.y), swash0 = N.swash.position.clone();
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant: 'Swiss Air Force V-269', lod, helicopter: true, eye: extras.eyeR, wheels: parked(extras), parkedPitch: pitchOf(extras),
    /** main rotor speed, turns per minute */
    get propRpm() { return st.rotor * F.rotor.rpm; }, get rotorTilt() { return [st.p, st.r]; },
    /** cyclic: pitch (+ = pull), roll (+ = right) -1..1; yaw = pedals (+ = nose right); coll 0..1 (default thr); rotor = speed of the main rotor 0..1.05 (0 = standing, blades droop); gearT is ignored: fixed wheels; wow = weight on wheels 0..1; inside = seen from the cockpit; search is ignored */
    update({ dt = 1 / 60, pitch = 0, roll = 0, yaw = 0, thr = 0, coll = null, rotor = null, rpm = null, gearT = 0, V = 0, wow = 0, inside: ins = false, camPos = null, lights = true, search = false } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v); e('p', clamp(pitch, -1, 1), .10); e('r', clamp(roll, -1, 1), .10); e('y', clamp(yaw, -1, 1), .12); e('c', clamp(coll ?? thr, 0, 1), .12); e('wow', clamp(wow, 0, 1), .18);
      const W = st.rotor = clamp(rotor ?? (rpm === 0 ? 0 : 1), 0, 1.1), om = W * F.rotor.rpm / 60 * TAU, ot = W * F.rotor.tailRpm / 60 * TAU, lift = Math.min(W * W, 1); st.phi = (st.phi + om * Math.min(dt, .1)) % TAU; st.tail = (st.tail + ot * Math.min(dt, .1)) % TAU;
      const cone = lift * (.8 + 3.2 * st.c) * deg, tilt = F.attitude.discTilt * deg * lift, sag = -(1 - lift) * 1.2 * deg; hinge(N.rotor, -st.phi);
      for (let k = 0; k < 3; k++) { const a = k * TAU / 3 - st.phi, fl = cone + sag + tilt * (st.p * Math.sin(a) - st.r * Math.cos(a)), fe = (st.c * 11 - 2) * deg + 5 * deg * (st.p * Math.cos(a) + st.r * Math.sin(a)); blades[k].quaternion.setFromAxisAngle(Za, fl).multiply(_q.setFromAxisAngle(Xa, -fe * lift)); links[k].position.y = linkY[k] + .10 * Math.sin(fe * lift); }      // leading edge towards +z
      bladeM.uniforms.uBend.value = -.50 * (1 - lift) + .10 * lift * st.c; N.swash.position.y = swash0.y + .02 * Math.sin((st.c * 11 - 2) * deg * lift);
      const sw = om / 80, k = sstep(.10, .34, sw), ts = ot / 110, tk = sstep(.10, .34, ts), u = disc.material.uniforms, q = tdisc.material.uniforms; bladeM.uniforms.uGone.value = k > .995 ? 1.1 : k; disc.visible = k > .005; u.uBlur.value = k; u.uSweep.value = Math.min(sw, TAU / 3 * .92); u.uPhase.value = -st.phi + sw * .5 * k; u.uCone.value = Math.tan(cone) + .013 * st.c; discT.quaternion.setFromAxisAngle(Xa, st.p * tilt).multiply(_q.setFromAxisAngle(Za, -st.r * tilt));
      hinge(N.tail, st.tail); tailM.uniforms.uGone.value = tk > .995 ? 1.1 : tk; tdisc.visible = tk > .005; q.uBlur.value = tk; q.uSweep.value = Math.min(ts, TAU / 3 * .8); q.uPhase.value = st.tail - ts * .5 * tk; const fast = k > .5; if (fast !== st.fast) { st.fast = fast; for (const o of solidMeshes) fast ? self.skip.add(o) : self.skip.delete(o); }
      for (const n of LR) { N['cyclic' + n].quaternion.setFromAxisAngle(Xa, st.p * .16).multiply(_q.setFromAxisAngle(Za, -st.r * .16)); hinge(N['coll' + n], (st.c - .35) * .30); for (const s of LR) { const o = N['pedal' + n + s]; o._z ??= o.position.z; o.position.z = o._z - (s === 'R' ? 1 : -1) * st.y * .045; } }
      for (const h of ['headL', 'headR']) if (N[h]) { hinge(N[h], -st.r * .18 + .10 * Math.sin(st.t * (h === 'headL' ? .43 : .31) + (h === 'headL' ? 2 : 0))); } if (N.headR) N.headR.visible = !ins;
      if (camPos) lod.update(camPos.distanceTo(group.getWorldPosition(_w))); mats.glass.uniforms.uTint.value.set(...(ins ? [.80, .85, .85, .035] : [.22, .25, .26, .085]));
      const L = lights ? 1 : 0, fl = (o, T = 1.1) => { const x = (st.t + o) % T; return x < .06 || (x > .14 && x < .19) ? 1 : 0; }, dn = L; for (const n in glow) glow[n].uniforms.uOn.value = n.startsWith('nav') ? L : n.startsWith('strobe') ? L * fl(n === 'strobeB' ? 0 : .55) : n.startsWith('beacon') ? L * fl(.3) : dn;
    },
    selfShadow(r, camera) { self.render(r, camera, group, centre); }, sound: null, async setVariant() {},
    dispose() { M.dispose(); self.dispose(); bentMat.dispose(); col.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  const snd = new HelicopterSound(F.sound), up = snd.update.bind(snd); snd.update = (o = {}) => up({ rotor: st.rotor, coll: st.c, ...o }); api.sound = snd;
  api.update({ dt: 0 }); root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); return api;
}
