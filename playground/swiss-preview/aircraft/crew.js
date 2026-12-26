// People on board: shared heads (crew/heads.glbz, loaded once for all aircraft) put on the posed bodies that tools/aircraft/accrew2.py built into
// each aircraft. Another crew on every flight; the same seed gives the same people.
//   import { boardCrew } from './crew.js?v=c1227d';
//   const crew = await boardCrew({ root, materials: mats, lod, seed, seats: [{ body: 'pilot', head: 'head', gear: 'sunhat', shades: true }] });
//   crew.change(seed)   other people (e.g. at the start of a flight)      crew.people   who sits where
// seats: gear = '', 'headset', 'cap', 'sunhat', 'leather' (or a list to choose from), shades = true | false | chance 0..1, gearColor = '#27364f',
// sex: 'w' | 'm' only to force one. Call it after the materials were given to the aircraft's meshes and after new Lod(root). Hiding the head node and turning
// it with hinge() work as before. Without a seed: Math.random(). Nobody sits there until the promise resolves.
import * as THREE from 'three';
import { loadGLBZ, COMMON } from './acmat.js?v=c1227d';

// materials of the shared heads: face, eyes, hair. They use the uniforms of the aircraft's own skin material (sun, sky, shadow, cockpit projection)
const VERT = /* glsl */`
#ifdef JETP
uniform mat4 uJetP;
#endif
attribute vec4 color; varying vec3 vW, vR, vN, vO; varying vec2 vUv; varying vec4 vC;
void main() {
  vec4 eye = modelViewMatrix * vec4(position, 1.0); vR = eye.xyz * mat3(viewMatrix); eye.xyz -= viewMatrix[1].xyz * dot(vR.xz, vR.xz) * (1.0 / 12742000.0);
  vW = vR + cameraPosition; vN = normalize(mat3(modelMatrix) * normal); vUv = uv; vC = color; vO = position;
#ifdef JETP
  gl_Position = uJetP * eye;
#else
  gl_Position = projectionMatrix * eye;
#endif
}`, HEAD = `${COMMON}
vec3 bump(vec3 n, float h) { vec3 q0 = dFdx(vR), q1 = dFdy(vR), r1 = cross(q1, n), r2 = cross(n, q0); float det = dot(q0, r1); return abs(det) > 1e-13 ? normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2)) : n; }
void main() {
  vec3 n = normalize(vN), V = -normalize(vR); vec3 alb = vC.rgb * vC.rgb; float px = length(fwidth(vR));`, TAIL = /* glsl */`
  gl_FragColor = vec4(aerial(col, vW, uCamPos), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// skin seen from 0.3 m to 5 m: faint wide tone, fine mottling of 2 mm, pores and beard hairs that fade out before they can shimmer
const FACE = HEAD + /* glsl */`
  vec3 p = vO * 1000.0; float k2 = 1.0 - smoothstep(0.0006, 0.0017, px), k1 = 1.0 - smoothstep(0.00018, 0.0006, px);
  float w = nse(p.xy * 0.030 + p.z * 0.021) - 0.5, m = nse(p.xy * 0.42 + p.z * 0.31) * 0.6 + nse(p.zy * 0.71 + p.x * 0.4) * 0.4 - 0.5, po = nse(p.xy * 1.7 + p.z * 1.2);
  alb *= 1.0 + vec3(0.05, -0.05, -0.05) * w; alb *= 1.0 + k2 * m * vec3(0.10, 0.17, 0.17); alb *= 1.0 + k1 * 0.10 * (po - 0.5);
  float st = vUv.x, dots = smoothstep(0.50, 0.78, nse(vec2(p.x + p.z * 0.6, p.y * 0.8) * 1.5)); alb *= 1.0 - st * mix(0.10, 0.40 * dots, k1) * vec3(1.0, 0.97, 0.92);
  vec3 b = bump(n, (po * 0.00006 + nse(p.zy * 0.8 + p.x) * 0.00005) * k1); float g = dot(b, uSunDir), sh = uJetSh * selfSh(n), ao = vC.a;
  // light that enters the skin comes out softer and redder at the edge of the shadow; hollows (nostrils, eye corners, ears) glow a little red, not grey
  vec3 soft = vec3(0.22, 0.16, 0.13), wrap = max((vec3(g) + soft) / (1.0 + soft), 0.0) - max(g, 0.0), aoc = pow(vec3(ao), vec3(0.88, 1.03, 1.08));
  vec3 col = lit(b, V, alb * aoc / max(ao, 0.05), 0.56 + 0.14 * st, 0.0, ao, sh * mix(1.0, ao, 0.45)); col += alb * uSunCol * LSUN * wrap * mix(0.35, 1.0, sh) * uJetSh * aoc;
  float nv = clamp(dot(b, V), 0.0, 1.0); col += alb * vec3(1.0, 0.75, 0.62) * pow(1.0 - nv, 3.0) * uAmbient * 0.25 * ao;` + TAIL;
// eyes: iris fibres, dark rim, thin veins; a wet cornea in front that mirrors sky and ground and always keeps one small bright point
const EYE = HEAD + /* glsl */`
  float th = vUv.x * 1.6, a = vUv.y * 6.2832, ir = 1.0 - smoothstep(0.455, 0.485, th), ao = vC.a, sh = uJetSh * selfSh(n) * smoothstep(0.15, 0.75, ao);
  float k = 1.0 - smoothstep(0.0003, 0.0012, px), fib = nse(vec2(a * 14.0, th * 5.0)) * 0.6 + nse(vec2(a * 31.0, th * 9.0)) * 0.4; alb *= mix(1.0, 0.55 + 0.9 * fib, ir * k);
  float ve = smoothstep(0.80, 0.97, nse(vec2(a * 5.0 + 1.3 * nse(vec2(th * 9.0, a * 3.0)), th * 3.0))) * smoothstep(0.55, 1.0, th); alb *= 1.0 - (1.0 - ir) * ve * vec3(0.05, 0.40, 0.40) * k;
  vec3 col = lit(n, V, alb, 0.9, 0.0, ao, sh), R = reflect(-V, n); float nv = clamp(dot(n, V), 0.0, 1.0), F = 0.03 + 0.97 * pow(1.0 - nv, 5.0), op = smoothstep(0.10, 0.55, ao);
  vec3 h = normalize(uSunDir + V); col += envRefl(R, 0.04) * F * op * 1.3 + uSunCol * LSUN * sh * 0.045 * min(ggx(max(dot(n, h), 0.0), 0.004), 400.0) * 0.25;
  vec3 L = normalize(vec3(V.x * 0.8, 1.15, V.z * 0.8)); col += (uHorizon + uSunCol * 0.4 * uJetSh) * 0.55 * smoothstep(0.965, 0.985, dot(R, L)) * op;` + TAIL;
// hair: uv = (across the strands, along them 0 .. 1). Strands in colour and normal, two highlights along the hair (Kajiya and Kay), ends frayed strand by strand
const HAIR = HEAD + /* glsl */`
  float u = vUv.x, t = vUv.y, du = max(length(vec2(dFdx(u), dFdy(u))), 1e-7), e = (1.0 - t) / 0.15, r0 = nse(vec2(u * 1500.0 + 11.0, t * 2.0));
  float k0 = 1.0 - smoothstep(0.35, 0.9, du * 1500.0); r0 = mix(0.5, r0, k0); float r1 = mix(0.5, nse(vec2(u * 640.0, t * 2.0 + 0.5)), 1.0 - smoothstep(0.35, 0.9, du * 640.0)), r2 = mix(0.5, nse(vec2(u * 230.0 + 7.0, t * 1.5 + 0.5)), 1.0 - smoothstep(0.35, 0.9, du * 230.0)), r3 = nse(vec2(u * 70.0 + 3.0, t * 1.2 + 0.5));
  if (e < 1.0 && e < 0.04 + 0.56 * r0 + 0.26 * r1 + 0.14 * r2) discard;
  float k1 = 1.0 - smoothstep(0.35, 0.9, du * 640.0), k2 = 1.0 - smoothstep(0.35, 0.9, du * 230.0), s = 0.45 * mix(0.5, r1, k1) + 0.33 * mix(0.5, r2, k2) + 0.22 * r3;
  if (dot(n, V) < 0.0) n = -n; vec3 q0 = dFdx(vR), q1 = dFdy(vR), T = q0 * dFdy(u) - q1 * dFdx(u); T = T - n * dot(T, n); T = dot(T, T) > 1e-16 ? normalize(T) : normalize(cross(n, vec3(0.31, 0.2, 0.93)));
  vec3 b = normalize(n + cross(T, n) * (s - 0.5) * 1.5); alb *= 0.42 + 1.16 * s; float ao = vC.a * (0.62 + 0.76 * clamp(s, 0.0, 0.5)), sh = uJetSh * selfSh(n);
  vec3 col = lit(b, V, alb, 1.0, 0.0, ao, sh), h = normalize(uSunDir + V); float d1 = dot(normalize(T + n * (0.10 + 0.35 * (s - 0.5))), h), d2 = dot(normalize(T - n * (0.12 - 0.5 * (s - 0.5))), h), wr = clamp(dot(n, uSunDir) * 0.8 + 0.2, 0.0, 1.0);
  col += uSunCol * LSUN * sh * wr * (0.022 * pow(max(1.0 - d1 * d1, 0.0), 45.0) * (0.4 + 1.2 * s) + alb * 0.42 * pow(max(1.0 - d2 * d2, 0.0), 11.0) * s);
  float ds = dot(T, normalize(V + vec3(0.0, 1.0, 0.0))); col += (alb * 0.5 + 0.008) * mix(uHorizon, uZenith, 0.6) * pow(max(1.0 - ds * ds, 0.0), 8.0) * ao * 0.5 * (0.4 + 1.2 * s);` + TAIL;
function headMaterials(from) { const make = (fragmentShader, side = THREE.FrontSide) => new THREE.ShaderMaterial({ uniforms: from.uniforms, vertexShader: VERT, fragmentShader, defines: { ...from.defines }, side }); return { face: make(FACE), eye: make(EYE), hair: make(HAIR, THREE.DoubleSide) }; }

const HEADS = new URL('./crew/heads.glbz?v=5', import.meta.url).href, NEUTRAL = [0.584, 0.323, 0.202];        // skin of hands and neck in the aircraft files (c99a7c, linear)
export const LOOKS = { w: ['f1', 'f2', 'f3', 'f4'], m: ['m1', 'm2', 'm3', 'm4'] };
let shared = null;
/** all heads and headgear: name -> { x: extras, parts: [{ kind, lod, geo }] }; geometry in metres, head frame */
export const loadHeads = () => shared ??= loadGLBZ(HEADS).then((g) => {
  const H = {}; g.scene.updateMatrixWorld(true);
  g.scene.traverse((o) => {
    if (!o.isMesh) return; const node = o.parent.name, top = o.parent.parent && /^[fm]\d$/.test(o.parent.parent.name) ? o.parent.parent : o.parent, e = H[top.name] ??= { x: top.userData, parts: [] }, src = o.geometry, geo = new THREE.BufferGeometry(), n = src.attributes.position.count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 4), U = new Float32Array(n * 2), v = new THREE.Vector3();
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(o.matrixWorld).toArray(P, i * 3); v.fromBufferAttribute(src.attributes.normal, i).normalize().toArray(N, i * 3); for (let k = 0; k < 4; k++) C[i * 4 + k] = src.attributes.color.getComponent(i, k); U[i * 2] = src.attributes.uv.getX(i); U[i * 2 + 1] = src.attributes.uv.getY(i); }
    geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('color', new THREE.BufferAttribute(C, 4)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2)); geo.setIndex(src.index.clone());
    e.parts.push({ what: node.split('_')[1], kind: o.material.name, lod: o.userData.lod ?? 0, geo });
  });
  return H;
}).catch((e) => { shared = null; throw e; });

/** repeatable random numbers 0..1 (mulberry32) */
export function dice(seed) { let a = (typeof seed === 'string' ? [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) : seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** who sits where: half women, half men (two seats: one of each), nobody twice as long as there are enough heads */
export function pickCrew({ seats, seed }) {
  const d = dice(seed); d(); let w = d() < .5; const left = { w: [...LOOKS.w], m: [...LOOKS.m] };
  return seats.map((s) => { const sex = s.look ? (s.look[0] === 'f' ? 'w' : 'm') : s.sex ?? (w ? 'w' : 'm'); w = !w; if (!left[sex].length) left[sex] = [...LOOKS[sex]]; const j = s.look ? left[sex].indexOf(s.look) : Math.floor(d() * left[sex].length), id = s.look ?? left[sex][j], g = Array.isArray(s.gear) ? s.gear[Math.floor(d() * s.gear.length)] : s.gear || '', r = d(); if (j >= 0) left[sex].splice(j, 1); return { sex, id, gear: g, shades: s.shades === true || r < (+s.shades || 0) }; });
}
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);
/** the neck of a head bent on to this body's collar: same formula as pose_neck in accrew2_heads.py */
function bend(geo, x, crew) {
  const s = x.scale, a0 = x.nk0, a1 = x.nk1, d = sub(a1, a0), L = len(d), d0 = new THREE.Vector3(...d).divideScalar(L), R = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(d0, new THREE.Vector3(...crew.na))), P = geo.attributes.position.array, N = geo.attributes.normal.array, p = new THREE.Vector3(), q = new THREE.Vector3(), ax = new THREE.Vector3(...crew.na), foot = new THREE.Vector3(...crew.nb);
  for (let i = 0; i < P.length; i += 3) {
    p.fromArray(P, i); const h = ((p.x - a0[0]) * d0.x + (p.y - a0[1]) * d0.y + (p.z - a0[2]) * d0.z) / L, w = ss(.12, .85, h - .9 * ss(.015, .075, -p.z / s) * (p.y / s > -.125 ? 1 : 0)); if (!w) continue;
    q.set(p.x - a1[0], p.y - a1[1], p.z - a1[2]).applyMatrix4(R); P[i] += (q.x + crew.nb[0] - p.x) * w; P[i + 1] += (q.y + crew.nb[1] - p.y) * w; P[i + 2] += (q.z + crew.nb[2] - p.z) * w;
    const thin = .085 * ss(.75, 1, w); if (thin) { p.fromArray(P, i).sub(foot); p.addScaledVector(ax, -p.dot(ax)); P[i] -= p.x * thin; P[i + 1] -= p.y * thin; P[i + 2] -= p.z * thin; }      // a little slimmer inside the collar
    p.fromArray(N, i); q.copy(p).applyMatrix4(R); p.lerp(q, w).normalize().toArray(N, i);
  }
}
/** hair under headgear. table: how far from the middle of the skull hair may stand (mm, 999 = free). What the hat covers is taken away, what crosses its edge is pressed in below it;
 *  a tight helmet also takes the hair before the ears. A headset only presses the hair down under its band */
function tuck(geo, table, s, gear) {
  const P = geo.attributes.position.array, ne = table.length - 1, na = table[0].length - 1, hat = gear !== 'headset', n = P.length / 3, gone = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const j = i * 3, x = P[j] / s * 1e3, y = P[j + 1] / s * 1e3 - 30, f = -P[j + 2] / s * 1e3 + 8, r = Math.hypot(x, y, f), az = Math.atan2(x, f), a = (az + Math.PI) / (2 * Math.PI) * na, e = (Math.asin(Math.min(1, Math.max(-1, y / r))) + Math.PI / 2) / Math.PI * ne, u = Math.min(ne - 1, Math.floor(e)), v = Math.min(na - 1, Math.floor(a)), p = e - u, q = a - v;
    if (f > 45 && y < 0 && Math.abs(x) < 56) continue;                      // brows and lashes
    const c = [table[u][v], table[u][v + 1], table[u + 1][v], table[u + 1][v + 1]]; let l = (c[0] * (1 - q) + c[1] * q) * (1 - p) + (c[2] * (1 - q) + c[3] * q) * p;
    if (hat) { const m = Math.min(...c); if (m < 900) { gone[i] = c.every((t) => t < 900) ? 1 : 0; l = gone[i] ? m * 0.945 : m; } if (gear === 'leather' && Math.abs(az) < 1.4) gone[i] = 1; }
    if (r > l) { const k = l / r; P[j] = x * k * s / 1e3; P[j + 1] = (y * k + 30) * s / 1e3; P[j + 2] = -(f * k - 8) * s / 1e3; }
  }
  if (hat && geo.index) { const I = geo.index.array, O = []; for (let i = 0; i < I.length; i += 3) if (!(gone[I[i]] && gone[I[i + 1]] && gone[I[i + 2]])) O.push(I[i], I[i + 1], I[i + 2]); geo.setIndex(O); }
}
/** hands and neck of a body in the colour of the head (colours are stored as square roots) */
function tint(body, skin) {
  const k = skin.map((v, i) => Math.sqrt(v / NEUTRAL[i]));
  body.traverse((o) => { if (!o.isMesh || (o.userData.kind ?? o.material.name) !== 'skin') return; const at = o.geometry.attributes.color, I = at.isInterleavedBufferAttribute, src = I ? at.data : at, st = I ? at.data.stride : at.itemSize, off = I ? at.offset : 0, a = src.array; src.skin0 ??= a.slice(); const top = a instanceof Float32Array ? 1 : 255; for (let i = off; i < a.length; i += st) for (let c = 0; c < 3; c++) a[i + c] = Math.min(top, src.skin0[i + c] * k[c]); src.needsUpdate = true; });
}
/** the closed neck end of a body is only there for the view with a hidden head: its triangles go to the end of the list and are left out while the head is shown, so nothing can come through a throat */
function neckEnd(body, head, base, axis) {
  if (body.userData.neckEnd) return; body.userData.neckEnd = true; const p = new THREE.Vector3(), b = new THREE.Vector3(...base), ax = axis.clone().normalize();
  body.updateWorldMatrix(true, true); const frame = new THREE.Matrix4().copy(body.parent.matrixWorld).invert();
  body.traverse((o) => {
    if (!o.isMesh || (o.userData.kind ?? o.material.name) !== 'skin' || !o.geometry.index) return; const at = o.geometry.attributes.position, m = new THREE.Matrix4().multiplyMatrices(frame, o.matrixWorld), end = new Uint8Array(at.count);
    for (let i = 0; i < at.count; i++) { p.fromBufferAttribute(at, i).applyMatrix4(m).sub(b); end[i] = p.length() < 0.17 && p.dot(ax) > 0 ? 1 : 0; }
    const I = o.geometry.index.array, keep = [], last = []; for (let i = 0; i < I.length; i += 3) (end[I[i]] + end[I[i + 1]] + end[I[i + 2]] > 1 ? last : keep).push(I[i], I[i + 1], I[i + 2]);
    if (!last.length) return; o.geometry.setIndex([...keep, ...last]); const n = keep.length, all = n + last.length, before = o.onBeforeRender;
    o.onBeforeRender = function (...a) { before.apply(this, a); o.geometry.setDrawRange(0, head.visible ? n : all); };
  });
}
export async function boardCrew({ root, materials, lod, seats, seed }) {
  const H = await loadHeads(), N = {}, own = headMaterials(materials.skin); root.traverse((o) => { if (o.name) N[o.name] ??= o; }); let on = [];
  const api = {
    people: [],
    change(seed) {
      api.clear(); api.people = pickCrew({ seats, seed });
      seats.forEach((s, i) => {
        const who = api.people[i], bodies = { w: N[s.body + '_w'], m: N[s.body + '_m'] }, body = bodies[who.sex], node = N[s.head]; if (!body || !node) { console.warn('crew: no body for', s.body); return; }
        for (const k in bodies) if (bodies[k]) bodies[k].visible = k === who.sex; const c = body.userData.crew, h = H[who.id], g = new THREE.Group(), some = body.children.find((o) => o.isMesh); g.name = s.head + '_' + who.id; g.position.set(...c.off); g.rotation.x = c.pitch * Math.PI / 180; g.scale.setScalar(c.scale); node.position.set(...c.base); tint(body, h.x.skin); neckEnd(body, node, c.base, new THREE.Vector3(...c.na).applyAxisAngle(new THREE.Vector3(1, 0, 0), c.pitch * Math.PI / 180));
        const put = (parts, prep, k = 1, col) => { for (const p of parts) { const mine = !!prep || !!col, geo = mine ? p.geo.clone() : p.geo; prep?.(geo, p); if (col && p.kind === 'cloth') { const t = new THREE.Color(col), a = geo.attributes.color.array, m = [t.r, t.g, t.b], b = []; for (let j = 0; j < 3; j++) { let q = 0; for (let i = j; i < a.length; i += 4) q += a[i] * a[i]; b[j] = Math.sqrt(m[j] / Math.max(q / (a.length / 4), 1e-4)); } for (let i = 0; i < a.length; i++) if (i % 4 < 3) a[i] = Math.min(1, a[i] * b[i % 4]); }
          const o = new THREE.Mesh(geo, own[p.kind] ?? materials[p.kind]); o.name = 'crew_' + p.what; o.userData.kind = p.kind; o.userData.lod = p.lod; o.userData.own = mine; o.scale.setScalar(k); o.onBeforeRender = (...a) => some?.onBeforeRender(...a); g.add(o); if (lod) lod.ins[p.lod].push(o); else o.visible = p.lod === 0; } };
        const hat = who.gear ? H['g_' + who.gear] : null, sc = h.x.scale; put(h.parts.filter((p) => p.what === 'skin'), (geo) => bend(geo, h.x, c)); put(h.parts.filter((p) => p.what === 'eyes')); put(h.parts.filter((p) => p.what === 'hair' || p.what === 'tie'), hat?.x.limit ? (geo) => tuck(geo, hat.x.limit, sc, who.gear) : null);
        if (hat) put(hat.parts, null, sc, s.gearColor); if (who.shades && who.gear !== 'leather') put(H.g_shades.parts, null, sc); node.add(g); on.push(g);
      });
      if (lod) { const { a, b } = lod; lod.a = lod.b = -1; lod.set(Math.max(a, 0), Math.max(b, 0)); } return api.people;
    },
    clear() { for (const g of on) { g.removeFromParent(); for (const o of g.children) { if (lod) for (const L of lod.ins) { const i = L.indexOf(o); if (i >= 0) L.splice(i, 1); } if (o.userData.own) o.geometry.dispose(); } } on = []; },
    dispose() { api.clear(); for (const k in own) own[k].dispose(); },
  };
  api.change(seed); return api;
}
