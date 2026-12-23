// Flight model data of the Morane-Saulnier D-3801, same fields as P1_FLIGHT. SI units; est = estimated.
// [A] https://all-aero.com/2025/02/20/morane-saulnier-ms-412-d-3801  [H] https://www.historyofwar.org/articles/weapons_morane_saulnier_MS412_D3801.html
// [W] https://en.wikipedia.org/wiki/Morane-Saulnier_M.S.406 and https://de.wikipedia.org/wiki/Morane-Saulnier_MS.406
const kmh = 1 / 3.6;
export const MORANE_FLIGHT = {
  name: 'Morane-Saulnier D-3801', engine: 'Hispano-Suiza 12Y-51 (built by Saurer)',
  span: 10.61, length: 8.17, height: 3.32, wingArea: 17.1,                                                // [A] [H]
  mass: { empty: 2124, max: 2725, fuel: 410 * 0.72 /* est */ }, use: 2550,                               // kg [A]
  power: { max: 790e3, lowSpeed: 780e3 /* est */, climb: 680e3 /* est */ },                              // W: 1,060 hp [W]
  prop: { diameter: 3.1 /* measured on photographs */, blades: 3, rpm: 1667 /* 2,500 rpm crankshaft, geared 2 : 3 (est) */, groundIdle: 420 /* est */, efficiency: 0.80 /* est */ },
  limits: { vmo: 535 * kmh, vd: 730 * kmh /* est */, gearFlaps: 230 * kmh /* est */, g: [-3.5, 7] /* est */, gFlaps: [0, 3] /* est */, ceiling: 10800 },   // [W]
  speeds: { stallClean: 160 * kmh, stallLanding: 135 * kmh /* both M.S.406, [W] */, levelSeaLevel: 455 * kmh /* est */, level4200m: 535 * kmh, cruise: 400 * kmh /* est */, climbRate: 16.7 /* 3,287 ft/min [H] */, takeoffRun: 260 /* est */, landingRun: 340 /* est */, range: 1200e3 },   // [A]
  deflection: { flaps: [15, 44], aileronUp: 24, aileronDown: 14, elevatorUp: 28, elevatorDown: 24, rudder: 27 },   // degrees, est
  aero: { cd0: 0.0225, k: 0.055, cla: 4.8, clMax: 1.32, clMaxFlaps: 1.85, cdGear: 0.028, cdFlaps: 0.065, cdBrake: 0, rollRate: 105, pitchRate: 55 },   // est; cd0 from 535 km/h at 4,200 m
  sound: { blades: 3, diameter: 3.1, maxRpm: 1667, idleRpm: 420, level: 1.25 }, gearTime: 9 /* s, est */, tailwheel: true,
};
export default MORANE_FLIGHT;
