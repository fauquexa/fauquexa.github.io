// Flight model data of the Dornier Altenrhein P-23, same fields as PC24_FLIGHT. SI units. The aircraft was never built: every figure is a project figure or an estimate.
// No figure of the P-23 is known. Everything here is estimated from its successor P-25 (tables 8 and 9 in Georges Bridel, Schweizerische Bauzeitung 94 (1976), p. 140 to 141); [M] measured on this model; est = estimated
const kt = 0.514444, kmh = 1 / 3.6;
export const P23_FLIGHT = {
  name: 'Dornier Altenrhein P-23', engine: '2 jet engines, type not known',
  span: 13.0 /* est, like the P-25.06 */, length: 14.5, height: 4.3 /* [M] */, wingArea: 35 /* [M] */,
  mass: { empty: 5800 /* est */, max: 8600 /* est; P-25.06: 8800 */, fuel: 2000 /* est */ }, use: 7700 /* est */,          // kg
  thrust: { max: 44000 /* est, two engines of the 2,250 kp class of 1946 */ },                                                             // N, both engines, static at sea level
  limits: { vmo: 1020 * kmh /* est */, mmo: 0.86 /* est */, vd: 1100 * kmh /* est */, gearFlaps: 210 * kt /* est */, g: [-4, 8] /* est */, gFlaps: [0, 3] /* est */, ceiling: 13500 /* est */ },
  speeds: { stallClean: 222 * kmh /* est */, stallLanding: 168 * kmh /* est, near the 165 km/h given for the P-25.20 of 1948 */, levelSeaLevel: 1020 * kmh, cruise: 420 * kt /* est */, climbRate: 55 /* est */, takeoffRun: 620 /* est */, landingRun: 460 /* est */ },
  deflection: { flaps: [15, 28, 42], aileronUp: 18, aileronDown: 14, aileronDroop: 14, elevatorUp: 22, elevatorDown: 14, rudder: 22, airbrake: 56 },   // degrees, est
  aero: { cd0: 0.0165, k: 0.080, cla: 4.1, clMax: 1.15, clMaxFlaps: 1.95, cdGear: 0.024, cdFlaps: 0.080, cdBrake: 0.055, rollRate: 130, pitchRate: 30 },   // est
  sound: { idle: 0.34 /* est */, level: 1.10 }, gearTime: 7 /* s, est */,
};
export default P23_FLIGHT;
