// Outfits for the themes. Each entry returns [group, slot]; slots: hat, neck, eyes. The cats and Rigby share them, cats3d.js puts them in the right place.
export function outfits(THREE, M, mesh) {
  const G = () => new THREE.Group(), cyl = (a, b, h, n = 12) => new THREE.CylinderGeometry(a, b, h, n), ball = (r) => new THREE.IcosahedronGeometry(r, 1), box = (x, y, z) => new THREE.BoxGeometry(x, y, z);
  const gold = 0xf2c33d, white = 0xffffff;
  const flowers = (colors, mid = 0xf7c23f, n = 9) => () => {
    const g = G(), ring = mesh(new THREE.TorusGeometry(0.047, 0.006, 5, 18), M(0x5c9a55), 0, 0.004, 0, g); ring.rotation.x = Math.PI / 2;
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, f = G(); f.position.set(Math.sin(a) * 0.051, 0.01, Math.cos(a) * 0.051); f.rotation.set(-0.25, a, 0, "YXZ"); g.add(f); const s = i % 2 ? 0.85 : 1.1; f.scale.setScalar(s);
      for (let k = 0; k < 5; k++) { const b = k / 5 * Math.PI * 2; mesh(new THREE.SphereGeometry(1, 6, 5), M(colors[i % colors.length]), Math.sin(b) * 0.009, Math.cos(b) * 0.009, 0, f).scale.set(0.0075, 0.0075, 0.004); }
      mesh(ball(0.0055), M(mid), 0, 0, 0.003, f);
    } return [g, "hat"];
  };
  const tall = (hat, band, buckle, stripes) => () => {   // a top hat
    const g = G(); mesh(cyl(0.068, 0.07, 0.007, 16), M(hat), 0, 0.004, 0, g);
    if (stripes) for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, s = mesh(box(0.0235, 0.066, 0.006), M(i % 2 ? white : 0xd8324a), Math.sin(a) * 0.041, 0.04, Math.cos(a) * 0.041, g); s.rotation.y = a; }
    mesh(cyl(stripes ? 0.041 : 0.044, 0.041, 0.07, 12), M(stripes ? white : hat), 0, 0.04, 0, g); mesh(cyl(0.0465, 0.0465, 0.018, 12), M(band), 0, 0.016, 0, g);
    if (buckle) { mesh(box(0.022, 0.019, 0.004), M(gold), 0, 0.016, 0.047, g); mesh(box(0.012, 0.01, 0.005), M(band), 0, 0.016, 0.048, g); }
    if (stripes) for (let i = 0; i < 5; i++) mesh(ball(0.0045), M(white), Math.sin((i - 2) * 0.5) * 0.047, 0.016, Math.cos((i - 2) * 0.5) * 0.047, g);
    return [g, "hat"];
  };
  const bandana = (color, draw) => () => {   // a neckerchief with something on it
    const g = G(), tri = mesh(cyl(0.001, 0.062, 0.078, 4), M(color), 0, -0.03, 0, g); tri.rotation.set(Math.PI, 0, 0); tri.scale.z = 0.3;
    const roll = mesh(cyl(0.012, 0.012, 0.13, 7), M(color), 0, 0.012, -0.004, g); roll.rotation.z = Math.PI / 2; draw?.(g); return [g, "neck"];
  };
  const patch = (g, color, x, y, w, h, z = 0.018) => mesh(box(w, h, 0.01), M(color), x, y, z, g);
  const heart = (g, color, y, s, z) => { for (const k of [-1, 1]) mesh(new THREE.SphereGeometry(1, 8, 6), M(color), k * 0.48 * s, y + 0.25 * s, z, g).scale.set(0.62 * s, 0.62 * s, 0.22 * s); const p = mesh(new THREE.ConeGeometry(1, 1.5, 4), M(color), 0, y - 0.45 * s, z, g); p.rotation.set(Math.PI, 0, 0); p.scale.set(1.02 * s, 0.95 * s, 0.2 * s); };
  return {
    // hats
    spring: flowers([0xf49ab4, 0xffffff, 0xb99be6, 0xf7d35a]), palms: flowers([0xfff6e0, 0xf2643d, 0xf7c23f]), maien: flowers([0xffffff, 0xf49ab4, 0x7fa8e6]), marigold: flowers([0xf28c1c, 0xf7a823], 0xc9581a, 11), alp: flowers([0xe4475f, 0xf7c23f, 0xffffff, 0x9a6fd0], 0xf7c23f, 11),
    clover: tall(0x2f8f4e, 0x1d3a2a, true), sam: tall(0x2f4f9e, 0x2f4f9e, false, true),
    jester() {
      const g = G(), c = [0xe4475f, 0xf7c23f, 0x4f86c6]; mesh(cyl(0.047, 0.05, 0.016, 12), M(0x7a4fb0), 0, 0.006, 0, g); mesh(ball(0.04), M(0x7a4fb0), 0, 0.022, 0, g);
      for (let i = 0; i < 3; i++) { const a = [-1.57, 0, 1.57][i], h = G(); h.rotation.order = "YXZ"; h.rotation.y = a; g.add(h); const p = mesh(new THREE.ConeGeometry(0.026, 0.066, 7), M(c[i]), 0, 0.055, 0.03, h); p.rotation.x = 0.75; const q = mesh(new THREE.ConeGeometry(0.012, 0.03, 6), M(c[i]), 0, 0.068, 0.062, h); q.rotation.x = 2; mesh(ball(0.009), M(gold), 0, 0.058, 0.08, h); } return [g, "hat"];
    },
    tamal() {   // unwrapped at the top, the corn husk folded down like petals
      const g = G(), husk = M(0xdcc77c), dark = M(0xb9a052), dough = M(0xfff0b8); mesh(cyl(0.03, 0.034, 0.05, 8), husk, 0, 0.022, 0, g); mesh(cyl(0.0355, 0.0355, 0.007, 8), M(0x4f8a45), 0, 0.02, 0, g);
      const d = mesh(new THREE.SphereGeometry(1, 9, 7), dough, 0, 0.062, 0, g); d.scale.set(0.027, 0.036, 0.024); mesh(ball(0.009), M(0xc8402f), 0.004, 0.088, 0.012, g).scale.y = 0.6; mesh(ball(0.006), M(0x4f8a45), -0.01, 0.084, 0.014, g);
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, l = mesh(new THREE.ConeGeometry(0.02, 0.056, 4), i % 2 ? husk : dark, Math.sin(a) * 0.052, 0.04, Math.cos(a) * 0.052, g); l.rotation.set(1.95, a, 0, "YXZ"); l.scale.z = 0.25; } return [g, "hat"];
    },
    boogg() {   // a small snowman, like the Böögg on its bonfire
      const g = G(), w = M(white), k = M(0x26222a); mesh(ball(0.036), w, 0, 0.026, 0, g); mesh(ball(0.026), w, 0, 0.074, 0, g); mesh(cyl(0.03, 0.03, 0.004), k, 0, 0.095, 0, g); mesh(cyl(0.018, 0.019, 0.026), k, 0, 0.109, 0, g);
      for (const s of [-1, 1]) mesh(ball(0.004), k, s * 0.009, 0.079, 0.024, g); const n = mesh(new THREE.ConeGeometry(0.005, 0.022, 6), M(0xf08a24), 0, 0.072, 0.034, g); n.rotation.x = Math.PI / 2; for (const y of [0.018, 0.034]) mesh(ball(0.004), k, 0, y, 0.036, g); return [g, "hat"];
    },
    propeller() {
      const g = G(), c = [0xe4475f, 0xf7c23f, 0x4f86c6, 0x5fae6b]; for (let i = 0; i < 4; i++) mesh(new THREE.SphereGeometry(0.05, 5, 5, i * Math.PI / 2, Math.PI / 2, 0, Math.PI / 2), M(c[i]), 0, 0, 0, g); mesh(cyl(0.003, 0.003, 0.02, 6), M(0x555555), 0, 0.058, 0, g);
      const p = G(); p.position.y = 0.068; g.add(p); for (const s of [-1, 1]) { const b = mesh(box(0.042, 0.004, 0.016), M(s > 0 ? 0xe4475f : 0xf7c23f), s * 0.023, 0, 0, p); b.rotation.x = s * 0.4; } g.userData.spin = p; return [g, "hat"];
    },
    sombrero() {
      const g = G(), straw = M(0xeac56f), red = M(0xd8324a); mesh(cyl(0.085, 0.07, 0.01, 18), straw, 0, 0.006, 0, g); const rim = mesh(new THREE.TorusGeometry(0.086, 0.007, 5, 20), red, 0, 0.013, 0, g); rim.rotation.x = Math.PI / 2;
      mesh(cyl(0.02, 0.043, 0.062, 12), straw, 0, 0.041, 0, g); mesh(cyl(0.041, 0.0445, 0.012, 12), M(0x2f8f4e), 0, 0.018, 0, g); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; mesh(ball(0.0055), M(i % 2 ? white : 0x2f8f4e), Math.sin(a) * 0.066, 0.014, Math.cos(a) * 0.066, g); } return [g, "hat"];
    },
    straw() {
      const g = G(), s = M(0xf0d283); mesh(cyl(0.078, 0.08, 0.007, 16), s, 0, 0.004, 0, g); mesh(cyl(0.037, 0.043, 0.042, 12), s, 0, 0.026, 0, g); mesh(cyl(0.043, 0.0455, 0.013, 12), M(0x3f9fc0), 0, 0.014, 0, g); return [g, "hat"];
    },
    lantern() {   // Bachfischet: a paper lantern that glows
      const g = G(), glow = new THREE.MeshBasicMaterial({ color: 0xffc85a }), red = M(0xd9573a); mesh(cyl(0.024, 0.024, 0.008), red, 0, 0.004, 0, g); mesh(new THREE.SphereGeometry(0.036, 10, 7), glow, 0, 0.038, 0, g).scale.y = 0.95;
      for (const y of [0.022, 0.038, 0.054]) { const r = mesh(new THREE.TorusGeometry(y === 0.038 ? 0.0365 : 0.0325, 0.002, 4, 18), red, 0, y, 0, g); r.rotation.x = Math.PI / 2; } mesh(cyl(0.016, 0.02, 0.009), red, 0, 0.074, 0, g); const h = mesh(new THREE.TorusGeometry(0.013, 0.002, 4, 10, Math.PI), M(0x5b4632), 0, 0.078, 0, g); return [g, "hat"];
    },
    carrot() {
      const g = G(), o = M(0xf0812a); const c = mesh(new THREE.ConeGeometry(0.027, 0.1, 9), o, 0, 0.03, 0, g); c.rotation.z = Math.PI + 0.25; for (let i = 0; i < 6; i++) { const l = mesh(new THREE.ConeGeometry(0.007, 0.055, 5), M(i % 2 ? 0x4f9a45 : 0x6fbb5b), -0.013 + Math.sin(i * 1.05) * 0.011, 0.1, Math.cos(i * 1.05) * 0.011, g); l.rotation.set(Math.cos(i * 1.05) * 0.4, 0, -Math.sin(i * 1.05) * 0.4 + 0.2); } return [g, "hat"];
    },
    pupusa() {   // a pupusa with curtido on top
      const top = G(), g = G(); top.add(g); g.position.set(0, 0.04, 0); g.rotation.x = 0.95; mesh(cyl(0.056, 0.056, 0.012, 14), M(0xe8c27a), 0, 0.006, 0, g); for (let i = 0; i < 6; i++) mesh(cyl(0.009, 0.009, 0.0135, 6), M(0xb97a35), Math.sin(i * 2.4) * 0.036, 0.006, Math.cos(i * 2.4) * 0.036, g);
      for (let i = 0; i < 16; i++) { const s = mesh(box(0.024, 0.004, 0.005), M([0xf3f0d2, 0xdfe9b4, 0xf08a3c, 0xb8538f][i % 4]), Math.sin(i * 2.4) * 0.018, 0.014 + (i % 5) * 0.003, Math.cos(i * 2.4) * 0.018, g); s.rotation.set((i % 3 - 1) * 0.4, i * 1.3, 0); } return [top, "hat"];
    },
    mitre() {   // Samichlaus
      const g = G(), r = M(0xc8283c), y = M(gold); mesh(cyl(0.046, 0.046, 0.014, 12), y, 0, 0.005, 0, g); for (const s of [-1, 1]) { const p = mesh(cyl(0.001, 0.054, 0.095, 4), r, 0, 0.055, s * 0.018, g); p.scale.z = 0.3; p.rotation.x = -s * 0.12; }
      mesh(box(0.007, 0.05, 0.006), y, 0, 0.045, 0.034, g); mesh(box(0.026, 0.007, 0.006), y, 0, 0.05, 0.034, g); return [g, "hat"];
    },
    gritti() {   // a Grittibänz, the bread man
      const g = G(), b = M(0xc98a45), k = M(0x3b2418); mesh(ball(0.02), b, 0, 0.082, 0, g); mesh(new THREE.SphereGeometry(1, 9, 7), b, 0, 0.047, 0, g).scale.set(0.024, 0.027, 0.015);
      for (const s of [-1, 1]) { const l = mesh(cyl(0.009, 0.011, 0.04, 7), b, s * 0.017, 0.016, 0, g); l.rotation.z = s * 0.45; const a = mesh(cyl(0.007, 0.008, 0.034, 7), b, s * 0.027, 0.055, 0, g); a.rotation.z = -s * 0.8; mesh(ball(0.003), k, s * 0.007, 0.086, 0.018, g); } for (const y of [0.04, 0.054]) mesh(ball(0.003), k, 0, y, 0.0155, g); return [g, "hat"];
    },
    donkey() {
      const g = G(), f = M(0x8d8791), p = M(0xe7b6b9), band = mesh(new THREE.TorusGeometry(0.052, 0.005, 5, 18, Math.PI), f, 0, -0.012, 0, g); band.scale.y = 0.5;
      for (const s of [-1, 1]) { const e = G(); e.position.set(s * 0.026, 0.01, 0); e.rotation.z = -s * 0.38; g.add(e); mesh(new THREE.SphereGeometry(1, 8, 7), f, 0, 0.045, 0, e).scale.set(0.017, 0.05, 0.01); mesh(new THREE.SphereGeometry(1, 8, 7), p, 0, 0.043, 0.006, e).scale.set(0.009, 0.036, 0.006); } return [g, "hat"];
    },
    pinata() {   // the star of Las Posadas, with its seven points
      const g = G(), c = [0xe4475f, 0xf7c23f, 0x4fb6a8, 0x8a5fd0, 0xf28c3c, 0x5fae6b, 0x4f86c6]; mesh(ball(0.026), M(0xf49ab4), 0, 0.05, 0, g);
      for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2, p = mesh(new THREE.ConeGeometry(0.013, 0.04, 6), M(c[i]), Math.sin(a) * 0.04, 0.05 + Math.cos(a) * 0.04, 0, g); p.rotation.z = -a; mesh(ball(0.0045), M(white), Math.sin(a) * 0.062, 0.05 + Math.cos(a) * 0.062, 0, g); } return [g, "hat"];
    },
    // around the neck
    salvador: bandana(0x2456b8, (g) => { patch(g, white, 0, -0.012, 0.075, 0.02); const t = mesh(new THREE.ConeGeometry(0.008, 0.013, 3), M(gold), 0, -0.012, 0.024, g); t.scale.z = 0.3; }),
    mexico: bandana(0x1f7a4d, (g) => { patch(g, 0x35b56f, -0.024, -0.004, 0.022, 0.03, 0.017); patch(g, white, 0, -0.004, 0.026, 0.03, 0.017); patch(g, 0xcf2b3f, 0.024, -0.004, 0.022, 0.03, 0.017); mesh(ball(0.007), M(0xa8743a), 0, -0.004, 0.023, g).scale.z = 0.4; }),
    papel: bandana(0xe0447f, (g) => { for (let i = 0; i < 4; i++) patch(g, [0xf7c23f, 0x4fb6a8, 0xffffff, 0xf28c3c][i], -0.033 + i * 0.022, 0.002, 0.016, 0.018, 0.017); mesh(ball(0.008), M(0xf7c23f), 0, -0.03, 0.02, g).scale.z = 0.4; }),
    stars: bandana(0x2f4f9e, (g) => { for (const [x, y] of [[-0.03, 0.002], [0, 0.002], [0.03, 0.002], [-0.014, -0.018], [0.014, -0.018], [0, -0.038]]) mesh(new THREE.OctahedronGeometry(0.0065, 0), M(white), x, y, 0.022, g).scale.z = 0.4; }),
    green: bandana(0x2f8f4e, (g) => { for (let i = 0; i < 3; i++) mesh(ball(0.008), M(0xc6efb0), Math.sin(i * 2.09) * 0.0085, -0.012 + Math.cos(i * 2.09) * 0.0085, 0.02, g).scale.z = 0.4; patch(g, 0xc6efb0, 0.002, -0.028, 0.003, 0.014); }),
    dots: bandana(0x7a4fb0, (g) => { for (const [x, y, c] of [[-0.03, 0.002, 0xf7c23f], [0, 0, 0xe4475f], [0.03, 0.002, 0x7fd0c0], [-0.014, -0.02, 0x7fd0c0], [0.014, -0.02, 0xf7c23f], [0, -0.04, 0xffffff]]) mesh(ball(0.006), M(c), x, y, 0.02, g).scale.z = 0.4; }),
    orange: bandana(0xf0812a, (g) => { for (const x of [-0.026, 0, 0.026]) patch(g, 0x4f9a45, x, -0.004, 0.006, 0.018); }),
    skull: bandana(0x3a2c55, (g) => { mesh(ball(0.014), M(white), 0, -0.006, 0.018, g).scale.z = 0.5; patch(g, white, 0, -0.02, 0.014, 0.01, 0.019); for (const s of [-1, 1]) mesh(ball(0.004), M(s > 0 ? 0xe0447f : 0x4fb6a8), s * 0.0055, -0.005, 0.026, g).scale.z = 0.4; }),
    heartcake() { const g = G(); heart(g, 0x8a4b25, -0.036, 0.03, 0.008); heart(g, 0xf49ab4, -0.036, 0.019, 0.0145); const r = mesh(cyl(0.007, 0.007, 0.12, 6), M(0xd8324a), 0, 0.01, -0.004, g); r.rotation.z = Math.PI / 2; for (const s of [-1, 1]) { const t = mesh(cyl(0.003, 0.003, 0.03, 5), M(0xd8324a), s * 0.012, -0.003, 0.004, g); t.rotation.z = -s * 0.5; } return [g, "neck"]; },   // a gingerbread heart from the Chilbi
    bell() { const g = G(), y = new THREE.MeshStandardMaterial({ color: 0xd9a63a, roughness: 0.35, metalness: 0.4, flatShading: true }); const roll = mesh(cyl(0.011, 0.011, 0.13, 7), M(0x7a4326), 0, 0.012, -0.004, g); roll.rotation.z = Math.PI / 2; for (const x of [-0.042, 0.042]) mesh(ball(0.008), M(0xe4475f), x, 0.012, 0.01, g); mesh(cyl(0.013, 0.027, 0.038, 10), y, 0, -0.018, 0.012, g); mesh(ball(0.008), M(0x4b2f20), 0, -0.04, 0.012, g); return [g, "neck"]; },
    tie() { const g = G(); for (const s of [-1, 1]) { const c = mesh(box(0.03, 0.013, 0.012), M(white), s * 0.018, 0.01, 0, g); c.rotation.z = s * 0.35; } mesh(cyl(0.011, 0.007, 0.014, 4), M(0x24508f), 0, 0, 0.008, g); const t = mesh(cyl(0.008, 0.017, 0.056, 4), M(0x2f66b5), 0, -0.034, 0.008, g); t.scale.z = 0.35; const e = mesh(new THREE.ConeGeometry(0.017, 0.015, 4), M(0x2f66b5), 0, -0.069, 0.008, g); e.rotation.x = Math.PI; e.scale.z = 0.35; for (const y of [-0.022, -0.045]) { const s = mesh(box(0.024, 0.005, 0.01), M(0xf7c23f), 0, y, 0.012, g); s.rotation.z = 0.45; } return [g, "neck"]; },
    // on the nose
    shades() { const g = G(), k = M(0x1c1a20), b = new THREE.MeshStandardMaterial({ color: 0x2b3f6b, roughness: 0.2, metalness: 0.3 }); for (const s of [-1, 1]) { const f = mesh(cyl(0.021, 0.021, 0.006, 14), M(0xf25c78), s * 0.031, 0, 0, g); f.rotation.x = Math.PI / 2; const l = mesh(cyl(0.0165, 0.0165, 0.008, 14), b, s * 0.031, 0, 0.001, g); l.rotation.x = Math.PI / 2; const a = mesh(box(0.004, 0.005, 0.06), k, s * 0.053, 0.003, -0.03, g); a.rotation.y = s * 0.1; } mesh(box(0.022, 0.005, 0.006), M(0xf25c78), 0, 0.004, 0, g); return [g, "eyes"]; },
  };
}
