// Flight model data of the Bücker Bü 131 B Jungmann, same fields as PC21_FLIGHT. SI units; est = estimated.
// [D] published data of the Bü 131 B, [M] measured on the photographs (see bu131.md)
const kmh = 1 / 3.6;
export const BU131_FLIGHT = {
  name: 'Bücker Bü 131 B Jungmann', engine: 'Hirth HM 504 A-2',
  span: 7.40, length: 6.62, height: 2.25, wingArea: 13.5,                                                // [D]
  mass: { empty: 390, max: 670, fuel: 65 }, use: 640,                                                     // kg [D], fuel est
  power: { max: 77e3, lowSpeed: 72e3 /* est */, climb: 66e3 /* est */ },                                  // W: 105 hp [D]
  prop: { diameter: 2.0 /* [M] */, blades: 2, count: 1, rpm: 2530, groundIdle: 550 /* est */, efficiency: 0.75 /* est */ }, props: 1,
  limits: { vmo: 300 * kmh /* est */, vd: 340 * kmh /* est */, gearFlaps: 340 * kmh, g: [-6, 12] /* design load of the airframe, est */, gFlaps: [0, 6], ceiling: 4050 },
  speeds: { stallClean: 80 * kmh, stallLanding: 80 * kmh, levelSeaLevel: 183 * kmh, cruise: 170 * kmh, climbRate: 3.6 /* est */, takeoffRun: 140 /* est */, landingRun: 120 /* est */, range: 650e3 },   // [D]
  deflection: { flaps: [0, 0], aileronUp: 22, aileronDown: 14, elevatorUp: 28, elevatorDown: 24, rudder: 28 },   // degrees, est
  aero: { cd0: 0.0465, k: 0.078, cla: 4.2, clMax: 1.55, clMaxFlaps: 1.55, cdGear: 0, cdFlaps: 0, cdBrake: 0, rollRate: 120, pitchRate: 75 },   // est; the drag of the fixed gear is in cd0
  sound: { cylinders: 4, blades: 2, diameter: 2.0, maxRpm: 2530, idleRpm: 550, level: 3.0 }, fixedGear: true, gearTime: 1,
};
export default BU131_FLIGHT;
