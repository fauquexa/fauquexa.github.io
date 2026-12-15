// Lawn life, UC Berkeley 3D: grass tufts, clover, wildflowers, low shrubs and mushrooms on the map's lawns, near the camera only.
//
// How it works (all runtime, no baked assets besides trunks.js and parks.js):
//  * LAWN MASK. The lawns are whatever the map draws as grass on top: the terrain (terrain_game_grass), grass_glade and the
//    grounds modules' "*lawn" surfaces. For each 512 m block the camera comes near, the scene is drawn once from straight above
//    (orthographic, 0.5 m per pixel) with every grass mesh in one flat colour and everything else (paving, roads, steps, beds,
//    building footprints, water, litter floors) in another, trees and moving things hidden. The result is a lawn mask and a
//    1 m height grid, kept in memory. Whatever lies on top of the grass therefore always wins: nothing grows on paths or in beds.
//  * TILES. 16 m tiles around the camera (within about 70 m) are generated on demand on the CPU (deterministic per tile),
//    cached, and copied into one instance buffer per layer. Near tiles are dense, far tiles sparse and coarser. Instances shrink
//    away with distance in the vertex shader (40 to 62 m for grass), so the flat texture takes over without a pop.
//  * LAYERS (5 draw calls): grass tufts, wildflowers, clover, shrubs and weeds, mushrooms. MeshStandardMaterial (roughness 1) like
//    the ground, so sun, hemisphere light, shadows, fog and the sky environment follow day, dusk and night by themselves.
//  * PARKS (Memorial Glade, Faculty Glade, the Campanile esplanade lawn, the Crescent): grass and a few flowers only.
//  * Nothing here is collidable (userData.noCollide, raycast disabled). Off with ?nograss=1; ?grass=low for a lighter version.
import * as THREE from 'three';
import { TRUNKS } from './trunks.js?v=1';
import { PARKS } from './parks.js?v=1';

const TS = 16;                                   // tile size (m)
const BLOCK = 512, PX = 0.5, MARGIN = 16;        // mask blocks: 512 m, 0.5 m per pixel, 16 m margin each side
const SPAN = BLOCK + 2 * MARGIN, RES = SPAN / PX, HRES = RES / 2;

const QUALITY = [
  { name: 'high', cell0: 0.36, cell1: 0.8, lod0: 28, fade: [40, 62], rMax: 74, patches: 1.0 },
  { name: 'low', cell0: 0.52, cell1: 1.1, lod0: 20, fade: [30, 46], rMax: 56, patches: 0.7 },
];

