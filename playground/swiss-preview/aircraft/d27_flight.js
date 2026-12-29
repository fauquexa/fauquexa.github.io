// Flight model data of the Dewoitine D.27, same fields as PC21_FLIGHT. SI units; est = estimated.
// [D] published data of the D.27 with Hispano-Suiza 12M, [M] measured on drawings and photographs (see d27.md)
const kmh = 1 / 3.6;
export const D27_FLIGHT = {
  name: 'Dewoitine D.27', engine: 'Hispano-Suiza 12M V-12',
  span: 10.30, length: 6.56, height: 2.79, wingArea: 17.55,                                              // [D]
  mass: { empty: 1038, max: 1382, fuel: 160 /* est */ }, use: 1340,                                       // kg [D]
  power: { max: 373e3, lowSpeed: 365e3 /* est */, climb: 250e3 /* est, fixed-pitch propeller */ },                               // W: 500 hp [D]
  prop: { diameter: 2.6 /* [M] */, blades: 2, count: 1, rpm: 2000 /* est */, groundIdle: 450 /* est */, efficiency: 0.76 /* est */ }, props: 1,
  limits: { vmo: 400 * kmh /* est */, vd: 480 * kmh /* est */, gearFlaps: 480 * kmh, g: [-5, 9] /* est */, gFlaps: [0, 9], ceiling: 9200 },   // ceiling [D]
  speeds: { stallClean: 100 * kmh /* est */, stallLanding: 100 * kmh /* est */, levelSeaLevel: 312 * kmh, cruise: 250 * kmh /* est */, climbRate: 10 /* est */, takeoffRun: 110 /* est */, landingRun: 170 /* est */, range: 600e3 },   // [D]
  deflection: { flaps: [0, 0], aileronUp: 24, aileronDown: 16, elevatorUp: 28, elevatorDown: 22, rudder: 28 },   // degrees, est
  aero: { cd0: 0.0386, k: 0.063, cla: 4.6, clMax: 1.60, clMaxFlaps: 1.60, cdGear: 0, cdFlaps: 0, cdBrake: 0, rollRate: 130, pitchRate: 75 },   // est; the drag of the fixed gear and the struts is in cd0
  sound: { blades: 2, diameter: 2.6, maxRpm: 2000, idleRpm: 450, level: 1.5 }, fixedGear: true, gearTime: 1, tailwheel: true,
};
export default D27_FLIGHT;
