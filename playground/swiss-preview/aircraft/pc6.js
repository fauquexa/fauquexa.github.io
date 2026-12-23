// Pilatus PC-6 Porter and Turbo-Porter. Geometry + livery: tools/aircraft/pc6.py, pc6_livery.py; runtime: porter.js. Interface: see index.js.
import { loadPorter } from './porter.js?v=c1224g';
import { PC6_FLIGHT, PC6_TURBO, PC6_PISTON } from './pc6_flight.js?v=c1224g';
const DEF = {
  id: 'pc6', v: '1', flights: { h4: PC6_FLIGHT, h2: PC6_TURBO, piston: PC6_PISTON }, groups: ['noseT', 'noseP', 'propT', 'propP', 'tipsH', 'dorsal', 'panelT', 'panelP', 'plug', 'fillet', 'win', 'glassA', 'glassB'], props: { propT: { blades: 3, diameter: 2.56 }, propP: { blades: 3, diameter: 2.36 } },
  variants: {
    'Turbo-Porter B2-H4 HB-FKC': { skin: 'hbfkc', flight: 'h4', tips: 'H4', show: ['noseT', 'propT', 'tipsH4', 'dorsal', 'panelT', 'winA', 'glassA'], hide: ['propT_spinW'] },
    'Turbo-Porter Swiss Air Force V-622': { skin: 'v622', flight: 'h2', tips: 'H2', show: ['noseT', 'propT', 'tipsH2', 'panelT', 'fillet', 'winB', 'glassB'], hide: ['propT_spinC'] },
    'Porter "Yeti" HB-FAN (piston)': { skin: 'yeti', flight: 'piston', tips: 'H2', strobes: false, show: ['noseP', 'propP', 'tipsH2', 'panelP', 'plug', 'fillet', 'winB', 'glassB'] },
  },
};
export const VARIANTS = Object.keys(DEF.variants);
export const load = (o) => loadPorter(DEF, o);