// ---------------------------------------------------------------------------------------------------- small helpers
const hash2 = (a, b, c = 0) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const rng = (seed) => { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const vnoise = (x, z) => {       // smooth value noise 0..1
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const h = (i, j) => hash2(i, j, 77) / 4294967296;
  return (h(ix, iz) * (1 - sx) + h(ix + 1, iz) * sx) * (1 - sz) + (h(ix, iz + 1) * (1 - sx) + h(ix + 1, iz + 1) * sx) * sz;
};
const lin = (hex) => new THREE.Color(hex);       // hex is read as sRGB, stored linear
const STRIDE = 11;                               // per instance: x y z yaw | sx sy sway - | r g b

// ---------------------------------------------------------------------------------------------------- geometries (hand-built, low poly)
function GB() { return { pos: [], col: [], msk: [], nor: [] }; }
function tri(g, a, b, c, col, mask = 1, cb = col, cc = col) {
  g.pos.push(...a, ...b, ...c); g.col.push(...col, ...cb, ...cc); g.msk.push(mask, mask, mask);
}
function finish(g, withNormals) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(g.col, 3));
  geo.setAttribute('aMask', new THREE.Float32BufferAttribute(g.msk, 1));
  if (withNormals) geo.setAttribute('normal', new THREE.Float32BufferAttribute(g.nor, 3));
  return geo;
}
function tuftGeometry() {       // five tapering blades leaning outward: 5 triangles
  const g = GB(), r = rng(11);
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + r() * 0.8, ca = Math.cos(a), sa = Math.sin(a), h = 0.17 + r() * 0.12, lean = 0.05 + r() * 0.07, rho = 0.03;
    const bx = ca * rho, bz = sa * rho, tx = -sa, tz = ca, w = 0.026;
    tri(g, [bx - tx * w, 0, bz - tz * w], [bx + tx * w, 0, bz + tz * w], [ca * (rho + lean), h, sa * (rho + lean)], [0.5, 0.5, 0.5], 1, [0.5, 0.5, 0.5], [1.18, 1.18, 1.18]);
  }
  return finish(g);
}
function flowerGeometry() {     // stem, six-petal star head, yellow eye
  const g = GB(), hh = 0.24, R = 0.06, st = [0.33, 0.5, 0.2];
  tri(g, [-0.006, 0, 0], [0.006, 0, 0], [0, hh, 0], st, 0, st, [0.45, 0.62, 0.25]);
  tri(g, [0, 0, -0.006], [0, 0, 0.006], [0, hh, 0], st, 0, st, [0.45, 0.62, 0.25]);
  const tip = (i) => [Math.cos(i * Math.PI / 3) * R, hh - 0.004, Math.sin(i * Math.PI / 3) * R];
  const val = (i) => [Math.cos((i + 0.5) * Math.PI / 3) * R * 0.42, hh + 0.006, Math.sin((i + 0.5) * Math.PI / 3) * R * 0.42];
  const c = [0, hh + 0.01, 0], wh = [1, 1, 1], ed = [0.8, 0.8, 0.8];
  for (let i = 0; i < 6; i++) { tri(g, c, val((i + 5) % 6), tip(i), wh, 1, ed, ed); tri(g, c, tip(i), val(i), wh, 1, ed, ed); }
  const eye = [0.95, 0.72, 0.1];
  for (let i = 0; i < 6; i++) tri(g, [0, hh + 0.016, 0], [Math.cos(i * Math.PI / 3) * R * 0.3, hh + 0.011, Math.sin(i * Math.PI / 3) * R * 0.3], [Math.cos((i + 1) * Math.PI / 3) * R * 0.3, hh + 0.011, Math.sin((i + 1) * Math.PI / 3) * R * 0.3], eye, 0);
  return finish(g);
}
function cloverGeometry() {     // a rosette of three round leaflets close to the ground
  const g = GB();
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3 + 0.4, cx = Math.cos(a) * 0.05, cz = Math.sin(a) * 0.05, rr = 0.05;
    const c = [cx, 0.05, cz];
    for (let i = 0; i < 6; i++) {
      const p = (j) => [cx + Math.cos(j * Math.PI / 3) * rr, 0.028 + 0.012 * Math.cos(j), cz + Math.sin(j * Math.PI / 3) * rr];
      tri(g, c, p(i), p(i + 1), [1, 1, 1], 1, [0.7, 0.7, 0.7], [0.7, 0.7, 0.7]);
    }
  }
  return finish(g);
}
function shrubGeometry() {      // two lumpy blobs, smooth normals, dark at the foot
  const g = GB(); g.nor = [];
  const blob = (cx, cy, cz, rad, sy, seed) => {
    const ico = new THREE.IcosahedronGeometry(1, 1).toNonIndexed(), p = ico.attributes.position;
    const jit = (x, y, z) => (hash2(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50) + seed) / 4294967296 - 0.5) * 0.34;
    for (let i = 0; i < p.count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const x = p.getX(i + k), y = p.getY(i + k), z = p.getZ(i + k), j = 1 + jit(x, y, z);
        let py = y * j * sy; if (py < -0.15 * sy) py = -0.15 * sy;
        g.pos.push(cx + x * j * rad, cy + py * rad, cz + z * j * rad);
        const sh = 0.45 + 0.6 * Math.max(0, Math.min(1, (y + 0.3) / 1.2)); g.col.push(sh, sh, sh);
        g.msk.push(1); g.nor.push(x, y * 0.8 + 0.3, z);
      }
    }
  };
  blob(0, 0.2, 0, 0.5, 0.78, 1); blob(0.42, 0.12, 0.22, 0.34, 0.7, 2);
  const geo = finish(g, true); geo.computeBoundingSphere(); return geo;
}
function mushroomGeometry() {
  const g = GB(), stem = [0.93, 0.89, 0.78];
  const h = 0.08, s0 = 0.014, s1 = 0.01, N = 6;
  for (let i = 0; i < N; i++) {
    const a0 = i / N * Math.PI * 2, a1 = (i + 1) / N * Math.PI * 2;
    const p = (a, r, y) => [Math.cos(a) * r, y, Math.sin(a) * r];
    tri(g, p(a0, s0, 0), p(a1, s0, 0), p(a1, s1, h), stem, 0); tri(g, p(a0, s0, 0), p(a1, s1, h), p(a0, s1, h), stem, 0);
  }
  const M = 8, cap = [[0.05, h - 0.004], [0.045, h + 0.014], [0.03, h + 0.03], [0.0, h + 0.04]];
  const cp = (i, k) => [Math.cos(i / M * Math.PI * 2) * cap[k][0], cap[k][1], Math.sin(i / M * Math.PI * 2) * cap[k][0]];
  for (let k = 0; k < 3; k++) for (let i = 0; i < M; i++) {
    const sh = [1 - k * 0.07, 1 - k * 0.07, 1 - k * 0.07];
    tri(g, cp(i, k), cp(i + 1, k), cp(i + 1, k + 1), sh, 1); tri(g, cp(i, k), cp(i + 1, k + 1), cp(i, k + 1), sh, 1);
  }
  const under = [0.55, 0.48, 0.4];
  for (let i = 0; i < M; i++) tri(g, [0, h - 0.004, 0], cp(i + 1, 0), cp(i, 0), under, 0);
  return finish(g);
}

