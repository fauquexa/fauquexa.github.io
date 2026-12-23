// Flight model data of the ADS 95 Ranger, same fields as P1_FLIGHT. SI units; est = estimated.
// [W] https://en.wikipedia.org/wiki/RUAG_Ranger  [G] https://www.globalmilitary.net/drones/ranger/
const kmh = 1 / 3.6;
export const RANGER_FLIGHT = {
  name: 'ADS 95 Ranger', engine: 'two-cylinder two-stroke, 31.5 kW',
  span: 5.71, length: 4.61, height: 1.13, wingArea: 3.18 /* measured on the model */,                    // [W]
  mass: { empty: 205 /* est */, max: 285, fuel: 40 /* est */ }, use: 275,                                // kg [W]
  power: { max: 31.5e3, lowSpeed: 29e3 /* est */, climb: 31.5e3 },                                       // W [W]
  prop: { diameter: 1.0 /* measured on photographs */, blades: 2, rpm: 5600 /* est, direct drive */, groundIdle: 1900 /* est */, efficiency: 0.62 /* est */ },
  limits: { vmo: 220 * kmh, vd: 260 * kmh /* est */, gearFlaps: 160 * kmh /* est */, g: [-2.5, 5] /* est */, gFlaps: [0, 3] /* est */, ceiling: 4500 },   // [W]
  speeds: { stallClean: 108 * kmh, stallLanding: 96 * kmh /* both est from wing area */, levelSeaLevel: 220 * kmh, cruise: 160 * kmh /* est */, climbRate: 4 /* est */, takeoffRun: 0 /* hydraulic catapult */, landingRun: 90 /* est, on the skids */, range: 100e3 /* radio range */ },
  deflection: { flaps: [15, 30], aileronUp: 20, aileronDown: 15, elevatorUp: 22, elevatorDown: 18, rudder: 22 },   // degrees, est
  aero: { cd0: 0.037, k: 0.039, cla: 5.2, clMax: 1.55, clMaxFlaps: 1.95, cdGear: 0, cdFlaps: 0.05, cdBrake: 0, rollRate: 90, pitchRate: 45 },   // est; cd0 from 220 km/h with skids and camera out
  sound: { blades: 2, diameter: 1.0, maxRpm: 5600, idleRpm: 1900, level: 0.8 }, gearTime: 0, fixedGear: true, tailwheel: false,
  /** no wheels: leaves a rail catapult at about flying speed and lands on skids (friction on grass about 0.35, on tarmac 0.4, est) */
  skids: true, catapult: { speed: 125 * kmh /* est */, length: 10 /* est */, angle: 12 /* degrees, est */ },
};
export default RANGER_FLIGHT;
