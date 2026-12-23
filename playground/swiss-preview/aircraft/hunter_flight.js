// Flight model data of the Hawker Hunter F.58, same fields as PC24_FLIGHT. SI units; est = estimated.
// [W] F.6 / F.58 table after Green + Swanborough in https://en.wikipedia.org/wiki/Hawker_Hunter ; [M] measured on this model
const kt = 0.514444, ft = 0.3048, lb = 0.45359237;
export const HUNTER_FLIGHT = {
  name: 'Hawker Hunter F.58', engine: 'Rolls-Royce Avon 207',
  span: 10.26, length: 13.98, height: 4.01, wingArea: 32.4,                                                  // [W]
  mass: { empty: 14122 * lb, max: 24600 * lb, fuel: 1880 /* internal, est */ }, use: 17750 * lb,             // kg [W]
  thrust: { max: 10145 * 4.44822 },                                                                          // N static at sea level, no reheat [W]
  limits: { vmo: 620 * kt, mmo: 0.94 /* level flight; faster in a dive */, vd: 640 * kt /* est */, gearFlaps: 250 * kt /* est */, g: [-3.75, 7] /* est */, gFlaps: [0, 3] /* est */, ceiling: 50000 * ft },   // [W]
  speeds: { stallClean: 125 * kt /* est */, stallLanding: 108 * kt /* est */, levelSeaLevel: 621 * kt, cruise: 460 * kt /* est */, climbRate: 17200 * ft / 60, takeoffRun: 700 /* est */, landingRun: 900 /* with the brake parachute, est */ },   // [W]
  deflection: { flaps: [23, 38, 80], aileronUp: 14, aileronDown: 14, elevatorUp: 25, elevatorDown: 10, rudder: 22, airbrake: 60 },   // degrees, est
  aero: { cd0: 0.0145, k: 0.090, cla: 3.9, clMax: 0.95, clMaxFlaps: 1.27, cdGear: 0.022, cdFlaps: 0.070, cdBrake: 0.030, rollRate: 170, pitchRate: 32 },   // est; clMax follows from the stall speeds, cd0 from the speed at sea level
  sound: { idle: 0.36 /* est */, level: 1.15 }, gearTime: 5 /* s, est */,
};
export default HUNTER_FLIGHT;
