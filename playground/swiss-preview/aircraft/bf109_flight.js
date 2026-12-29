// Flight model data of the Messerschmitt Bf 109 E-3, same fields as P1_FLIGHT. SI units; est = estimated.
// [W] https://en.wikipedia.org/wiki/Messerschmitt_Bf_109 and https://de.wikipedia.org/wiki/Messerschmitt_Bf_109
const kmh = 1 / 3.6;
export const BF109_FLIGHT = {
  name: 'Messerschmitt Bf 109 E-3', engine: 'Daimler-Benz DB 601 Aa',
  span: 9.87, length: 8.64, height: 2.50, wingArea: 16.35,                                               // [W]
  mass: { empty: 2010, max: 2610, fuel: 400 * 0.74 }, use: 2450 /* est */,                               // kg [W]
  power: { max: 864e3, lowSpeed: 840e3 /* est */, climb: 735e3 /* est */ },                              // W: 1,175 PS for take-off
  prop: { diameter: 3.04 /* measured on photographs of J-355 */, blades: 3, rpm: 1550 /* 2,400 rpm crankshaft, geared (est) */, groundIdle: 400 /* est */, efficiency: 0.80 /* est */ },
  limits: { vmo: 570 * kmh, vd: 750 * kmh, gearFlaps: 250 * kmh /* est */, g: [-3.5, 7] /* est */, gFlaps: [0, 3] /* est */, ceiling: 10500 },
  speeds: { stallClean: 155 * kmh /* est */, stallLanding: 130 * kmh /* est */, levelSeaLevel: 470 * kmh, level4200m: 560 * kmh, cruise: 420 * kmh /* est */, climbRate: 16.0 /* est */, takeoffRun: 260 /* est */, landingRun: 380 /* est */, range: 660e3 },
  deflection: { flaps: [15, 40], aileronUp: 22, aileronDown: 18, elevatorUp: 26, elevatorDown: 24, rudder: 27 },   // degrees, est
  aero: { cd0: 0.0232, k: 0.058, cla: 4.7, clMax: 1.40 /* with slats */, clMaxFlaps: 1.95, cdGear: 0.028, cdFlaps: 0.065, cdBrake: 0, rollRate: 100, pitchRate: 55 },   // est
  sound: { blades: 3, diameter: 3.04, maxRpm: 1550, idleRpm: 400, level: 1.25 }, gearTime: 8 /* s, est */, tailwheel: true,
};
export default BF109_FLIGHT;
