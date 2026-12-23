// Flight model data of the Douglas DC-3 / C-47, same fields as B17_FLIGHT. SI units; est = estimated or derived, not taken from a source.
// [W] https://en.wikipedia.org/wiki/Douglas_DC-3   [C] https://en.wikipedia.org/wiki/Douglas_C-47_Skytrain   [K] commonly quoted figure of the type, not checked against a manual   [M] measured on photographs
const kmh = 1 / 3.6;
export const DC3_FLIGHT = {
  name: 'Douglas DC-3', engine: 'Pratt & Whitney R-1830 Twin Wasp', props: 2,
  span: 28.96, length: 19.66, height: 5.16, wingArea: 91.7,                                               // [W]
  mass: { empty: 7650 /* [W] */, max: 11430 /* [W] */, fuel: 2200 /* [K] 822 US gal */ }, use: 10500 /* est */,
  power: { max: 2 * 895e3, lowSpeed: 2 * 880e3 /* est */, climb: 2 * 783e3 /* [K] 1,050 hp */ },          // W, both engines: 2 x 1,200 hp [C]
  prop: { diameter: 3.51 /* [K] 11 ft 6 in */, blades: 3, count: 2, rpm: 1519 /* 2,700 rpm through a 16:9 gear [K] */, groundIdle: 420 /* est */, efficiency: 0.80 /* est */ },
  limits: { vmo: 344 * kmh /* est */, vd: 410 * kmh /* est */, gearFlaps: 200 * kmh /* est */, g: [-1, 2.9] /* est */, gFlaps: [0, 2] /* est */, ceiling: 7070 /* [W] 23,200 ft */ },
  speeds: { stallClean: 124 * kmh /* est, at 10.5 t */, stallLanding: 108 * kmh /* [W] 67 mph */, levelSeaLevel: 340 * kmh /* est */, cruise: 333 * kmh /* [W] 207 mph */, climbRate: 5.7 /* [W] 1,130 ft/min */, takeoffRun: 420 /* est */, landingRun: 480 /* est */, range: 2540e3 /* [W] about 1,580 mi */ },
  deflection: { flaps: [15, 45], aileronUp: 27, aileronDown: 18, elevatorUp: 30, elevatorDown: 20, rudder: 28 },   // degrees, est
  aero: { cd0: 0.0265, k: 0.044, cla: 5.0, clMax: 1.50, clMaxFlaps: 2.00, cdGear: 0.018, cdFlaps: 0.055, cdBrake: 0, rollRate: 34, pitchRate: 20 },   // est
  sound: { cylinders: 14, blades: 3, diameter: 3.51, gear: 16 / 9, maxRpm: 1519, idleRpm: 420, level: 1 }, gearTime: 9 /* s, est: hydraulic */, tailwheel: true,
};
export default DC3_FLIGHT;
