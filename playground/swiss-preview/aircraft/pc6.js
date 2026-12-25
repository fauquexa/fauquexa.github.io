// Pilatus PC-6 Porter and Turbo-Porter. Geometry + livery: tools/aircraft/pc6.py, pc6_livery.py; runtime: porter.js. Interface: see index.js.
import { loadPorter } from './porter.js?v=c1226x';
import { PC6_FLIGHT, PC6_TURBO, PC6_PISTON, PC6_FLOAT, PC6_SKI } from './pc6_flight.js?v=c1226x';
const DEF = {
  id: 'pc6', v: '2', flights: { h4: PC6_FLIGHT, h2: PC6_TURBO, piston: PC6_PISTON, float: PC6_FLOAT, ski: PC6_SKI }, groups: ['noseT', 'noseP', 'propT', 'propP', 'tipsH', 'dorsal', 'panelT', 'panelP', 'plug', 'fillet', 'win', 'glassA', 'glassB'], props: { propT: { blades: 3, diameter: 2.56 }, propP: { blades: 3, diameter: 2.36 } },
  // two rods on the fin that no photograph of these aircraft shows
  drop: { airframe: (x, y, z) => y > 2.26 && y < 2.36 && z > 5.12 && z < 5.50 },
  // undercarriage kits of the last two variants (tools/aircraft/pc6w.py); surface: contact points [y, z] in metres, origin = centre of gravity, y up, nose towards -z
  kits: {
    float: { file: 'pc6_float', tex: 'float', parked: 2.06, hide: ['gearL', 'gearR', 'tailGear'], surface: { kind: 'float', draft: .43, bow: [-1.735, -2.97], step: [-2.02, .58], stern: [-1.405, 3.47], halfTrack: 1.525, trim: 4.2 },
      cut: (x, y, z) => (Math.abs(x) > .645 && z > -.92 && z < -.70 && y > -1.3 && y < .42) || (z > 5.95 && z < 6.87 && y < .06 + (z - 5.95) * .159 && y > -.2) || (Math.abs(x) < .16 && y < -.485 && z > -.85 && z < .35) || (z > 6.585 && y < .32),
      // muffler of plain aluminium, sooty at the outlet; the dark inside and the clamps stay as they are
      tint: { noseP: (x, y, z, c) => { if (y > -.24 || z < -2.42 || Math.abs(x) > .2 || c[0] < 45) return; const k = Math.min(1, Math.max(0, (z + .95) / .38)); c[0] = 146 - 118 * k; c[1] = 150 - 124 * k; c[2] = 152 - 128 * k; } } },
    ski: { file: 'pc6_ski', tex: 'ski', ride: { gearL_x: 'gearL', gearR_x: 'gearR', skiL: 'gearL', skiR: 'gearR', tailSki: 'tailGear' }, surface: { kind: 'ski', main: [-1.431, -.768], tail: [-.192, 6.848], halfTrack: 1.5 } },
  },
  variants: {
    'Turbo-Porter B2-H4 HB-FKC': { skin: 'hbfkc', flight: 'h4', tips: 'H4', show: ['noseT', 'propT', 'tipsH4', 'dorsal', 'panelT', 'winA', 'glassA'], hide: ['propT_spinW'] },
    'Turbo-Porter Swiss Air Force V-622': { skin: 'v622', flight: 'h2', tips: 'H2', show: ['noseT', 'propT', 'tipsH2', 'panelT', 'fillet', 'winB', 'glassB'], hide: ['propT_spinC'] },
    'Porter "Yeti" HB-FAN (piston)': { skin: 'yeti', flight: 'piston', tips: 'H2', strobes: false, show: ['noseP', 'propP', 'tipsH2', 'panelP', 'plug', 'fillet', 'winB', 'glassB'] },
    'Porter on floats HB-FAL (piston)': { skin: 'hbfal', flight: 'float', kit: 'float', tips: 'H2', strobes: false, show: ['noseP', 'propP', 'tipsH2', 'panelP', 'fillet', 'winB', 'glassB'] },
    'Turbo-Porter on skis Air-Glaciers HB-FCT': { skin: 'hbfct', flight: 'ski', kit: 'ski', tips: 'H2', strobes: false, show: ['noseT', 'propT', 'tipsH2', 'panelP', 'fillet', 'winB', 'glassB'], hide: ['propT_spinC'] },
  },
};
export const VARIANTS = Object.keys(DEF.variants);
export const load = (o) => loadPorter(DEF, o);
