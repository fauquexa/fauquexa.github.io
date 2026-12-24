// Pilatus PC-6/D-H3 (prototype HB-FFW, 1970). Published: span, length, height, engine and its power, take-off mass (sources in pc6s.md); the rest is scaled
// from the certified PC-6 versions with the same airframe and marked 'est'. Field names as PC21_FLIGHT.
import { PC6_FLIGHT, PC6_PISTON } from './pc6_flight.js?v=c1226h';
const kt = 0.514444;
export const PC6S_FLIGHT = {
  ...PC6_FLIGHT, name: 'Pilatus PC-6/D-H3 Porter', engine: 'Lycoming TIO-720-C1A2, eight cylinders, turbocharged, 500 hp', span: 15.92, length: 11.00, height: 3.20,
  mass: { empty: 1380 /* est */, max: 2500, landing: 2500 /* est */, fuel: 480 * 0.72 /* est */ }, use: 2150 /* est */, power: { max: 373e3, lowSpeed: 373e3, climb: 330e3 /* est */ },
  prop: { diameter: 2.10 /* measured on a photograph */, blades: 3, rpm: 2575 /* est: rated speed of the engine family */, groundIdle: 700 /* est */, efficiency: 0.76 /* est */ },
  speeds: { stallClean: 55 * kt /* est */, stallLanding: 48 * kt /* est */, levelSeaLevel: 122 * kt /* est */, cruise: 118 * kt /* est */, climbRate: 5.4 /* est */ },
  // the recorded engine has six cylinders; 0.75 raises its firing frequency to that of eight at the same speed
  sound: { ...PC6_PISTON.sound, gear: 0.75, diameter: 2.10, maxRpm: 3433, idleRpm: 933 },
};
export default PC6S_FLIGHT;
