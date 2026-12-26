// Flight model data of the Soldenhoff S-5, same fields as PC21_FLIGHT. SI units; est = estimated. The real aircraft only taxied and made one short, unintended
// hop: nothing about its flying qualities was ever measured. All performance below is worked out from its weight class, wing area and power.
// [M] three-view and data sheet of the restored aircraft (sources in solds5.md)
const kmh = 1 / 3.6;
export const SOLDS5_FLIGHT = {
  name: 'Soldenhoff S-5', engine: 'Salmson 9 Ad',
  span: 7.50, length: 4.30, height: 1.70, wingArea: 9.0,                                                 // [M]
  mass: { empty: 235 /* est */, max: 340 /* est */, fuel: 22 /* est */ }, use: 330 /* est */,            // kg
  power: { max: 34e3, lowSpeed: 33e3 /* est */, climb: 31e3 /* est */ },                                 // W: 46 hp [M]
  prop: { diameter: 1.62 /* measured */, blades: 2, count: 1, rpm: 2000 /* est: direct drive */, groundIdle: 520 /* est */, efficiency: 0.70 /* est */ }, props: 1,
  limits: { vmo: 165 * kmh, vd: 200 * kmh, gearFlaps: 200 * kmh, g: [-1.5, 3.5], gFlaps: [0, 3], ceiling: 3000 },   // est
  speeds: { stallClean: 74 * kmh, stallLanding: 74 * kmh, levelSeaLevel: 145 * kmh, cruise: 120 * kmh, climbRate: 2.2, takeoffRun: 220, landingRun: 180, range: 250e3 },   // est
  deflection: { flaps: [0, 0], aileronUp: 14, aileronDown: 14, elevatorUp: 18, elevatorDown: 14, rudder: 25 },   // degrees, est
  aero: { cd0: 0.043, k: 0.078, cla: 3.6, clMax: 1.05, clMaxFlaps: 1.05, cdGear: 0, cdFlaps: 0, cdBrake: 0, rollRate: 60, pitchRate: 40 },   // est; the drag of the fixed gear is in cd0
  sound: { cylinders: 9, blades: 2, diameter: 1.62, maxRpm: 2000, idleRpm: 520, level: 3.0 }, fixedGear: true, gearTime: 1,
};
export default SOLDS5_FLIGHT;
