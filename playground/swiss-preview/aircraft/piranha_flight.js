// Flight model data of the ALR Piranha 6 (never built), same fields as P16_FLIGHT. SI units. 'alr' = table of the company for the version with the RB199 Mk 104, 'est' = own estimate, 'drw' = measured in the drawings.
const kt = 0.514444, kmh = 1 / 3.6, D = 180 / Math.PI;
export const PIRANHA_FLIGHT = {
  name: 'ALR Piranha 6', engine: 'Turbo-Union RB199 Mk 104',
  span: 6.5, length: 11.57, height: 4.51 /* drw */, wingArea: 16.0,                                              // alr
  mass: { empty: 4337, max: 6896, fuel: 2014 }, use: 6200 /* est */,                                              // kg, alr
  thrust: { dry: 39700, max: 71600 },                                                                             // N, 4050 and 7300 kgf, alr
  limits: { vmo: 700 * kt /* est */, mmo: 1.9 /* alr, at 11 km */, vd: 750 * kt /* est */, gearFlaps: 250 * kt /* est */, g: [-3, 9] /* est */, gFlaps: [0, 4] /* est */, ceiling: 15500 /* est */ },
  speeds: { stallClean: 145 * kt, stallLanding: 125 * kt, levelSeaLevel: 1300 * kmh, cruise: 480 * kt, climbRate: 250, takeoffRun: 450, landingRun: 600 },   // est; the company's specific excess power is 320 m/s
  deflection: { flaps: [15, 25], aileron: 18, canardUp: 18, canardDown: 22, rudder: 25, airbrake: 58 },       // degrees, est
  aero: { cd0: 0.0205, k: 0.17, cla: 3.2, clMax: 1.35, clMaxFlaps: 1.75, cdGear: 0.028, cdFlaps: 0.06, cdBrake: 0.055, cdWave: 0.022, waveMach: [0.92, 1.12], rollRate: 220, pitchRate: 32, aStall: 0.45 * D },   // est
  sound: { idle: 0.38 /* est */, level: 1.36 }, gearTime: 5 /* s, est */,
};
export default PIRANHA_FLIGHT;
