// Flight model data of the Junkers Ju 52/3m g4e, same fields as DC3_FLIGHT. SI units; est = estimated or derived, not taken from a source.
// [D] https://de.wikipedia.org/wiki/Junkers_Ju_52/3m   [V] Swiss Museum of Transport, collection item 118644   [K] commonly quoted figure of the type, not checked against a manual   [M] measured on photographs
const kmh = 1 / 3.6;
export const JU52_FLIGHT = {
  name: 'Junkers Ju 52/3m', engine: 'BMW 132 A', props: 3,
  span: 29.25, length: 18.90, height: 6.10, wingArea: 110.5,                                              // [D] [V]
  mass: { empty: 6590 /* [V] */, max: 10500 /* [D] [V] */, fuel: 1800 /* [K] about 2,450 l */ }, use: 9500 /* est */,
  power: { max: 3 * 533e3 /* [K] 725 hp for take-off */, lowSpeed: 3 * 485e3 /* [K] 660 PS */, climb: 3 * 441e3 /* est */ },          // W, all engines
  prop: { diameter: 2.90 /* [K] */, blades: 2, count: 3, rpm: 2050 /* [K], direct drive */, groundIdle: 480 /* est */, efficiency: 0.74 /* est: fixed pitch */ },
  limits: { vmo: 260 * kmh /* [V] */, vd: 290 * kmh /* [D] */, gearFlaps: 180 * kmh /* est */, g: [-1, 2.8] /* est */, gFlaps: [0, 2] /* est */, ceiling: 5500 /* [K] */ },
  speeds: { stallClean: 108 * kmh /* est, at 9.5 t */, stallLanding: 92 * kmh /* est; landing at 106 km/h [D] */, levelSeaLevel: 260 * kmh /* [V] */, cruise: 180 * kmh /* [D] */, climbRate: 4.0 /* [K] */, takeoffRun: 350 /* est */, landingRun: 320 /* est */, range: 1200e3 /* [D] [V] */ },
  deflection: { flaps: [15, 40], aileronUp: 25, aileronDown: 15, elevatorUp: 28, elevatorDown: 22, rudder: 25 },   // degrees, est; the ailerons droop a little with the flaps
  aero: { cd0: 0.045, k: 0.050, cla: 4.8, clMax: 1.55, clMaxFlaps: 2.15, cdGear: 0 /* fixed, in cd0 */, cdFlaps: 0.065, cdBrake: 0, rollRate: 28, pitchRate: 20 },   // est
  sound: { cylinders: 9, blades: 2, diameter: 2.90, gear: 1, maxRpm: 2050, idleRpm: 480, level: 1.12 }, gearTime: 1, fixedGear: true, tailwheel: true,
};
export default JU52_FLIGHT;