// ---------------------------------------------------------------------------------------------------- layer
const U = { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() } };
function makeLayer(name, geo, cap, o) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, vertexColors: true, side: o.front ? THREE.FrontSide : THREE.DoubleSide, envMapIntensity: o.env ?? 0.55 });
  const fade = new THREE.Vector2(o.fade[0], o.fade[1]);
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.uTime; sh.uniforms.uCam = U.uCam; sh.uniforms.uFade = { value: fade }; sh.uniforms.uRefH = { value: o.refH }; sh.uniforms.uSwayK = { value: o.sway };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aA;\nattribute vec4 aB;\nattribute vec3 aC;\nattribute float aMask;\nuniform float uTime;\nuniform vec3 uCam;\nuniform vec2 uFade;\nuniform float uRefH;\nuniform float uSwayK;\nvarying vec3 vTint;')
      .replace('#include <beginnormal_vertex>', 'float lcy = cos(aA.w), lsy = sin(aA.w);\n' + (o.upNormal
        ? 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);'
        : 'vec3 objectNormal = vec3(normal.x * lcy + normal.z * lsy, normal.y, -normal.x * lsy + normal.z * lcy);'))
      .replace('#include <begin_vertex>', `
        vec3 lp = position * vec3(aB.x, aB.y, aB.x);
        vec3 rp = vec3(lp.x * lcy + lp.z * lsy, lp.y, -lp.x * lsy + lp.z * lcy);
        float dd = length(aA.xyz + vec3(0.0, uRefH * 0.5, 0.0) - uCam);
        rp *= 1.0 - smoothstep(uFade.x, uFade.y, dd);
        float hh = clamp(position.y / uRefH, 0.0, 1.0);
        float ph = uTime * 1.9 + aA.x * 0.52 + aA.z * 0.41;
        float bend = hh * hh * aB.z * aB.y * uSwayK;
        rp.x += (sin(ph) + 0.45 * sin(ph * 2.7 + 1.3)) * bend * 0.045;
        rp.z += cos(ph * 0.83 + 0.5) * bend * 0.03;
        vec3 transformed = aA.xyz + rp;
        vTint = mix(vec3(1.0), aC, aMask);`);
    sh.fragmentShader = '#undef DOUBLE_SIDED\n' + sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTint;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint;');
  };
  mat.customProgramCacheKey = () => 'lawn_' + name;
  const g = new THREE.InstancedBufferGeometry();
  g.index = geo.index; for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]);
  const arr = new Float32Array(cap * STRIDE), ib = new THREE.InstancedInterleavedBuffer(arr, STRIDE, 1);
  ib.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aA', new THREE.InterleavedBufferAttribute(ib, 4, 0));
  g.setAttribute('aB', new THREE.InterleavedBufferAttribute(ib, 4, 4));
  g.setAttribute('aC', new THREE.InterleavedBufferAttribute(ib, 3, 8));
  g.instanceCount = 0;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'lawnlife_' + name; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = false;
  mesh.matrixAutoUpdate = false; mesh.userData.noCollide = true; mesh.userData.noShadow = true; mesh.raycast = () => {};
  mesh.visible = false;
  return { name, mesh, ib, arr, cap, geo: g, mat, count: 0 };
}

