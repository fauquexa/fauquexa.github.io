// Flight model data of the P-51D Mustang, same fields as P1_FLIGHT. SI units; est = estimated.
// [W] https://en.wikipedia.org/wiki/North_American_P-51_Mustang  [D] https://de.wikipedia.org/wiki/North_American_P-51
const kmh = 1 / 3.6;
export const P51_FLIGHT = {
  name: 'North American P-51D Mustang', engine: 'Packard V-1650-7 Merlin',
  span: 11.28, length: 9.83, height: 4.08, wingArea: 21.65,                                              // [W]
  mass: { empty: 3465, max: 5490, fuel: 1020 * 0.72 /* 269 US gal inside */ }, use: 4170,                // kg [W]
  power: { max: 1280e3 /* 1,720 hp war emergency */, lowSpeed: 1110e3 /* 1,490 hp take-off */, climb: 1050e3 /* est */ },   // W [W]
  prop: { diameter: 3.40, blades: 4, rpm: 1438 /* 3,000 rpm crankshaft x .479 */, groundIdle: 380 /* est */, efficiency: 0.81 /* est */ },
  limits: { vmo: 703 * kmh, vd: 813 * kmh /* 505 mph */, gearFlaps: 265 * kmh /* est */, g: [-4, 8], gFlaps: [0, 3] /* est */, ceiling: 12770 },   // [W]
  speeds: { stallClean: 163 * kmh, stallLanding: 150 * kmh /* est */, levelSeaLevel: 580 * kmh /* est */, level7600m: 703 * kmh, cruise: 583 * kmh, climbRate: 16.3, takeoffRun: 370 /* est */, landingRun: 430 /* est */, range: 2656e3 },   // [W]
  deflection: { flaps: [15, 47], aileronUp: 15, aileronDown: 15, elevatorUp: 30, elevatorDown: 20, rudder: 30 },   // degrees
  aero: { cd0: 0.0180, k: 0.062, cla: 4.7, clMax: 1.48, clMaxFlaps: 1.85, cdGear: 0.028, cdFlaps: 0.070, cdBrake: 0, rollRate: 95, pitchRate: 50 },   // est; cd0 from 703 km/h at 7,600 m
  sound: { blades: 4, diameter: 3.4, maxRpm: 1438, idleRpm: 380, level: 1.9 }, gearTime: 11 /* s, est */, tailwheel: true,
};
export default P51_FLIGHT;
