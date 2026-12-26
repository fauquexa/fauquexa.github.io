// Flight model data of the Soldenhoff So A/5, same fields as PC21_FLIGHT. SI units; [D] = data sheet of the type (sources in soldlf.md); est = estimated.
// The published top speed is very high for 46 hp; the drag below is set so that the model reaches it.
const kmh = 1 / 3.6;
export const SOLDLF_FLIGHT = {
  name: 'Soldenhoff So A/5', engine: 'Salmson 9 Ad',
  span: 10.00, length: 5.05, height: 1.90 /* measured on the drawing */, wingArea: 17.5,                 // [D]
  mass: { empty: 360, max: 540, fuel: 60 /* est */ }, use: 460 /* est: one person */,                    // kg [D]
  power: { max: 34e3, lowSpeed: 33e3 /* est */, climb: 31e3 /* est */ },                                 // W: 46 hp [D]
  prop: { diameter: 1.60 /* measured */, blades: 2, count: 1, rpm: 2000 /* est: direct drive */, groundIdle: 520 /* est */, efficiency: 0.78 /* est */ }, props: 1,
  limits: { vmo: 200 * kmh, vd: 230 * kmh, gearFlaps: 230 * kmh, g: [-1.5, 3.8], gFlaps: [0, 3], ceiling: 5600 },   // ceiling [D], rest est
  speeds: { stallClean: 66 * kmh, stallLanding: 66 * kmh, levelSeaLevel: 190 * kmh, cruise: 160 * kmh, climbRate: 2.8 /* est */, takeoffRun: 180 /* est */, landingRun: 150 /* est */, range: 800e3 },   // landing 70 km/h, top and cruise [D]
  deflection: { flaps: [0, 0], aileronUp: 8, aileronDown: 8, elevatorUp: 20, elevatorDown: 15, rudder: 45 },   // degrees, est; rudder = opening of each leaf
  aero: { cd0: 0.0150, k: 0.062, cla: 3.9, clMax: 1.32, clMaxFlaps: 1.32, cdGear: 0, cdFlaps: 0, cdBrake: 0, rollRate: 50, pitchRate: 35 },   // est; the drag of the fixed gear is in cd0
  sound: { cylinders: 9, blades: 2, diameter: 1.60, maxRpm: 2000, idleRpm: 520, level: 3.0 }, fixedGear: true, gearTime: 1,
};
export default SOLDLF_FLIGHT;