// ---------------------------------------------------------------------------------------------------- the module
export function startLawn(env) {
  const { scene, camera, renderer } = env;
  const params = new URLSearchParams(location.search);
  let qi = params.get('grass') === 'low' ? 1 : 0, Q = QUALITY[qi];
  const force = params.get('grass') === 'force';

  // ground colour: the average of the terrain's own grass texture, so the tufts blend in
  const ground = { r: 90 / 255, g: 119 / 255, b: 57 / 255, env: 0.55 };
  try {
    let tm = null;
    env.layers.terrain.traverse((o) => { if (!tm && o.isMesh && o.material && o.material.name === 'terrain_game_grass') tm = o.material; });
    if (tm) {
      ground.env = tm.envMapIntensity ?? 0.55;
      const im = tm.map && tm.map.image;
      if (im && im.width) {
        const cv = document.createElement('canvas'); cv.width = cv.height = 16; const cx = cv.getContext('2d'); cx.drawImage(im, 0, 0, 16, 16);
        const d = cx.getImageData(0, 0, 16, 16).data; let r = 0, g = 0, b = 0;
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
        const n = d.length / 4 * 255; ground.r = r / n; ground.g = g / n; ground.b = b / n;
      }
    }
  } catch (e) { /* defaults */ }
  const gc = new THREE.Color().setRGB(ground.r, ground.g, ground.b, THREE.SRGBColorSpace);
  const base = [gc.r, gc.g, gc.b];

  const root = new THREE.Group(); root.name = 'lawnlife'; root.userData.noCollide = true; root.matrixAutoUpdate = false;
  const F = () => [Q.fade[0], Q.fade[1]];
  const L = {
    grass: makeLayer('grass', tuftGeometry(), 130000, { fade: F(), refH: 0.3, sway: 1, upNormal: true, env: ground.env }),
    flower: makeLayer('flowers', flowerGeometry(), 8000, { fade: [Q.fade[0] + 6, Q.fade[1] + 10], refH: 0.26, sway: 1, upNormal: true, env: ground.env }),
    clover: makeLayer('clover', cloverGeometry(), 8000, { fade: [Q.fade[0] - 4, Q.fade[1] - 4], refH: 0.06, sway: 0, upNormal: true, env: ground.env }),
    shrub: makeLayer('shrubs', shrubGeometry(), 2500, { fade: [Q.fade[0] + 14, Q.fade[1] + 22], refH: 1, sway: 0, upNormal: false, front: true, env: ground.env }),
    mush: makeLayer('mushrooms', mushroomGeometry(), 1500, { fade: [Q.fade[0] - 4, Q.fade[1] + 4], refH: 0.12, sway: 0, upNormal: false, env: ground.env }),
  };
  // the mushroom and clover geometry have no normals: tilted flat faces look fine lit from above
  for (const k in L) root.add(L[k].mesh);
  scene.add(root);

  // ------------------------------------------------------------------------------------------------ lawn mask (top-down render)
  const maskRT = new THREE.WebGLRenderTarget(RES, RES, { depthBuffer: true, samples: 0, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false });
  maskRT.texture.colorSpace = THREE.NoColorSpace;
  const maskCam = new THREE.OrthographicCamera(-SPAN / 2, SPAN / 2, SPAN / 2, -SPAN / 2, 1, 1600);
  const maskUni = { uFlag: { value: 1 }, uCamY: { value: 800 } };
  const maskMat = (flag) => new THREE.ShaderMaterial({
    uniforms: { uFlag: { value: flag }, uCamY: maskUni.uCamY }, side: THREE.DoubleSide, blending: THREE.NoBlending, transparent: false, depthTest: true, depthWrite: true, toneMapped: false, fog: false,
    vertexShader: 'uniform float uCamY;\nvarying float vY;\nvoid main(){\n#include <begin_vertex>\n#include <project_vertex>\nvY = uCamY + mvPosition.z;\n}',
    fragmentShader: 'uniform float uFlag;\nvarying float vY;\nvoid main(){\nfloat v = floor(clamp((vY + 50.0) * 100.0, 1.0, 65534.0) + 0.5);\nfloat hi = floor(v / 256.0);\nfloat lo = v - hi * 256.0;\ngl_FragColor = vec4(uFlag, hi / 255.0, lo / 255.0, 1.0);\n}',
  });
  const MG = maskMat(1), MO = maskMat(0);
  const cls = new WeakMap();
  const classify = (o) => {       // 0 other (paving, buildings ...), 1 grass, 2 left out (trees, moving things, glow)
    let c = cls.get(o); if (c !== undefined) return c;
    const m = Array.isArray(o.material) ? o.material[0] : o.material, mn = (m && m.name) || '', on = o.name || '';
    if (o.isInstancedMesh || o.isSkinnedMesh || o.isPoints || o.isLine || o.isSprite || !m) c = 2;
    else if (/^(foliage_|tree_trunk|bark_)/.test(mn) || /(^|_)(trees?|foliage|shrubs?|canopy)(_|$)/i.test(on)) c = 2;
    else if (mn === 'terrain_game_grass' || mn === 'grass_glade' || (/lawn/i.test(on) && !/turf|field/i.test(on))) c = 1;
    else if (m.isMeshBasicMaterial) c = 2;
    else if ((m.transparent || m.depthWrite === false) && !/floor|litter|mulch|ivy|path|road|paint|mark/i.test(on + mn)) c = 2;
    else c = 0;
    cls.set(o, c); return c;
  };
  const blocks = new Map();
  const readBuf = new Uint8Array(RES * RES * 4);
  function bakeBlock(bx, bz) {
    const t0 = performance.now();
    const x0 = bx * BLOCK - MARGIN, zS = (bz + 1) * BLOCK + MARGIN, cx = x0 + SPAN / 2, cz = zS - SPAN / 2;
    maskCam.position.set(cx, 800, cz); maskCam.up.set(0, 0, -1); maskCam.lookAt(cx, 0, cz); maskCam.updateProjectionMatrix(); maskCam.updateMatrixWorld(true);
    const undo = [];
    const walk = (o) => {
      if (!o.visible || o === root) return;
      if (o.isMesh || o.isPoints || o.isLine || o.isSprite) {
        const c = classify(o);
        if (c === 2) { o.visible = false; undo.push(o, null); }
        else if (o.isMesh) {
          const prev = o.material; undo.push(o, prev);
          o.material = Array.isArray(prev) ? prev.map(() => (c ? MG : MO)) : (c ? MG : MO);
        }
      }
      const ch = o.children; for (let i = 0; i < ch.length; i++) walk(ch[i]);
    };
    walk(scene);
    const sv = { rt: renderer.getRenderTarget(), ac: renderer.autoClear, sa: renderer.shadowMap.autoUpdate, sn: renderer.shadowMap.needsUpdate, bg: scene.background, fog: scene.fog, cc: renderer.getClearColor(new THREE.Color()), ca: renderer.getClearAlpha(), pr: renderer.getPixelRatio() };
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; scene.background = null; scene.fog = null;
    renderer.setRenderTarget(maskRT); renderer.setClearColor(0x000000, 1); renderer.autoClear = true; renderer.clear();
    renderer.render(scene, maskCam);
    renderer.readRenderTargetPixels(maskRT, 0, 0, RES, RES, readBuf);
    renderer.setRenderTarget(sv.rt); renderer.setClearColor(sv.cc, sv.ca); renderer.autoClear = sv.ac;
    renderer.shadowMap.autoUpdate = sv.sa; renderer.shadowMap.needsUpdate = sv.sn; scene.background = sv.bg; scene.fog = sv.fog;
    for (let i = 0; i < undo.length; i += 2) { const o = undo[i], m = undo[i + 1]; if (m === null) o.visible = true; else o.material = m; }
    const mask = new Uint8Array(RES * RES), hts = new Uint16Array(HRES * HRES);
    for (let i = 0, n = RES * RES; i < n; i++) mask[i] = readBuf[4 * i] > 127 ? 1 : 0;
    for (let r = 0; r < HRES; r++) for (let c = 0; c < HRES; c++) {
      for (let k = 0; k < 4; k++) {
        const i = (2 * r + (k >> 1)) * RES + 2 * c + (k & 1);
        if (mask[i]) { hts[r * HRES + c] = readBuf[4 * i + 1] * 256 + readBuf[4 * i + 2]; break; }
      }
    }
    const b = { x0, zS, mask, hts, ms: performance.now() - t0 };
    blocks.set(bx + ',' + bz, b); return b;
  }
  const blockOf = (x, z) => blocks.get(Math.floor(x / BLOCK) + ',' + Math.floor(z / BLOCK));
  const maskIdx = (b, x, z) => { const c = Math.floor((x - b.x0) / PX), r = Math.floor((b.zS - z) / PX); return (c < 0 || r < 0 || c >= RES || r >= RES) ? -1 : r * RES + c; };
  const isGrassPx = (b, x, z) => { const i = maskIdx(b, x, z); return i >= 0 && b.mask[i] === 1; };
  const lawnAt = (b, x, z, e) => isGrassPx(b, x, z) && isGrassPx(b, x + e, z) && isGrassPx(b, x - e, z) && isGrassPx(b, x, z + e) && isGrassPx(b, x, z - e);
  function heightAt(b, x, z) {
    const c = Math.floor(x - b.x0), r = Math.floor(b.zS - z);
    for (let d = 0; d < 2; d++) for (let dr = -d; dr <= d; dr++) for (let dc = -d; dc <= d; dc++) {
      const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= HRES || cc >= HRES) continue;
      const v = b.hts[rr * HRES + cc]; if (v) return v / 100 - 50;
    }
    return NaN;
  }
  function edgeDist(b, x, z) {
    for (const r of [0.9, 1.7, 2.6]) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (!isGrassPx(b, x + Math.cos(a) * r, z + Math.sin(a) * r)) return r; }
    return 9;
  }
  const park = (x, z) => {
    for (let p = 0; p < PARKS.length; p++) {
      const P = PARKS[p]; if (x < P.bb[0] || x > P.bb[2] || z < P.bb[1] || z > P.bb[3]) continue;
      const poly = P.poly; let inside = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
        if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  };
  PARKS.forEach((P) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const [x, z] of P.poly) { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); } P.bb = [a, b, c, d]; });

  // ------------------------------------------------------------------------------------------------ tile generation
  const trunkGrid = new Map();
  for (let i = 0; i < TRUNKS.length; i += 2) { const k = Math.floor(TRUNKS[i] / TS) + ',' + Math.floor(TRUNKS[i + 1] / TS); (trunkGrid.get(k) || trunkGrid.set(k, []).get(k)).push(TRUNKS[i], TRUNKS[i + 1]); }
  const GRASS_BASE = base, TINTS = {
    lush: new THREE.Color().setRGB(base[0] * 1.05, base[1] * 1.12, base[2] * 0.95), dry: new THREE.Color().setRGB(base[0] * 1.22, base[1] * 1.08, base[2] * 0.95),
    weed: new THREE.Color(0xb9a65c),
  };
  const FLOWER = [[0xf6f4ec, 0xf6f4ec, 0xf3e27a], [0xf2cf1f, 0xf2cf1f, 0xffffff], [0x8d62d6, 0x8d62d6, 0xd9c2f5], [0xea7ca8, 0xf6f4ec, 0xea7ca8], [0x6f86e6, 0xf6f4ec, 0x6f86e6], [0xf4f1e6, 0xf2cf1f, 0xf4f1e6]].map((a) => a.map(lin));
  const SHRUB = [0x3f6a2c, 0x4b7432, 0x35592a, 0x5d7a35, 0x6a7f3a, 0x2f5530].map(lin);
  const CAP = [0xc83a2c, 0xc83a2c, 0xd98a3a, 0xe9dcc0, 0x8a5a3c, 0xb85f2a].map(lin);
  const S = { grass: new Float32Array(4200 * STRIDE), flower: new Float32Array(1200 * STRIDE), clover: new Float32Array(1500 * STRIDE), shrub: new Float32Array(300 * STRIDE), mush: new Float32Array(200 * STRIDE) };
  const put = (buf, n, x, y, z, yaw, sx, sy, sway, c) => {
    const o = n * STRIDE; buf[o] = x; buf[o + 1] = y; buf[o + 2] = z; buf[o + 3] = yaw; buf[o + 4] = sx; buf[o + 5] = sy; buf[o + 6] = sway; buf[o + 7] = 0; buf[o + 8] = c.r; buf[o + 9] = c.g; buf[o + 10] = c.b;
  };
  const tmpC = new THREE.Color();
  function genTile(tx, tz, lod) {
    const b = blockOf(tx * TS + TS / 2, tz * TS + TS / 2); if (!b) return null;
    const X0 = tx * TS, Z0 = tz * TS, out = {};
    const slopeOk = (x, z, h) => { const h2 = heightAt(b, x + 1.5, z), h3 = heightAt(b, x, z + 1.5); return !(Math.abs(h2 - h) > 1.5 || Math.abs(h3 - h) > 1.5); };
    // -- grass tufts
    let grassK = 0;
    {
      const r = rng(hash2(tx, tz, 1 + lod * 7)), cs = lod ? Q.cell1 : Q.cell0, n = Math.ceil(TS / cs), buf = S.grass, cap = buf.length / STRIDE;
      let k = 0; const sc = lod ? 1.7 : 1, hsc = lod ? 1.35 : 1;
      for (let i = 0; i < n && k < cap; i++) for (let j = 0; j < n && k < cap; j++) {
        const x = X0 + (i + r()) * cs, z = Z0 + (j + r()) * cs, rs = r(), ry = r(), rt = r();
        if (!lawnAt(b, x, z, 0.3)) continue;
        const h = heightAt(b, x, z); if (h !== h) continue;
        const pk = park(x, z), nz = vnoise(x * 0.09, z * 0.09), nz2 = vnoise(x * 0.4 + 9, z * 0.4);
        const hs = (0.75 + rs * 0.7) * hsc * (pk ? 0.85 : 1) * (0.8 + nz * 0.55);
        tmpC.copy(TINTS.lush).lerp(TINTS.dry, Math.max(0, Math.min(1, (nz - 0.35) * 1.6)));
        const v = 0.86 + rt * 0.26 + (nz2 - 0.5) * 0.12; tmpC.multiplyScalar(v);
        put(buf, k++, x, h - 0.025, z, ry * 6.283, (0.8 + rs * 0.5) * sc, hs, 0.6 + rt * 0.8, tmpC);
      }
      grassK = k;
    }
    // -- flowers, clover, shrubs, mushrooms: independent of the LOD (same stream), so far and near tiles agree
    const r2 = rng(hash2(tx, tz, 99));
    const centre = (X0 + TS / 2) | 0, parkTile = park(X0 + TS / 2, Z0 + TS / 2);
    const nFl = (parkTile ? 0.1 : 0.55) * Q.patches, fb = S.flower; let fk = 0;
    for (let p = 0; p < 3; p++) {
      const pr0 = r2(), cx = X0 + r2() * TS, cz = Z0 + r2() * TS, rad = 0.7 + r2() * 1.7, cnt = 7 + Math.floor(r2() * 22), pal = FLOWER[Math.floor(r2() * FLOWER.length)];
      if (pr0 > nFl / 3) continue;
      if (!lawnAt(b, cx, cz, 0.5)) continue;
      for (let i = 0; i < cnt && fk < 1100; i++) {
        const a = r2() * 6.283, d = Math.sqrt(r2()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, rr = r2(), r3 = r2();
        if (!lawnAt(b, x, z, 0.25)) continue;
        const h = heightAt(b, x, z); if (h !== h) continue;
        const col = rr < 0.7 ? pal[0] : (rr < 0.88 ? pal[1] : pal[2]); const s = 0.8 + r3 * 0.6;
        put(fb, fk++, x, h - 0.01, z, r3 * 6.283, s, 0.8 + r3 * 0.7, 0.8, col);
      }
    }
    out.flower = fb.slice(0, fk * STRIDE);
    if (!parkTile) {
      // clover patches
      const cb = S.clover; let ck = 0;
      for (let p = 0; p < 2; p++) {
        if (r2() > 0.4 * Q.patches) { r2(); r2(); r2(); r2(); continue; }
        const cx = X0 + r2() * TS, cz = Z0 + r2() * TS, rad = 1.2 + r2() * 2.2, cnt = 22 + Math.floor(r2() * 40);
        if (!lawnAt(b, cx, cz, 0.5)) continue;
        for (let i = 0; i < cnt && ck < 1400; i++) {
          const a = r2() * 6.283, d = Math.sqrt(r2()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d, rr = r2();
          if (!lawnAt(b, x, z, 0.2)) continue;
          const h = heightAt(b, x, z); if (h !== h) continue;
          tmpC.setRGB(base[0] * 0.62, base[1] * 1.12, base[2] * 0.5).multiplyScalar(0.85 + rr * 0.35);
          put(cb, ck++, x, h - 0.01, z, rr * 6.283, 0.9 + rr * 0.9, 1, 0, tmpC);
          if (rr > 0.9 && fk < 1150) put(fb, fk++, x, h - 0.01, z, rr * 40, 0.45, 0.35, 0.5, FLOWER[0][0]);
        }
      }
      out.clover = cb.slice(0, ck * STRIDE); out.flower = fb.slice(0, fk * STRIDE);
      // shrubs and weeds along the edges of the lawn, rarely out in the open
      const sb = S.shrub; let sk = 0; const gb = S.grass;
      for (let i = 0; i < 14; i++) {
        const x = X0 + r2() * TS, z = Z0 + r2() * TS, pr = r2(), pc = r2(), ps = r2(), pw = r2();
        if (!lawnAt(b, x, z, 0.6)) continue;
        const ed = edgeDist(b, x, z), prob = ed < 3 ? 0.3 : 0.012;
        if (pr > prob * Q.patches) continue;
        const h = heightAt(b, x, z); if (h !== h || !slopeOk(x, z, h)) continue;
        if (pw < 0.4) {        // weed: a big dry tuft
          tmpC.copy(TINTS.weed).multiplyScalar(0.8 + pc * 0.5);
          if (grassK < gb.length / STRIDE - 1) put(gb, grassK++, x + 0.2, h - 0.025, z + 0.1, pc * 40, 2.4 + ps, 2.2 + ps * 1.2, 1.2, tmpC);
          continue;
        }
        if (sk < 280) {
          const sc = 0.45 + ps * 0.7;
          put(sb, sk++, x, h - 0.03, z, pc * 6.283, sc * (0.9 + pw * 0.5), sc * (0.55 + pw * 0.5), 0, SHRUB[Math.floor(pc * SHRUB.length) % SHRUB.length]);
        }
      }
      out.shrub = sb.slice(0, sk * STRIDE);
      // mushrooms by the trunks (rare)
      const mb = S.mush; let mk = 0;
      const tr = trunkGrid.get(tx + ',' + tz);
      if (tr) for (let i = 0; i < tr.length; i += 2) {
        const tx0 = tr[i], tz0 = tr[i + 1], hh = hash2(Math.round(tx0 * 10), Math.round(tz0 * 10), 5) / 4294967296;
        if (hh > 0.11 * Q.patches) continue;
        const rm = rng(hash2(Math.round(tx0 * 10), Math.round(tz0 * 10), 6)), cnt = 3 + Math.floor(rm() * 6), cap = CAP[Math.floor(rm() * CAP.length)];
        for (let m = 0; m < cnt && mk < 190; m++) {
          const a = rm() * 6.283, d = 0.6 + rm() * 1.7, x = tx0 + Math.cos(a) * d, z = tz0 + Math.sin(a) * d, s = 0.6 + rm() * 0.9;
          if (!lawnAt(b, x, z, 0.15)) continue;
          const h = heightAt(b, x, z); if (h !== h) continue;
          put(mb, mk++, x, h - 0.005, z, rm() * 6.283, s * 1.5, s * (1.2 + rm() * 0.5), 0, rm() < 0.8 ? cap : CAP[Math.floor(rm() * CAP.length)]);
        }
      }
      out.mush = mb.slice(0, mk * STRIDE);
    } else { out.clover = S.clover.slice(0, 0); out.shrub = S.shrub.slice(0, 0); out.mush = S.mush.slice(0, 0); }
    out.grass = S.grass.slice(0, grassK * STRIDE);
    return out;
  }

  // ------------------------------------------------------------------------------------------------ tile manager
  const tiles = new Map();       // key -> { out, used }
  let lastEval = new THREE.Vector3(1e9, 0, 1e9), desired = [], queue = [], dirty = false, active = false, started = performance.now(), lastNow = 0, lastAsm = 0;
  const key = (tx, tz, lod) => tx + ',' + tz + ',' + lod;
  function evaluate(cx, cz) {
    lastEval.set(cx, 0, cz); desired = [];
    const R = Q.rMax, t0x = Math.floor((cx - R) / TS), t1x = Math.floor((cx + R) / TS), t0z = Math.floor((cz - R) / TS), t1z = Math.floor((cz + R) / TS);
    for (let tx = t0x; tx <= t1x; tx++) for (let tz = t0z; tz <= t1z; tz++) {
      const d = Math.hypot((tx + 0.5) * TS - cx, (tz + 0.5) * TS - cz); if (d > R) continue;
      desired.push({ tx, tz, lod: d < Q.lod0 ? 0 : 1, d });
    }
    desired.sort((a, b) => a.d - b.d);
    queue = desired.filter((t) => !tiles.has(key(t.tx, t.tz, t.lod)));
    dirty = true;
  }
  function assemble() {
    const cnt = { grass: 0, flower: 0, clover: 0, shrub: 0, mush: 0 }, seen = new Set();
    for (const t of desired) {
      const rec = tiles.get(key(t.tx, t.tz, t.lod)) || tiles.get(key(t.tx, t.tz, 1 - t.lod)); if (!rec) continue;
      rec.used = performance.now(); seen.add(rec);
      for (const k in cnt) { const src = rec.out[k]; if (!src || !src.length) continue; const l = L[k], n = src.length / STRIDE; if (cnt[k] + n > l.cap) continue; l.arr.set(src, cnt[k] * STRIDE); cnt[k] += n; }
    }
    for (const k in cnt) { const l = L[k]; l.count = cnt[k]; l.geo.instanceCount = cnt[k]; l.ib.clearUpdateRanges(); l.ib.addUpdateRange(0, cnt[k] * STRIDE); l.ib.needsUpdate = true; l.mesh.visible = active && cnt[k] > 0; }
    if (tiles.size > 260) { const list = [...tiles.entries()].sort((a, b) => a[1].used - b[1].used); for (let i = 0; i < list.length - 200; i++) tiles.delete(list[i][0]); }
    dirty = false;
  }
  function setActive(on) { if (active === on) return; active = on; for (const k in L) L[k].mesh.visible = on && L[k].count > 0; if (on) dirty = true; }
  const frames = []; let lowSince = 0;
  const api = {
    info: () => ({ level: qi, active, tiles: tiles.size, blocks: [...blocks.entries()].map(([k, b]) => k + ':' + Math.round(b.ms) + 'ms'), counts: Object.fromEntries(Object.entries(L).map(([k, l]) => [k, l.count])) }),
    setLevel(i) {   // 0 high, 1 low, 2 off
      if (i >= 2) { qi = 2; setActive(false); root.visible = false; return; }
      qi = i; Q = QUALITY[i]; root.visible = true; tiles.clear(); lastEval.set(1e9, 0, 1e9); queue = []; desired = [];
      for (const k of ['grass', 'flower', 'clover', 'shrub', 'mush']) { const f = L[k].mat; }
    },
    genTile, tiles, trunks: TRUNKS, park, blocks, bakeBlock, maskInfo: (x, z) => { const b = blockOf(x, z); return b ? { grass: isGrassPx(b, x, z), h: heightAt(b, x, z) } : null; },
    mask: (bx, bz) => blocks.get(bx + ',' + bz) || null, RES, BLOCK, PX, MARGIN, L, root,
    update(dt, now) {
      if (qi >= 2) return;
      U.uTime.value = now * 0.001; U.uCam.value.copy(camera.position);
      const cx = camera.position.x, cz = camera.position.z;
      const bx = Math.floor(cx / BLOCK), bz = Math.floor(cz / BLOCK);
      let b = blocks.get(bx + ',' + bz);
      if (!b && camera.position.y < 260) { b = bakeBlock(bx, bz); }
      if (!b) { setActive(false); return; }
      const h = heightAt(b, cx, cz), camH = camera.position.y - (h === h ? h : camera.position.y - 2);
      // neighbouring blocks when we are near an edge (one bake per frame, never while flying high)
      if (camH < 90) {
        const fx = cx - bx * BLOCK, fz = cz - bz * BLOCK, ex = fx < Q.rMax ? -1 : fx > BLOCK - Q.rMax ? 1 : 0, ez = fz < Q.rMax ? -1 : fz > BLOCK - Q.rMax ? 1 : 0;
        for (const [dx, dz] of [[ex, 0], [0, ez], [ex, ez]]) if ((dx || dz) && !blocks.has((bx + dx) + ',' + (bz + dz))) { bakeBlock(bx + dx, bz + dz); break; }
      }
      const fadeTop = Q.fade[1] + 6;
      const on = camH < Math.min(90, fadeTop + 25);
      setActive(on);
      if (!on) return;
      if (Math.hypot(cx - lastEval.x, cz - lastEval.z) > 3.5) evaluate(cx, cz);
      let spent = 0; const t0 = performance.now();
      while (queue.length && spent < 2.5) {
        const t = queue.shift(), k = key(t.tx, t.tz, t.lod);
        if (!tiles.has(k)) { const out = genTile(t.tx, t.tz, t.lod); if (out) { tiles.set(k, { out, used: now }); dirty = true; } }
        spent = performance.now() - t0;
      }
      if (dirty && now - lastAsm > 120) { assemble(); lastAsm = now; }
      // automatic quality: if the frame rate stays very low while the lawn is on, step down (never up)
      if (!force && lastNow && !document.hidden && now - started > 20000) {
        const ft = now - lastNow;
        if (ft < 250) { frames.push(ft); if (frames.length > 180) frames.shift(); }
        if (frames.length >= 120) {
          const avg = frames.reduce((a, c) => a + c, 0) / frames.length;
          if (avg > 52 && now - lowSince > 6000) { lowSince = now; frames.length = 0; api.setLevel(qi + 1); console.log('[lawnlife] low frame rate: level', qi); }
        }
      }
      lastNow = now;
    },
  };
  // compile the programs ahead of time (parallel), so the first visit of a lawn does not hitch
  try { for (const k in L) { L[k].mesh.visible = true; } renderer.compileAsync(root, camera, scene).catch(() => {}).then(() => { for (const k in L) L[k].mesh.visible = false; }); } catch (e) { for (const k in L) L[k].mesh.visible = false; }
  window.__LAWN__ = api;
  return api;
}
