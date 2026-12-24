// Pilatus PC-8D Twin Porter (prototype HB-KOA, 1967). Published: type and power of the engines, seats (sources in pc8d.md); masses and speeds are own
// estimates scaled from the PC-6 with the same wing and marked 'est'. Field names as PC21_FLIGHT.
import { PC6_TURBO, PC6_PISTON } from './pc6_flight.js?v=c1226c';
const kt = 0.514444;
export const PC8D_FLIGHT = {
  ...PC6_TURBO, name: 'Pilatus PC-8D Twin Porter', engine: '2 x Lycoming IO-540-G1B5, six cylinders, 290 hp each', length: 10.10 /* measured on photographs */,
  mass: { empty: 1650 /* est */, max: 2700 /* est */, landing: 2700 /* est */, fuel: 480 * 0.72 /* est */ }, use: 2350 /* est */, power: { max: 432e3, lowSpeed: 432e3, climb: 400e3 /* est */ },
  prop: { diameter: 2.13 /* measured on photographs */, blades: 3, count: 2, rpm: 2575 /* est */, groundIdle: 700 /* est */, efficiency: 0.77 /* est */ },
  speeds: { stallClean: 58 * kt /* est */, stallLanding: 50 * kt /* est */, levelSeaLevel: 125 * kt /* est */, cruise: 120 * kt /* est */, climbRate: 5.5 /* est */ },
  sound: { ...PC6_PISTON.sound, twin: true, gear: 1, diameter: 2.13, maxRpm: 2575, idleRpm: 700 },
};
export default PC8D_FLIGHT;
