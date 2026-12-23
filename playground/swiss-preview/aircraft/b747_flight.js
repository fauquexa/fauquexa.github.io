// Flight model data of the Boeing 747-300 with JT9D-7R4G2 engines, same fields as PC24_FLIGHT. SI units; est = estimated or derived, not taken from a source.
// [A] maker's airport planning document D6-58326 (May 1984), pages 9 and 19, https://www.boeing.com/content/dam/boeing/v2/airports/acaps/747_123sp.pdf   [K] commonly quoted figure of the type, not checked against a manual
const kt = 0.514444, ft = 0.3048;
export const B747_FLIGHT = {
  name: 'Boeing 747-357', engine: '4 x Pratt & Whitney JT9D-7R4G2',
  span: 59.6, length: 70.7, height: 19.3, wingArea: 511 /* [K] */, crew: 2,                                  // [A]; a real crew also has a flight engineer
  mass: { empty: 174820, max: 377800, landing: 260320, fuel: 159250 }, use: 235000 /* est: light, short flight */,   // [A]
  thrust: { max: 4 * 240200 },                                                                               // N: 54,000 lbf each [A]
  limits: { vmo: 375 * kt /* [K] */, mmo: 0.92 /* [K] */, vd: 430 * kt /* est */, gear: 270 * kt /* [K] */, flaps35: 205 * kt /* est */, flaps50: 180 * kt /* est */, g: [-1, 2.5], ceiling: 45000 * ft /* [K] */ },
  speeds: { stallLanding: 112 * kt /* est, at 235 t */, cruiseMax: 490 * kt /* [K] Mach 0.85 */, climbRate: 13 /* est, light */ },
  deflection: { flaps: [10, 20, 34], aileronUp: 20, aileronDown: 18, elevatorUp: 23, elevatorDown: 17, rudder: 25, spoiler: 45 },   // degrees, est
  aero: { cd0: 0.0170, k: 0.055, cla: 5.0, clMax: 1.45, clMaxFlaps: 2.40, cdGear: 0.018, cdFlaps: 0.060, cdBrake: 0.040, rollRate: 18, pitchRate: 7 },   // est; k from the aspect ratio 7.0
  sound: { engines: 4, blades: 40 /* est */, rpm: 3500 /* est */, idle: 0.26 /* est */, level: 1 }, gearTime: 14 /* s, est */,
};
export default B747_FLIGHT;
