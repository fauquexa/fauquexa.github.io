// Flight model data of the de Havilland D.H.100 Vampire Mk 6, same fields as PC24_FLIGHT. SI units; est = estimated.
// [W] FB.6 table after the Illustrated Encyclopedia of Aircraft and A. J. Jackson in https://en.wikipedia.org/wiki/De_Havilland_Vampire ; [M] measured on this model
const kt = 0.514444, ft = 0.3048, lb = 0.45359237, mph = 0.44704;
export const VAMPIRE_FLIGHT = {
  name: 'de Havilland D.H.100 Vampire Mk 6', engine: 'de Havilland Goblin 3',
  span: 11.58, length: 9.37, height: 2.0 /* top of the fins, [M] */, wingArea: 24.3,                         // [W]
  mass: { empty: 7283 * lb, max: 12390 * lb, fuel: 1500 /* with drop tanks, est */ }, use: 4700 /* est */,   // kg [W]
  thrust: { max: 3350 * 4.44822 },                                                                           // N static at sea level [W]
  limits: { vmo: 455 * kt /* est */, mmo: 0.78 /* est */, vd: 475 * kt /* est */, gearFlaps: 175 * kt /* est */, g: [-3, 6] /* est */, gFlaps: [0, 3] /* est */, ceiling: 42800 * ft },   // [W]
  speeds: { stallClean: 95 * kt /* est */, stallLanding: 82 * kt /* est */, levelSeaLevel: 548 * mph, cruise: 300 * kt /* est */, climbRate: 4800 * ft / 60, takeoffRun: 750 /* est */, landingRun: 800 /* est */, range: 1220 * 1609.344 },   // [W]
  deflection: { flaps: [30, 70], aileronUp: 18, aileronDown: 14, elevatorUp: 24, elevatorDown: 14, rudder: 20 },   // degrees, est
  aero: { cd0: 0.0150, k: 0.066, cla: 4.5, clMax: 1.30, clMaxFlaps: 1.75, cdGear: 0.024, cdFlaps: 0.065, cdBrake: 0, rollRate: 110, pitchRate: 32 },   // est; clMax follows from the stall speeds
  sound: { idle: 0.30 /* est: 3,000 of 10,200 rpm */, level: 1 }, gearTime: 7 /* s, est */,
};
export default VAMPIRE_FLIGHT;
