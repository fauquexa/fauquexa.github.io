// Airbus A220-100 (Bombardier CS100) HB-JBA of Swiss. Geometry and paint: tools/aircraft/a220.py, a220_air.py, a220_livery.py; sources and guesses: a220.md.
import { loadAirliner, efis } from './airliner.js?v=c1227j';
import { hinge, follow, clamp } from './acmat.js?v=c1227j';
import { A220_FLIGHT } from './a220_flight.js?v=c1227j';
export const LIVERIES = { 'Swiss HB-JBA "Kanton Zürich"': 'swiss' }, VARIANTS = Object.keys(LIVERIES);
/** the display set of the MD-11 with an engine page for two engines */
const pages = () => { const t = efis(), g = t.image.getContext('2d'), T = (s, x, y, c = '#e8f0f4', f = 22) => { g.fillStyle = c; g.font = `600 ${f}px sans-serif`; g.fillText(s, x, y); }; g.save(); g.translate(0, 512); g.fillStyle = '#030405'; g.fillRect(4, 4, 504, 504);
  [['N1', '84.6', 74], ['EGT', '612', 58]].forEach(([n, v, r], j) => { for (let k = 0; k < 2; k++) { const x = 110 + k * 180, y = 100 + j * 170; g.lineWidth = 9; g.strokeStyle = '#d8dde0'; g.beginPath(); g.arc(x, y, r, 2.4, 6.4); g.stroke(); g.strokeStyle = '#4fe37a'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + r * Math.cos(5.4 - j * .3), y + r * Math.sin(5.4 - j * .3)); g.stroke(); T(v, x - 8, y + 34, '#fff', 26); } T(n, 182, 110 + j * 170, '#6cf', 20); });
  T('N2  91.2    91.0', 60, 392, '#fff'); T('FF  1150    1160', 60, 424, '#fff'); T('OIL  88      87', 60, 456, '#fff'); g.strokeStyle = '#59626c'; g.lineWidth = 3; g.strokeRect(384, 24, 112, 300); T('CLB', 416, 60, '#4fe37a'); T('GEAR UP', 392, 110, '#fff', 20); T('FLAP 0', 396, 150, '#fff', 20); T('FUEL 6.4', 392, 200, '#fff', 20); T('CAB 5200', 392, 250, '#fff', 19); g.restore(); t.needsUpdate = true; return t; };
export async function load(o) {
  const ac = await loadAirliner({
    id: 'a220', v: '3', flight: A220_FLIGHT, liveries: LIVERIES, pages, radius: 25, centre: [0, .8, 1.5], lod: { mid: 150, far: 850, inside: 50 },
    gear: { legs: [['gearL', .10, .88], ['gearR', .14, .92], ['legDoorL', .10, .88], ['legDoorR', .14, .92], ['noseGear', .08, .84]], doors: ['noseDoorFL', 'noseDoorFR'], stay: ['noseDoorRL', 'noseDoorRR'] },
  }, o);
  // the main wheels have no doors: retracted they stay in sight and close the round wells
  const up = ac.update, N = ac.nodes, st = { p: 0, r: 0 }, q = {};
  ac.update = (a = {}) => { up(a); for (const k of ['gearL', 'gearR']) { N[k].visible = true; const m = (a.gearT ?? 0) < .11 ? 0 : 1; for (const c of N[k].children) if (c.isMesh) c.layers.mask = m; } const dt = a.dt ?? 1 / 60; for (const [k, v] of [['p', a.pitch || 0], ['r', a.roll || 0]]) st[k] = dt > 0 ? follow(st[k], clamp(v, -1, 1), dt, .16) : v; for (const k of ['stickL', 'stickR']) if (N[k]) { hinge(N[k], st.p * .22); q[k] ??= N[k].rotation.z; N[k].rotation.z = -st.r * .22; } };
  return ac;
}
