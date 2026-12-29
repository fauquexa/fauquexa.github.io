// Flight model data of the de Havilland D.H.112 Venom FB.50, same fields as PC24_FLIGHT. SI units; est = estimated.
// [W] table in https://en.wikipedia.org/wiki/De_Havilland_Venom ; [M] measured on this model
const kt = 0.514444, ft = 0.3048, lb = 0.45359237, mph = 0.44704;
export const VENOM_FLIGHT = {
  name: 'de Havilland D.H.112 Venom FB.50', engine: 'de Havilland Ghost 48 Mk 1',
  span: 12.70 /* over the tip tanks [W] */, length: 10.18 /* with the long nose, [M] */, height: 2.05 /* top of the fins above the ground, [M] */, wingArea: 25.99,   // [W]
  mass: { empty: 9202 * lb, max: 15400 * lb, fuel: 1900 /* with tip tanks, est */ }, use: 5700 /* est */,    // kg [W]
  thrust: { max: 4850 * 4.44822 },                                                                           // N static at sea level [W]
  limits: { vmo: 535 * kt /* est */, mmo: 0.84 /* est */, vd: 556 * kt /* est */, gearFlaps: 185 * kt /* est */, g: [-3, 7] /* est */, gFlaps: [0, 3] /* est */, ceiling: 39400 * ft },   // [W]
  speeds: { stallClean: 108 * kt /* est */, stallLanding: 92 * kt /* est */, levelSeaLevel: 640 * mph, cruise: 340 * kt /* est */, climbRate: 9000 * ft / 60, takeoffRun: 800 /* est */, landingRun: 900 /* est */, range: 1080 * 1609.344 },   // [W]
  deflection: { flaps: [30, 70], aileronUp: 18, aileronDown: 14, elevatorUp: 24, elevatorDown: 14, rudder: 20 },   // degrees, est
  aero: { cd0: 0.0118, k: 0.068, cla: 4.4, clMax: 1.13, clMaxFlaps: 1.56, cdGear: 0.024, cdFlaps: 0.065, cdBrake: 0, rollRate: 130, pitchRate: 30 },   // est; clMax follows from the stall speeds
  sound: { idle: 0.31 /* est: 3,200 of 10,250 rpm */, level: 1 }, gearTime: 6 /* s, est */,
};
export default VENOM_FLIGHT;
