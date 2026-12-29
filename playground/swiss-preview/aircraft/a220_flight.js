// Flight model data of the A220-100 with PW1524G engines, same fields as MD11_FLIGHT. SI units; est = estimated or derived.
// [M] maker's product page (span, length, height, wing area, body width)   [K] commonly quoted figure of the type, not checked against a manual
const kt = 0.514444, ft = 0.3048;
export const A220_FLIGHT = {
  name: 'Airbus A220-100', engine: '2 x Pratt & Whitney PW1524G',
  span: 35.1, length: 34.9, height: 11.5, wingArea: 112.3, crew: 2,                                          // [M]
  mass: { empty: 35200 /* [K] */, max: 60800 /* [K] */, landing: 52400 /* [K] */, fuel: 17100 /* [K] */ }, use: 48000 /* est: light, short flight */,
  thrust: { max: 2 * 103600 },                                                                               // N: 23,300 lbf each [K]
  limits: { vmo: 330 * kt /* [K] */, mmo: 0.82 /* [K] */, vd: 375 * kt /* est */, gear: 250 * kt /* est */, flaps35: 180 * kt /* est */, flaps50: 170 * kt /* est */, g: [-1, 2.5], ceiling: 41000 * ft /* [K] */ },
  speeds: { stallLanding: 99 * kt /* est, at 48 t */, cruiseMax: 447 * kt /* [K] Mach 0.78 */, climbRate: 15 /* est, light */ },
  deflection: { flaps: [10, 22, 35], aileronUp: 22, aileronDown: 18, elevatorUp: 24, elevatorDown: 16, rudder: 25, spoiler: 50 },   // degrees, est
  aero: { cd0: 0.0180, k: 0.036, cla: 5.6, clMax: 1.45, clMaxFlaps: 2.60, cdGear: 0.020, cdFlaps: 0.055, cdBrake: 0.045, rollRate: 28, pitchRate: 10 },   // est; k from the aspect ratio 11
  sound: { engines: 2, blades: 18, rpm: 3100 /* est, geared fan */, idle: 0.22 /* est */, level: 0.8 }, gearTime: 10 /* s, est */,
};
export default A220_FLIGHT;
