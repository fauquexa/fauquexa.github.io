// Zisch 74: Felix Wankel's boat on planing foils, built by the Pilatus works in 1974. Geometry + paint: tools/aircraft/zisch74.py, zisch74_livery.py.
// Interface: see index.js; a boat, so update() also takes waterY (height of the lake in the world) and draws spray and wake.
import * as THREE from 'three';
import { AcMaterials, SelfShadow, Lod, loadGLBZ, loadTexture, hinge, clamp, sstep, follow } from './zisch74/acmat.js?v=c1226y';
import { boardCrew } from './crew.js?v=c1226y';
import { BoatFx, lakeMaterial } from './boatfx.js?v=c1226y';
import { RotarySound } from './rotarysound.js?v=c1226y';
import { ZISCH74_FLIGHT as F } from './zisch74_flight.js?v=c1226y';

const V_ = '2', url = (f) => new URL('./zisch74/' + f + '?v=' + V_, import.meta.url).href, deg = Math.PI / 180, _v = new THREE.Vector3(), _q = new THREE.Quaternion();
export const LIVERIES = { 'Lindau LI-111': 'lindau' };
// stand-ins for the mirror image in the water: centre, half axes, colour, softness
const _s = [.34, .33, .31], _b = [.05, .085, .09], MIRROR = [[[0, .02, 0], [.47, .39, 3.42], _s], [[0, .36, -.55], [.36, .47, 1.55], _b], [[0, .55, 2.95], [.07, .42, .22], _s], ...[-1.96, 3.03].flatMap((z) => [-1, 1].flatMap((s) => [[[s * .47, -.25, z], [.25, .20, .14], _s, 1], [[s * .885, -.55, z], [.25, .19, .13], _s, 1]]))];
export const VARIANTS = Object.keys(LIVERIES);

