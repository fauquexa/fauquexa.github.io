// Northrop F-5E Tiger II of the Swiss Air Force. Geometry + liveries: tools/aircraft/tiger.py, tiger_air.py, tiger_livery.py; common part: miljet.js. Interface: see index.js.
import { loadJet, panelTexture, hinge, clamp, sstep, deg, LR } from './miljet.js?v=c1226r';
import { TIGER_FLIGHT } from './tiger_flight.js?v=c1226r';
export const LIVERIES = { 'Patrouille Suisse J-3082': 'ps', 'Grey J-3052': 'grey' };
export const VARIANTS = Object.keys(LIVERIES);
/** faces of the dials; places as in tiger.py (DIALS), kinds after photographs of F-5E cockpits, numbers invented */
const panel = () => panelTexture(1320, 920, '#3d4346', ({ g, W, H, T, line, disc, dial, display, label, screw, seam, box }) => {
  const rose = ['N', '3', '6', 'E', '12', '15', 'S', '21', '24', 'W', '30', '33'];
  dial(.255, .285, .062, { labels: ['1', '2', '3', '4', '5', '6', '7'], a0: -150, a1: 150, n: 35, title: 'KNOTS', needles: [[-40, .84, 5]], body: (x, y, R) => { T('M .82', x, y - R * .30, R * .22); } });
  dial(.255, .520, .062, { labels: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'], a0: 0, a1: 324, n: 45, title: 'ALT', needles: [[128, .84, 5]], body: (x, y, R) => { g.fillStyle = '#000'; g.fillRect(x - R * .5, y - R * .42, R * .9, R * .28); T('14 350', x, y - R * .28, R * .24, '#f4f3e8'); } });
  dial(.110, .420, .045, { labels: ['0', '10', '20', '30'], a0: -120, a1: 120, n: 30, title: 'AOA', needles: [[-50, .8, 4]] }); dial(.110, .600, .045, { labels: ['-2', '0', '2', '4', '6', '8'], n: 30, title: 'G', needles: [[-84, .8, 4], [20, .6, 2, '#d23a22']] });
  dial(.500, .560, .078, { a0: -60, a1: 60, n: 12, body: (x, y, R) => { g.save(); g.translate(x, y); g.rotate(-.05); g.fillStyle = '#8fa3ad'; g.fillRect(-R, -R, 2 * R, R + 5); g.fillStyle = '#1d1a18'; g.fillRect(-R, 5, 2 * R, R); for (let i = -4; i < 5; i++) { const w = R * (i === 0 ? 1 : i % 2 ? .16 : .32); g.strokeStyle = i < 0 ? '#20262a' : '#efefe6'; g.lineWidth = i ? 2 : 3; g.beginPath(); g.moveTo(-w, 5 + i * R * .19); g.lineTo(w, 5 + i * R * .19); g.stroke(); } g.restore(); line(x - R * .6, y, x - R * .2, y, 5, '#e8a21a'); line(x + R * .2, y, x + R * .6, y, 5, '#e8a21a'); disc(x, y, 4, '#e8a21a'); } });
  display(.385, .165, .615, .400, (w, h) => { g.strokeStyle = '#3fae4a'; g.lineWidth = 1.6; for (const a of [-52, -26, 0, 26, 52]) { g.beginPath(); g.moveTo(w / 2, h * .95); g.lineTo(w / 2 + Math.sin(a * deg) * h * .9, h * .95 - Math.cos(a * deg) * h * .9); g.stroke(); } for (const r of [.3, .6, .88]) { g.beginPath(); g.arc(w / 2, h * .95, h * r, -Math.PI * .8, -Math.PI * .2); g.stroke(); } g.fillStyle = '#7dff86'; g.fillRect(w * .56, h * .38, 12, 4); T('20', w * .10, h * .12, 15, '#7dff86'); });   // radar
  dial(.695, .300, .050, { labels: ['0', '2', '4', '6', '8', '10'], n: 50, title: 'RPM %', needles: [[90, .82, 4], [94, .6, 3, '#d8a21c']] }); dial(.800, .400, .046, { labels: ['2', '4', '6', '8', '10', '12'], n: 30, title: 'EGT', needles: [[30, .8, 4]] }); dial(.900, .400, .040, { labels: ['0', '5', '10', '15'], n: 30, title: 'FLOW', needles: [[0, .8, 3]] });
  dial(.695, .520, .044, { labels: ['0', '20', '40', '60', '80'], n: 20, title: 'NOZZLE', needles: [[-90, .8, 4]] }); dial(.800, .600, .044, { labels: ['0', '1', '2', '3', '4'], n: 24, title: 'FUEL', needles: [[42, .8, 4], [52, .6, 3, '#d8a21c']] }); dial(.900, .600, .038, { labels: ['0', '50', '100'], n: 20, title: 'OIL', needles: [[10, .75, 3]] });
  dial(.155, .235, .040, { labels: ['12', '3', '6', '9'], a0: 0, a1: 360, n: 60, needles: [[300, .5, 4], [54, .78, 2.5]] }); dial(.255, .735, .046, { labels: ['0', '1', '2', '4', '2', '1'], a0: -90, a1: 270, n: 30, title: 'VVI', needles: [[-90, .8, 4]] }); dial(.695, .720, .038, { labels: ['0', '1', '2', '3'], n: 15, title: 'HYD', needles: [[60, .75, 3]] }); dial(.800, .265, .034, { labels: ['0', '4', '8'], n: 16, title: 'CAB', needles: [[-60, .75, 3]] });
  { const x = .5 * W, y = .80 * H, R = 92; disc(x, y, R + 6, '#0c0d0e'); disc(x, y, R, '#101213'); for (let i = 0; i < 72; i++) { const a = i * 5 * deg, q = i % 2 ? .92 : .86; line(x + Math.sin(a) * R * .98, y - Math.cos(a) * R * .98, x + Math.sin(a) * R * q, y - Math.cos(a) * R * q, 2); } rose.forEach((s, i) => { const a = (i * 30 - 34) * deg; T(s, x + Math.sin(a) * R * .70, y - Math.cos(a) * R * .70, 17); }); line(x, y - R * .5, x, y + R * .5, 4, '#e8a21a'); line(x - R * .25, y, x + R * .25, y, 3); }
  for (const [s, u, v] of [['MASTER CAUTION', .37, .055], ['FIRE', .62, .045], ['GEAR', .06, .47], ['ENGINE', .80, .185], ['L   R', .695, .405], ['ARM', .10, .80], ['FLAPS', .16, .80], ['LIGHTS', .39, .925], ['COURSE', .61, .925], ['PITOT', .20, .86]]) label(s, u, v);
  box(.10, .30, 70, 26, '2', '#0a0b0c'); box(.90, .74, 100, 46, '', '#17191a'); label('J-30', .90, .74, 16, '#e8e7da');
  seam(.355, .10, .355, .97); seam(.645, .10, .645, .97); seam(.355, .425, .645, .425); for (const [u, v] of [[.045, .35], [.34, .12], [.34, .82], [.37, .12], [.63, .12], [.66, .12], [.66, .82], [.95, .35], [.95, .78], [.05, .78], [.37, .97], [.63, .97]]) screw(u, v);
});
const cfg = {
  id: 'tiger', version: '1', base: import.meta.url, liveries: LIVERIES, matte: ['grey'], flight: TIGER_FLIGHT, panel, wheelR: [.229, .262], radius: 8.0, centre: [0, .55, -.9], eye: [0, 1.0, -3.17], nozzle: { idle: .10, dry: 0, wet: .22 }, wide: 1.22, leafTint: [.95, .92, .90],
  move(N, st, o, { e, go }) {
    const D = TIGER_FLIGHT.deflection, dt = o.dt; go('tl', clamp(-st.p * (st.p > 0 ? D.tailUp : D.tailDown) - clamp(o.alpha / deg, -5, 15) * .1 * (1 - o.wow), -D.tailUp, D.tailDown), D.rate, dt); for (const s of LR) hinge(N['tail' + s], st.tl * deg);
    // the ailerons move less with the wheels up; leading and trailing edge flaps work together, and in tight turns by themselves
    const lim = o.gearT > .5 ? 1 : .6, a = (v) => (v > 0 ? D.aileronDown : -D.aileronUp * -v / Math.max(Math.abs(v), 1e-6)) * Math.abs(v) * lim; hinge(N.aileronL, a(st.r) * deg); hinge(N.aileronR, a(-st.r) * deg); hinge(N.rudder, st.y * D.rudder * deg);
    e('man', clamp((o.alpha / deg - 7) / 8, 0, 1) * (o.V < 280 ? .7 : 0), .5, dt); const f = Math.max(st.f, st.man); for (const s of LR) { hinge(N['flap' + s], f * D.flaps * deg); hinge(N['slat' + s], f * D.slats * deg); hinge(N['brake' + s], st.br * D.airbrake * deg); }
  },
  /** doors, then legs; the belly doors close again behind the main legs, as on the photographs */
  gear(N, t) {
    const d = sstep(0, .22, t), c = d * (1 - sstep(.80, 1, t)), n = sstep(.16, .80, t), m = [sstep(.16, .78, t), sstep(.20, .84, t)]; hinge(N.noseDoor, N.noseDoor.userData.open * d); hinge(N.noseGear, N.noseGear.userData.up * (1 - n)); N.noseGear.visible = t > .001;
    LR.forEach((s, i) => { hinge(N['bayDoor' + s], N['bayDoor' + s].userData.open * c); hinge(N['gear' + s], N['gear' + s].userData.up * (1 - m[i])); const q = N['legDoor' + s]; q.userData.x0 ??= q.position.x; q.position.x = q.userData.x0 + (s === 'L' ? -.075 : .075) * sstep(0, .25, m[i]); N['strut' + s].visible = m[i] > .10; N['wheel' + s].visible = m[i] > .10; });
  },
};
export const load = (o) => loadJet(cfg, o);
