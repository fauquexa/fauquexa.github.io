// Flight model data of the MD-11 with PW4460 engines, same fields as PC24_FLIGHT. SI units; est = estimated or derived, not taken from a source.
// [A] maker's airport planning document MDC K0388, https://www.boeing.com/content/dam/boeing/v2/airports/acaps/MD11.pdf   [K] commonly quoted figure of the type, not checked against a manual
const kt = 0.514444, ft = 0.3048;
export const MD11_FLIGHT = {
  name: 'McDonnell Douglas MD-11', engine: '3 x Pratt & Whitney PW4460',
  span: 51.97, length: 61.2, height: 17.7, wingArea: 338.9 /* [K] */, crew: 2,                              // [A]
  mass: { empty: 131000 /* [K] */, max: 273300 /* [K] */, landing: 195000 /* [K] */, fuel: 117000 /* [K] */ }, use: 180000 /* est: light, short flight */,
  thrust: { max: 3 * 266900 },                                                                               // N: 60,000 lbf each [K]
  limits: { vmo: 365 * kt /* [K] */, mmo: 0.945 /* [K] */, vd: 420 * kt /* est */, gear: 260 * kt /* est */, flaps35: 190 * kt /* est */, flaps50: 175 * kt /* est */, g: [-1, 2.5], ceiling: 43000 * ft /* [K] */ },
  speeds: { stallLanding: 118 * kt /* est, at 180 t */, cruiseMax: 473 * kt /* [K] Mach 0.82 */, climbRate: 14 /* est, light */ },
  deflection: { flaps: [15, 28, 50], aileronUp: 20, aileronDown: 18, elevatorUp: 26, elevatorDown: 16, rudder: 23, spoiler: 55 },   // degrees, est
  aero: { cd0: 0.0175, k: 0.050, cla: 5.2, clMax: 1.40, clMaxFlaps: 2.30, cdGear: 0.018, cdFlaps: 0.060, cdBrake: 0.040, rollRate: 22, pitchRate: 8 },   // est; k from the aspect ratio 8.0
  sound: { engines: 3, blades: 38, rpm: 3600 /* est */, idle: 0.24 /* est */, level: 1 }, gearTime: 12 /* s, est */,
};
export default MD11_FLIGHT;
