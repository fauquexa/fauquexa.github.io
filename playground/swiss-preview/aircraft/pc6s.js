// Pilatus PC-6/D-H3, the 500 hp prototype of 1970. Geometry + livery: tools/aircraft/pc6s.py, pc6s_livery.py; runtime: porter.js. Interface: see index.js.
import { loadPorter } from './porter.js?v=c1227b';
import { PC6S_FLIGHT } from './pc6s_flight.js?v=c1227b';
const DEF = {
  id: 'pc6s', v: '1', flights: { d: PC6S_FLIGHT }, groups: ['noseS', 'propS'], props: { propS: { blades: 3, diameter: 2.10 } },
  variants: { 'PC-6/D-H3 prototype HB-FFW (1970)': { skin: 'hbffw', flight: 'd', tips: 'H4', strobes: false, show: ['noseS', 'propS'] } },
};
export const VARIANTS = Object.keys(DEF.variants);
export const load = (o) => loadPorter(DEF, o);
