// Pilatus PC-8D Twin Porter, the only one built. Geometry + livery: tools/aircraft/pc8d.py, pc8d_livery.py; runtime: porter.js. Interface: see index.js.
import { loadPorter } from './porter.js?v=c1226g';
import { PC8D_FLIGHT } from './pc8d_flight.js?v=c1226g';
const prop = { blades: 3, diameter: 2.13 };
const DEF = {
  id: 'pc8d', v: '1', flights: { d: PC8D_FLIGHT }, groups: ['prop'], props: { propL: prop, propR: prop },
  variants: { 'PC-8D prototype HB-KOA (1967)': { skin: 'hbkoa', flight: 'd', tips: 'H2', strobes: false, show: ['prop'] } },
};
export const VARIANTS = Object.keys(DEF.variants);
export const load = (o) => loadPorter(DEF, o);
