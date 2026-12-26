// Flight model data of the SAAC-23, same fields as PC24_FLIGHT. SI units; est = estimated. The aircraft was never finished in Switzerland: figures marked [L] are those of
// the Learjet 23 that grew out of it (same wing span, fuselage and engines), https://en.wikipedia.org/wiki/Learjet_23 ; [M] measured on this model.
const kt = 0.514444, ft = 0.3048;
export const SAAC23_FLIGHT = {
  name: 'SAAC-23', engine: '2 x General Electric CJ610',
  span: 10.84, length: 12.12, height: 3.96, wingArea: 21.5, crew: 2,                                            // span, area [L]; length, height [M]
  mass: { empty: 2790, max: 5675, fuel: 2350 /* est */ }, use: 4700 /* est */,                                  // kg [L]
  thrust: { max: 2 * 12680 },                                                                                  // N: 2,850 lbf each, static at sea level [L]
  limits: { vmo: 350 * kt /* est */, mmo: 0.82 /* est */, vd: 400 * kt /* est */, gearFlaps: 200 * kt /* est */, g: [-1, 3] /* est */, gFlaps: [0, 2] /* est */, ceiling: 45000 * ft },
  speeds: { stallLanding: 90 * kt /* est */, stallClean: 118 * kt /* est */, cruise: 450 * kt, climbRate: 6900 * ft / 60 },   // cruise, climb [L]
  deflection: { flaps: [10, 20, 40], aileronUp: 20, aileronDown: 15, elevatorUp: 20, elevatorDown: 14, rudder: 24, airbrake: 45 },   // degrees, est
  aero: { cd0: 0.0225, k: 0.066, cla: 4.6, clMax: 1.05, clMaxFlaps: 1.60, cdGear: 0.022, cdFlaps: 0.070, cdBrake: 0.045, rollRate: 85, pitchRate: 22 },   // est; clMax follows from the stall speeds
  sound: { idle: 0.34 /* est */, level: 1.45 }, gearTime: 6 /* s, est */,
};
export default SAAC23_FLIGHT;
