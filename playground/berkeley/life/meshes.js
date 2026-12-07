// Low-poly people and vehicles for the life module. Every type is ONE InstancedMesh: colours come from per-instance
// attributes, the walk cycle is done in the vertex shader (limbs rotate about hip/shoulder pivots), car lights glow
// through a uniform (uNight), so day/night never changes a shader and thousands of agents cost a handful of draw calls.

// ---------------------------------------------------------------- geometry builder
class GB {
  constructor(noWheels = false) { this.p = []; this.n = []; this.i = []; this.info = []; this.wheels = []; this.noWheels = noWheels; }
  // quad from 4 corners (counter-clockwise seen from outside)
  quad(a, b, c, d, slot, part) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const o = this.p.length / 3;
    for (const q of [a, b, c, d]) { this.p.push(q[0], q[1], q[2]); this.n.push(nx, ny, nz); this.info.push(slot, part); }
    this.i.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  // general hexahedron from its 8 corners: bottom (y0) rect and top rect, each [x0,x1,z0,z1]; slots per face
  hexa(b, t, y0, y1, slots, part = 0) {
    const [bx0, bx1, bz0, bz1] = b, [tx0, tx1, tz0, tz1] = t;
    const B = [[bx0, y0, bz0], [bx1, y0, bz0], [bx1, y0, bz1], [bx0, y0, bz1]];
    const T = [[tx0, y1, tz0], [tx1, y1, tz0], [tx1, y1, tz1], [tx0, y1, tz1]];
    const s = typeof slots === 'number' ? { top: slots, bot: slots, front: slots, back: slots, side: slots } : slots;
    this.quad(T[0], T[3], T[2], T[1], s.top, part);                 // top (+y)
    if (s.bot !== null) this.quad(B[0], B[1], B[2], B[3], s.bot, part);   // bottom
    this.quad(B[3], B[2], T[2], T[3], s.front, part);               // +z face (front)
    this.quad(B[1], B[0], T[0], T[1], s.back, part);                // -z face (back)
    this.quad(B[2], B[1], T[1], T[2], s.side, part);                // +x
    this.quad(B[0], B[3], T[3], T[0], s.side, part);                // -x
  }
  box(cx, cy, cz, sx, sy, sz, slot, part = 0) {
    this.hexa([cx - sx / 2, cx + sx / 2, cz - sz / 2, cz + sz / 2], [cx - sx / 2, cx + sx / 2, cz - sz / 2, cz + sz / 2], cy - sy / 2, cy + sy / 2, slot, part);
  }
  // wheel: octagonal prism along x
  wheel(cx, cy, cz, r, w, slot, hub = 5) {
    this.wheels.push([cx, cy, cz, r, w]);          // (the player's vehicles draw their wheels separately, to turn and spin them)
    if (this.noWheels) return;
    const k = 8, o = this.p.length / 3;
    for (let side = 0; side < 2; side++) {
      const x = cx + (side ? w / 2 : -w / 2);
      for (let j = 0; j < k; j++) {
        const a = (j / k) * Math.PI * 2 + Math.PI / 8;
        this.p.push(x, cy + Math.sin(a) * r, cz + Math.cos(a) * r); this.n.push(side ? 1 : -1, 0, 0); this.info.push(hub, 0);
      }
    }
    for (let j = 1; j < k - 1; j++) { this.i.push(o + k, o + k + j, o + k + j + 1); this.i.push(o, o + j + 1, o + j); }
    for (let j = 0; j < k; j++) {          // tread
      const a = (j / k) * Math.PI * 2 + Math.PI / 8, b = ((j + 1) / k) * Math.PI * 2 + Math.PI / 8;
      const p0 = [cx - w / 2, cy + Math.sin(a) * r, cz + Math.cos(a) * r], p1 = [cx + w / 2, cy + Math.sin(a) * r, cz + Math.cos(a) * r];
      const p2 = [cx + w / 2, cy + Math.sin(b) * r, cz + Math.cos(b) * r], p3 = [cx - w / 2, cy + Math.sin(b) * r, cz + Math.cos(b) * r];
      this.quad(p0, p1, p2, p3, slot, 0);
    }
  }
  geometry(THREE) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('aInfo', new THREE.Float32BufferAttribute(this.info, 2));
    g.setIndex(this.i);
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------------------------------------------------------- people
// parts: 0 body, 1 left leg, 2 right leg, 3 left arm, 4 right arm, 5 backpack; slots: 0 shirt, 1 pants, 2 skin,
// 3 hair, 4 shoes, 5 backpack
// the people are now the toon style in ./people_toon.js (the old blocky ones are kept below as personGeometryOld / personMaterialOld)
export { personGeometry, personMaterial, personLodGeometry, personHull, personHullMaterial, heroGeometry, heroTexture } from './people_toon.js?v=7';
export function personGeometryOld(THREE) {
  const g = new GB();
  for (const [side, part] of [[1, 1], [-1, 2]]) {
    const x = 0.095 * side;
    g.hexa([x - 0.075, x + 0.075, -0.08, 0.08], [x - 0.08, x + 0.08, -0.085, 0.085], 0.07, 0.9, 1, part);   // leg
    g.box(x, 0.045, 0.035, 0.13, 0.09, 0.27, 4, part);                                                       // shoe
  }
  g.hexa([-0.17, 0.17, -0.1, 0.1], [-0.2, 0.2, -0.11, 0.11], 0.86, 1.43, 0, 0);       // torso (wider at the shoulders)
  g.box(0, 1.465, 0, 0.09, 0.07, 0.09, 2, 0);                                          // neck
  g.hexa([-0.095, 0.095, -0.1, 0.11], [-0.09, 0.09, -0.095, 0.1], 1.5, 1.72, 2, 0);    // head
  g.hexa([-0.1, 0.1, -0.115, 0.09], [-0.085, 0.085, -0.1, 0.07], 1.66, 1.77, 3, 0);    // hair cap
  g.box(0, 1.6, -0.1, 0.19, 0.17, 0.035, 3, 0);                                        // hair at the back
  for (const [side, part] of [[1, 3], [-1, 4]]) {
    const x = 0.25 * side;
    g.hexa([x - 0.055, x + 0.055, -0.06, 0.06], [x - 0.06, x + 0.06, -0.065, 0.065], 1.1, 1.42, 0, part);   // sleeve
    g.hexa([x - 0.045, x + 0.045, -0.045, 0.045], [x - 0.05, x + 0.05, -0.05, 0.05], 0.84, 1.1, 2, part);   // forearm + hand
  }
  g.hexa([-0.15, 0.15, -0.27, -0.11], [-0.14, 0.14, -0.25, -0.11], 0.98, 1.4, 5, 5); // backpack
  return g.geometry(THREE);
}

const PED_VS_HEAD = /* glsl */`
attribute vec2 aInfo;
attribute vec4 aAnim;   // walk phase, stride amplitude 0..1, pose (0 walk/stand, 1 sit on ground, 2 ride, 3 sit on a seat, 4 cheer), height
attribute vec4 aLook;   // shirt rgb (24-bit), pants rgb, skin*16+hair, backpack (0 none, else colour index)
varying vec3 vLifeCol;
vec3 lifeRGB(float f) { return vec3(floor(f / 65536.0), mod(floor(f / 256.0), 256.0), mod(f, 256.0)) / 255.0; }
const vec3 SKIN[6] = vec3[6](vec3(0.96,0.80,0.69), vec3(0.89,0.69,0.55), vec3(0.78,0.57,0.42), vec3(0.62,0.43,0.30), vec3(0.45,0.30,0.20), vec3(0.32,0.21,0.14));
const vec3 HAIR[6] = vec3[6](vec3(0.05,0.04,0.03), vec3(0.20,0.13,0.07), vec3(0.42,0.27,0.13), vec3(0.75,0.60,0.36), vec3(0.55,0.53,0.50), vec3(0.62,0.18,0.10));
const vec3 PACK[6] = vec3[6](vec3(0.1,0.1,0.12), vec3(0.08,0.16,0.35), vec3(0.45,0.08,0.08), vec3(0.15,0.3,0.18), vec3(0.85,0.65,0.15), vec3(0.4,0.4,0.42));
float lifeAng(out float pivotY) {
  float part = aInfo.y, ph = aAnim.x, amp = aAnim.y, pose = aAnim.z, sw = sin(ph);
  pivotY = 0.0;
  if (part > 0.5 && part < 2.5) {
    float side = part < 1.5 ? 1.0 : -1.0;
    pivotY = 0.88;
    if (pose > 0.5 && pose < 1.5) return -1.45 + side * 0.06;
    if (pose > 2.5 && pose < 3.5) return -1.5;
    return side * amp * 0.42 * sw;
  }
  if (part > 2.5 && part < 4.5) {
    float side = part < 3.5 ? 1.0 : -1.0;
    pivotY = 1.40;
    if (pose > 3.5) return -2.75 - 0.35 * sin(ph * 2.0 + side * 1.4) * amp;     // fist pumps
    if (pose > 1.5 && pose < 2.5) return -0.95;                                 // hands on the handlebar
    if (pose > 0.5) return -0.45;                                               // hands on the lap
    return -side * amp * 0.32 * sw;
  }
  return 0.0;
}
mat3 lifeRotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
`;

export function personMaterialOld(THREE) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = PED_VS_HEAD + sh.vertexShader
      .replace('#include <beginnormal_vertex>', `
        float lifePivot; float lifeA = lifeAng(lifePivot);
        vec3 objectNormal = lifeRotX(lifeA) * vec3(normal);
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', `
        vec3 transformed = vec3(position);
        transformed.y -= lifePivot;
        transformed = lifeRotX(lifeA) * transformed;
        transformed.y += lifePivot;
        float lp = aAnim.z;
        if (lp > 0.5 && lp < 1.5) transformed.y -= 0.76;                 // sitting on the ground
        else if (lp > 2.5 && lp < 3.5) transformed.y -= 0.42;            // sitting on a seat
        else transformed.y += aAnim.y * 0.022 * abs(cos(aAnim.x));        // walking bob
        if (aInfo.y > 4.5 && aLook.w < 0.5) transformed = vec3(0.0);      // no backpack
        transformed *= aAnim.w;
        {
          float slot = aInfo.x;
          float sk = floor(aLook.z / 16.0), hr = mod(aLook.z, 16.0);
          vLifeCol = slot < 0.5 ? lifeRGB(aLook.x) : slot < 1.5 ? lifeRGB(aLook.y) : slot < 2.5 ? SKIN[int(sk)]
                   : slot < 3.5 ? HAIR[int(hr)] : slot < 4.5 ? vec3(0.07, 0.07, 0.08) : PACK[int(mod(aLook.w, 6.0))];
        }`);
    sh.fragmentShader = 'varying vec3 vLifeCol;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vLifeCol;');
  };
  m.customProgramCacheKey = () => 'life-person-1';
  return m;
}

// ---------------------------------------------------------------- vehicles
// slots: 0 paint (instance), 1 glass, 2 tyre/black, 3 headlight, 4 taillight, 5 trim grey, 6 white, 7 accent
// (instance second colour: bus band, cart seats), 8 black plastic
function carBody(g, L, W, h0, h1, cab, opts = {}) {
  // lower body with a slightly lower nose and tail
  const hz = L / 2;
  g.hexa([-W / 2, W / 2, -hz, hz], [-W / 2 + 0.04, W / 2 - 0.04, -hz + 0.12, hz - 0.18], h0, h1, { top: 0, bot: 8, front: 0, back: 0, side: 0 });
  // cabin: frustum, glass all round, painted roof
  const [cz0, cz1, tz0, tz1, ch] = cab, cw = W / 2 - 0.06, tw = W / 2 - (opts.tumble ?? 0.2);
  g.hexa([-cw, cw, cz0, cz1], [-tw, tw, tz0, tz1], h1, h1 + ch, { top: 0, bot: null, front: 1, back: 1, side: 1 });
  g.box(0, h1 + ch + 0.01, (tz0 + tz1) / 2, tw * 2 - 0.02, 0.03, tz1 - tz0 - 0.04, 0);          // roof skin
  // bumpers, lights, wheels
  g.box(0, h0 + 0.12, hz + 0.02, W - 0.06, 0.18, 0.08, 8);
  g.box(0, h0 + 0.12, -hz - 0.02, W - 0.06, 0.18, 0.08, 8);
  const ly = h1 - 0.12;
  for (const s of [-1, 1]) {
    g.box(s * (W / 2 - 0.2), ly, hz - 0.15, 0.3, 0.1, 0.32, 3);      // headlights
    g.box(s * (W / 2 - 0.16), ly, -hz + 0.1, 0.26, 0.1, 0.22, 4);    // taillights
  }
  const r = opts.wr ?? 0.31, wb = opts.wb ?? L * 0.31;
  for (const s of [-1, 1]) for (const z of [wb, -wb]) g.wheel(s * (W / 2 - 0.12), r, z, r, 0.22, 2);
}

// noWheels: the same bodies without their wheels (out.wheels lists them: [x, y, z, r, width] in the vehicle frame)
export function vehicleGeometries(THREE, noWheels = false) {
  const out = { wheels: {} };
  const done = (name, g) => { out[name] = g.geometry(THREE); out.wheels[name] = g.wheels; };
  let g = new GB(noWheels); carBody(g, 4.6, 1.8, 0.3, 0.8, [-1.25, 0.85, -0.85, 0.35, 0.55]); done('sedan', g);
  g = new GB(noWheels); carBody(g, 4.05, 1.75, 0.3, 0.8, [-1.6, 0.75, -1.5, 0.15, 0.6], { tumble: 0.18 }); done('hatch', g);
  g = new GB(noWheels); carBody(g, 4.8, 1.92, 0.38, 1.0, [-2.0, 0.95, -1.95, 0.4, 0.72], { tumble: 0.12, wr: 0.37 }); done('suv', g);
  // delivery van: cab + tall cargo box
  g = new GB(noWheels);
  {
    const L = 5.7, W = 2.0, hz = L / 2;
    g.hexa([-W / 2, W / 2, hz - 1.5, hz], [-W / 2 + 0.05, W / 2 - 0.05, hz - 1.5, hz - 0.25], 0.35, 1.15, { top: 0, bot: 8, front: 0, back: 0, side: 0 });
    g.hexa([-W / 2 + 0.05, W / 2 - 0.05, hz - 1.5, hz - 0.25], [-W / 2 + 0.1, W / 2 - 0.1, hz - 1.4, hz - 0.85], 1.15, 1.95, { top: 0, bot: null, front: 1, back: 0, side: 1 });
    g.box(0, 1.45, -0.75, W, 2.2, L - 1.45, 0);        // cargo box
    g.box(0, 0.47, hz + 0.02, W - 0.05, 0.2, 0.08, 8); g.box(0, 0.47, -hz + 0.02, W - 0.05, 0.2, 0.08, 8);
    for (const s of [-1, 1]) {
      g.box(s * (W / 2 - 0.22), 0.95, hz - 0.03, 0.3, 0.12, 0.08, 3);
      g.box(s * (W / 2 - 0.12), 0.7, -hz + 0.04, 0.16, 0.3, 0.06, 4);
      g.wheel(s * (W / 2 - 0.15), 0.36, 1.85, 0.36, 0.25, 2); g.wheel(s * (W / 2 - 0.15), 0.36, -1.75, 0.36, 0.25, 2);
    }
    g.box(0, 1.3, -0.75, W + 0.01, 0.35, L - 1.6, 7);   // side band (company colour)
  }
  done('van', g);
  // city bus (generic: white with a coloured skirt band, no branding)
  g = new GB(noWheels);
  {
    const L = 12.2, W = 2.55, hz = L / 2;
    g.box(0, 0.95, 0, W, 1.2, L, 0);                                   // lower body
    g.hexa([-W / 2, W / 2, -hz, hz], [-W / 2 + 0.05, W / 2 - 0.05, -hz + 0.05, hz - 0.12], 1.55, 2.65, { top: 0, bot: null, front: 1, back: 1, side: 1 });   // window band
    g.box(0, 2.95, 0, W - 0.1, 0.6, L - 0.2, 0);                       // roof
    g.box(0, 3.3, -2.0, 1.6, 0.25, 3.0, 5);                            // roof equipment
    g.box(0, 0.7, 0, W + 0.01, 0.35, L - 1.0, 7);                      // skirt band
    g.box(0, 2.82, hz - 0.02, 1.7, 0.22, 0.06, 3);                     // destination sign (glows)
    for (const s of [-1, 1]) {
      g.box(s * (W / 2 - 0.3), 0.75, hz + 0.01, 0.35, 0.16, 0.06, 3);
      g.box(s * (W / 2 - 0.2), 0.9, -hz - 0.01, 0.2, 0.35, 0.06, 4);
      g.wheel(s * (W / 2 - 0.2), 0.5, hz - 2.5, 0.5, 0.3, 2); g.wheel(s * (W / 2 - 0.2), 0.5, -hz + 3.0, 0.5, 0.3, 2);
    }
  }
  done('bus', g);
  // campus accessibility cart: white body, blue canopy on four posts, two bench rows
  g = new GB(noWheels);
  {
    const L = 2.75, W = 1.25, hz = L / 2;
    g.hexa([-W / 2, W / 2, -hz, hz], [-W / 2, W / 2, -hz + 0.05, hz - 0.15], 0.2, 0.62, { top: 6, bot: 8, front: 6, back: 6, side: 6 });
    g.box(0, 0.8, hz - 0.18, W - 0.05, 0.36, 0.3, 6);                  // dash / cowl
    g.box(0, 0.86, 0.15, W - 0.12, 0.12, 0.5, 7); g.box(0, 1.12, -0.05, W - 0.12, 0.42, 0.1, 7);   // front bench
    g.box(0, 0.86, -0.85, W - 0.12, 0.12, 0.5, 7); g.box(0, 1.12, -1.05, W - 0.12, 0.42, 0.1, 7); // rear bench
    for (const s of [-1, 1]) for (const z of [hz - 0.3, -hz + 0.12]) g.box(s * (W / 2 - 0.05), 1.4, z, 0.05, 1.5, 0.05, 5);
    g.hexa([-W / 2 - 0.04, W / 2 + 0.04, -hz - 0.02, hz - 0.15], [-W / 2, W / 2, -hz + 0.02, hz - 0.2], 2.12, 2.2, 0);   // canopy
    g.hexa([-W / 2 + 0.06, W / 2 - 0.06, hz - 0.32, hz - 0.28], [-W / 2 + 0.06, W / 2 - 0.06, hz - 0.36, hz - 0.32], 1.0, 2.1, { top: 1, bot: 1, front: 1, back: 1, side: 1 });   // windscreen
    g.box(-W / 2 - 0.005, 0.42, 0.4, 0.01, 0.26, 0.26, 7);            // blue access sign panels
    g.box(W / 2 + 0.005, 0.42, 0.4, 0.01, 0.26, 0.26, 7);
    for (const s of [-1, 1]) {
      g.box(s * (W / 2 - 0.17), 0.55, hz + 0.005, 0.18, 0.1, 0.02, 3);
      g.box(s * (W / 2 - 0.12), 0.5, -hz - 0.005, 0.1, 0.08, 0.02, 4);
      g.wheel(s * (W / 2 - 0.1), 0.22, 0.85, 0.22, 0.17, 2); g.wheel(s * (W / 2 - 0.1), 0.22, -0.95, 0.22, 0.17, 2);
    }
  }
  done('cart', g);
  // shared e-scooter: deck, stem, handlebar, small wheels
  g = new GB(noWheels);
  {
    g.hexa([-0.085, 0.085, -0.42, 0.36], [-0.08, 0.08, -0.4, 0.34], 0.09, 0.15, { top: 8, bot: 8, front: 0, back: 0, side: 0 });
    g.box(0, 0.16, -0.48, 0.1, 0.06, 0.16, 0);                           // rear fender
    g.hexa([-0.025, 0.025, 0.38, 0.43], [-0.022, 0.022, 0.46, 0.51], 0.12, 1.05, 0, 0);   // stem (raked)
    g.box(0, 1.06, 0.49, 0.5, 0.03, 0.03, 8);                            // handlebar
    g.box(0, 1.06, 0.49, 0.12, 0.05, 0.05, 0);                           // display / basket bracket
    g.box(0, 0.9, 0.49, 0.06, 0.05, 0.03, 3);                            // front light
    g.wheel(0, 0.1, 0.44, 0.1, 0.05, 2, 8); g.wheel(0, 0.1, -0.45, 0.1, 0.05, 2, 8);
  }
  done('scooter', g);
  return out;
}
// one wheel of radius 1 and width 1 on the x axis (scaled per wheel), with a dark lug on each face so it is seen to spin
export function wheelGeometry(THREE) {
  const g = new GB();
  g.wheel(0, 0, 0, 1, 1, 2, 2);                                  // black tyre all round
  for (const s of [-1, 1]) {                                     // grey hub cap with two dark bolts (shows the spin)
    g.box(s * 0.505, 0, 0, 0.02, 0.62, 0.62, 5);
    g.box(s * 0.52, 0.17, 0, 0.02, 0.14, 0.14, 8); g.box(s * 0.52, -0.17, 0, 0.02, 0.14, 0.14, 8);
  }
  return g.geometry(THREE);
}

const VEH_VS_HEAD = /* glsl */`
attribute vec2 aInfo;
attribute vec3 aPaint;
attribute vec4 aState;   // brake 0..1, accent colour index, headlights on (0/1), unused
uniform float uNight;
varying vec3 vLifeCol;
varying vec3 vLifeEm;
const vec3 ACC[6] = vec3[6](vec3(0.10,0.45,0.28), vec3(0.08,0.24,0.62), vec3(0.42,0.27,0.15), vec3(0.75,0.12,0.10), vec3(0.15,0.15,0.17), vec3(0.85,0.62,0.12));
`;
export function vehicleMaterial(THREE, uniforms) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.15 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uniforms.uNight;
    sh.vertexShader = VEH_VS_HEAD + sh.vertexShader.replace('#include <begin_vertex>', `
      vec3 transformed = vec3(position);
      {
        float s = aInfo.x;
        vec3 c = s < 0.5 ? aPaint : s < 1.5 ? vec3(0.10, 0.13, 0.17) : s < 2.5 ? vec3(0.05) : s < 3.5 ? vec3(0.92, 0.92, 0.85)
               : s < 4.5 ? vec3(0.55, 0.04, 0.04) : s < 5.5 ? vec3(0.45, 0.46, 0.48) : s < 6.5 ? vec3(0.9, 0.9, 0.88)
               : s < 7.5 ? ACC[int(aState.y)] : vec3(0.08, 0.08, 0.09);
        vLifeCol = c;
        float on = max(uNight, aState.z);
        vLifeEm = s > 2.5 && s < 3.5 ? vec3(1.0, 0.93, 0.75) * 1.6 * on
                : s > 3.5 && s < 4.5 ? vec3(1.0, 0.06, 0.03) * (0.9 * on + 1.4 * aState.x)
                : s > 0.5 && s < 1.5 ? vec3(1.0, 0.85, 0.6) * 0.06 * uNight : vec3(0.0);
      }`);
    sh.fragmentShader = 'varying vec3 vLifeCol;\nvarying vec3 vLifeEm;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= vLifeCol;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vLifeEm;');
  };
  m.customProgramCacheKey = () => 'life-vehicle-1';
  return m;
}

// the speech bubble of the Hell Yeah guy (canvas texture)
export function bubbleTexture(THREE) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.strokeStyle = '#111'; x.lineWidth = 10;
  const r = 60, w = 492, h = 170, ox = 10, oy = 10;
  x.beginPath();
  x.moveTo(ox + r, oy); x.lineTo(ox + w - r, oy); x.quadraticCurveTo(ox + w, oy, ox + w, oy + r);
  x.lineTo(ox + w, oy + h - r); x.quadraticCurveTo(ox + w, oy + h, ox + w - r, oy + h);
  x.lineTo(ox + 230, oy + h); x.lineTo(ox + 170, oy + h + 66); x.lineTo(ox + 175, oy + h);
  x.lineTo(ox + r, oy + h); x.quadraticCurveTo(ox, oy + h, ox, oy + h - r);
  x.lineTo(ox, oy + r); x.quadraticCurveTo(ox, oy, ox + r, oy); x.closePath();
  x.fill(); x.stroke();
  x.fillStyle = '#c8102e'; x.font = '900 92px Impact, "Arial Black", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('HELL YEAH!', ox + w / 2, oy + h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
