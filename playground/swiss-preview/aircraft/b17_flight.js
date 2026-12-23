// Flight model data of the Boeing B-17G, same fields as P1_FLIGHT. SI units; est = estimated or derived, not taken from a source.
// [W] https://en.wikipedia.org/wiki/Boeing_B-17_Flying_Fortress   [K] commonly quoted figure of the type, not checked against a manual   [M] measured on the three-view and photographs
const kmh = 1 / 3.6;
export const B17_FLIGHT = {
  name: 'Boeing B-17G Flying Fortress', engine: 'Wright R-1820-97 Cyclone', props: 4,
  span: 31.62, length: 22.78, height: 5.82, wingArea: 131.9,                                              // [W]; the length is that of the F, the G is 0.12 m shorter
  mass: { empty: 16200 /* [K] */, max: 25400 /* [K] */, fuel: 5000 /* est: ferry load */ }, use: 20000 /* est: light, no bombs, no ammunition */,
  power: { max: 4 * 895e3, lowSpeed: 4 * 880e3 /* est */, climb: 4 * 746e3 /* [K] 1,000 hp continuous */ },   // W, all four engines: 4 x 1,200 hp [W]
  prop: { diameter: 3.53, blades: 3, count: 4, rpm: 1406 /* 2,500 rpm through a 16:9 gear [K] */, groundIdle: 400 /* est */, efficiency: 0.80 /* est */ },
  limits: { vmo: 462 * kmh /* est */, vd: 490 * kmh /* est */, gearFlaps: 235 * kmh /* est */, g: [-1, 2.7] /* est */, gFlaps: [0, 2] /* est */, ceiling: 10800 /* est */ },
  speeds: { stallClean: 147 * kmh /* est, at 20 t */, stallLanding: 125 * kmh /* est */, levelSeaLevel: 370 * kmh /* est */, cruise: 290 * kmh /* [W] 182 mph */, climbRate: 6.5 /* est, at 20 t */, takeoffRun: 550 /* est */, landingRun: 600 /* est */, range: 3200e3 /* est */ },
  deflection: { flaps: [15, 45], aileronUp: 12, aileronDown: 12, elevatorUp: 24, elevatorDown: 18, rudder: 20 },   // degrees, est
  aero: { cd0: 0.0302, k: 0.054, cla: 4.9, clMax: 1.46, clMaxFlaps: 2.02, cdGear: 0.020, cdFlaps: 0.055, cdBrake: 0, rollRate: 28, pitchRate: 18 },   // est
  sound: { cylinders: 9, blades: 3, diameter: 3.53, gear: 16 / 9, maxRpm: 1406, idleRpm: 400, level: 1 }, gearTime: 14 /* s, est: electric screw jacks */, tailwheel: true,
};
export default B17_FLIGHT;