/** seven round instruments, 4 x 2 on the canvas (invented; period style) */
function dials() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'); g.fillStyle = '#050607'; g.fillRect(0, 0, 1024, 512); g.textAlign = 'center';
  [['km/h', 0, 120, 20, 0], ['U/min x100', 0, 80, 10, 8], ['Kurs', 0, 360, 30, 214], ['Öl bar', 0, 10, 2, 0], ['Wasser °C', 40, 120, 20, 78], ['Kraftstoff', 0, 4, 1, 2.7], ['Amp', -40, 40, 20, 6]].forEach(([t, a, b, s, v], i) => {
    g.save(); g.translate((i % 4 + .5) * 256, (Math.floor(i / 4) + .5) * 256); g.fillStyle = '#0b0c0d'; g.beginPath(); g.arc(0, 0, 118, 0, 7); g.fill(); const an = (x) => (-225 + 270 * (x - a) / (b - a)) * deg; g.strokeStyle = '#8f938e'; g.fillStyle = '#9da19c';
    for (let k = 0, n = Math.round((b - a) / s) * 5; k <= n; k++) { const w = an(a + k * s / 5), r = k % 5 ? 100 : 92; g.lineWidth = k % 5 ? 2 : 4; g.beginPath(); g.moveTo(110 * Math.cos(w), 110 * Math.sin(w)); g.lineTo(r * Math.cos(w), r * Math.sin(w)); g.stroke(); if (!(k % 5)) { g.font = '600 19px sans-serif'; g.fillText(String(a + k / 5 * s), 74 * Math.cos(w), 74 * Math.sin(w) + 7); } }
    g.font = '15px sans-serif'; g.fillText(t, 0, 52); const w = an(v); g.strokeStyle = '#c8542a'; g.lineWidth = 5; g.beginPath(); g.moveTo(-18 * Math.cos(w), -18 * Math.sin(w)); g.lineTo(88 * Math.cos(w), 88 * Math.sin(w)); g.stroke(); g.fillStyle = '#17181a'; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill(); g.restore();
  });
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export async function load({ renderer, uniforms, variant = VARIANTS[0], seed }) {
  if (!LIVERIES[variant]) variant = VARIANTS[0]; const tex = {}, skin = async (v) => (tex[v] ??= await loadTexture(url(`livery_${LIVERIES[v]}.webp`)));
  const [gltf, col, det] = await Promise.all([loadGLBZ(url('zisch74.glbz')), skin(variant), loadTexture(url('detail.webp'), { srgb: false, rg: true })]);
  const M = new AcMaterials(uniforms), S = M.shared, group = new THREE.Group(), root = gltf.scene, N = {}; group.name = 'zisch74'; group.add(root); root.traverse((o) => { if (o.name) N[o.name] = o; });
  const scr = dials(), mats = { paint: M.paint(col, det), parts: M.parts(), ...M.crew(), glass: M.glass([.045, .125, .135, .34]), screen: M.screen(scr) }, glow = {}; mats.screen.uniforms.uOn.value = .45;
  mats.paint.fragmentShader = mats.paint.fragmentShader.replace('+ 0.0125 * far', '+ 0.024 * far');                     // hand-laid plastic hull: more uneven than sheet metal
  mats.glass.side = THREE.FrontSide; mats.glass.fragmentShader = mats.glass.fragmentShader.replace('envRefl(reflect(-V, n), 0.02)', 'envRefl(reflect(-V, n), mix(0.42, 0.02, smoothstep(0.22, 0.65, nv)))');      // strongly curved shell: blur the mirror image towards the edge, where it shrinks below a pixel
  root.traverse((o) => { if (!o.isMesh) return; const m = o.material.name; if (m === 'glow') { const k = o.parent.name; o.material = glow[k] = M.glow(0xfff2dd, 5); } else o.material = mats[m]; if (m === 'glass') o.renderOrder = 4; });
  const extras = root.userData, lod = new Lod(root), sph = new THREE.Vector3(0, .1, .1), self = new SelfShadow(S, 4.1), fx = new BoatFx(M, { ...extras, mirror: MIRROR, hole: { y: .465, z: [-1.89, 1.50], half: [.02, .19, .28, .335, .368, .389, .397, .398, .396, .387, .369, .34, .302, .249, .175, .01].map((h) => h - .004 > 0 ? h - .004 : 0) } }, group); group.add(fx.root);
  const st = { st: 0, thr: 0, sh: 0, rpm: 900, ang: 0, t: 0 }, look = ['F', 'R'].map(() => ({ a: 0, to: 0, t: 1 }));
  const api = {
    group, flight: F, materials: M, nodes: N, extras, variant, lod, fx, ride: F.boat.ride(0), eye: extras.eye, wheels: -F.boat.waterRest,
    /** yaw (or roll) -1..1 = helm, + = to starboard; thr 0..1; V m/s over the water; waterY = height of the lake in the world; null = no water under the boat (apron, crane, air): then no mirror image, spray or wake; wave 0..1 = green water coming over, shuts the air intake */
    update({ dt = 1 / 60, yaw = 0, roll = 0, thr = 0, V = 0, camPos = null, waterY = null, wave = 0, rpm = null, lights = true, look: lk = 0 } = {}) {
      st.t += dt; const e = (k, v, tau) => (st[k] = dt > 0 ? follow(st[k], v, dt, tau) : v), ride = api.ride = F.boat.ride(V); e('st', clamp(yaw || roll, -1, 1), .15); e('thr', clamp(thr, 0, 1), .12); e('sh', clamp(wave, 0, 1), .07);
      hinge(N.drive, -st.st * F.deflection.steer * (1 - .55 * sstep(8, 25, V)) * deg); hinge(N.wheel, -st.st * 2.2); hinge(N.lever, .30 - .75 * st.thr); for (let i = 0; i < 3; i++) hinge(N['shutter' + i], N['shutter' + i].userData.shut * st.sh);
      // the engine follows the lever and the load; reduced and turned by the Z-drive
      const want = rpm ?? F.sound.idle + (F.sound.max - F.sound.idle) * clamp(.75 * Math.sqrt(st.thr) + .25 * V / 28, 0, 1); st.rpm = dt > 0 ? follow(st.rpm, want, dt, .35) : want; api.rpm = st.rpm; st.ang = (st.ang + Math.min(st.rpm / 60 * .6 * 2 * Math.PI * dt, 2.3)) % (2 * Math.PI); if (V > .2 || thr > 0) hinge(N.prop, st.ang);
      ['F', 'R'].forEach((s, i) => { const h = look[i]; h.t -= dt; if (h.t < 0) { h.t = 1.5 + 4 * Math.random(); h.to = (Math.random() - .5) * (i ? 1.1 : .5); } h.a = follow(h.a, h.to, dt, .35); hinge(N['head' + s], clamp((i ? .5 : 1) * lk + h.a - st.st * .4, -1, 1)); });
      if (camPos) lod.update(camPos.distanceTo(_v.copy(group.position))); for (const k in glow) glow[k].uniforms.uOn.value = lights ? 1 : 0;
      fx.update(group, dt, { V, thr: st.thr, lift: ride.lift, turn: st.st, wet: waterY != null || !!api.lake, water: waterY == null ? ride.water : waterY - group.position.y });
    },
    selfShadow(r, camera) { self.render(r, camera, group, sph); },
    async setVariant(name) { if (!LIVERIES[name]) name = VARIANTS[0]; api.variant = name; mats.paint.uniforms.uMap.value = await skin(name); },
    /** hangar viewer: a lake instead of the apron, the boat at the attitude that belongs to its speed */
    floor: () => (api.lake = lakeMaterial(M, uniforms.uTime)),
    stage(s, dt, gm) { const r = F.boat.ride(s.speed); group.rotation.set(r.pitch * deg, 0, -(s.yaw || s.roll || 0) * .20 * r.lift); group.position.y = gm.position.y - r.water; gm.renderOrder = 1; if (api.lake) api.lake.uniforms.uOff.value.y = (api.lake.uniforms.uOff.value.y - s.speed * dt) % 1000; },
    sound: new RotarySound(F.sound),
    dispose() { api.crew?.dispose(); M.dispose(); self.dispose(); fx.dispose(); scr.dispose(); for (const t of Object.values(tex)) t.dispose(); det.dispose(); root.traverse((o) => o.geometry?.dispose()); api.sound.stop(); },
  };
  const up = api.sound.update.bind(api.sound); api.sound.update = (o = {}) => up({ ...o, rpm: st.rpm });
  root.traverse((o) => { if (o.isMesh) o.onBeforeRender = self.relative; }); fx.root.children.forEach((o) => { o.onBeforeRender = self.relative; }); 
  const crew = api.crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'crewF', head: 'headF', gear: ['cap', 'sunhat', ''], shades: true }, { body: 'crewR', head: 'headR', gear: ['', 'sunhat', 'cap'], shades: .6 }] });      // other people on every trip
  return api;
}
