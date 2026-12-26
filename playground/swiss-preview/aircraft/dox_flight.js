// Flight model data of the Dornier Do X (twelve Curtiss Conqueror engines), same fields as DC3_FLIGHT. SI units; est = estimated or derived, not taken from a source.
// [W] https://de.wikipedia.org/wiki/Dornier_Do_X   [N] NACA Aircraft Circular 109   [T] NACA Technical Memorandum 546
const kmh = 1 / 3.6;
export const DOX_FLIGHT = {
  name: 'Dornier Do X', engine: 'Curtiss V-1570 Conqueror', props: 12,
  span: 48.0, length: 40.05, height: 10.25, wingArea: 450,                                                  // [N] [T] [W]
  mass: { empty: 31673 /* [T] */, max: 51300 /* [T] */, fuel: 16000 /* [W] 22,700 l of tanks */ }, use: 46000 /* est */,
  power: { max: 5384e3 /* [W] 12 x 610 PS */, lowSpeed: 5000e3 /* est */, climb: 4300e3 /* est */ },        // W, all engines
  prop: { diameter: 3.55 /* [T] */, blades: 4, count: 12, rpm: 1225 /* est: geared 2 : 1 */, groundIdle: 300 /* est */, efficiency: 0.66 /* est: fixed pitch, tandem pairs */ },
  limits: { vmo: 211 * kmh /* [W] */, vd: 240 * kmh /* est */, gearFlaps: 200 * kmh /* no flaps */, g: [-0.5, 2.2] /* est */, gFlaps: [0, 2] /* est */, ceiling: 3000 /* [W] */ },
  speeds: { stallClean: 105 * kmh /* est; landing at 115 km/h [W] */, stallLanding: 105 * kmh /* est */, levelSeaLevel: 211 * kmh /* [W] */, cruise: 170 * kmh /* [W] */, climbRate: 1.9 /* [W] 9 min to 1,000 m */, takeoffRun: 1100 /* est */, landingRun: 700 /* est */, range: 2800e3 /* [W] */ },
  deflection: { flaps: [0, 0], aileronUp: 22, aileronDown: 16, elevatorUp: 25, elevatorDown: 20, rudder: 30 /* [T] */ },   // degrees, est
  aero: { cd0: 0.052, k: 0.066, cla: 4.5, clMax: 1.50, clMaxFlaps: 1.50, cdGear: 0, cdFlaps: 0, cdBrake: 0, rollRate: 9, pitchRate: 9 },   // est: very heavy on the controls
  sound: { cylinders: 12, blades: 4, diameter: 3.55, gear: 2, maxRpm: 1225, idleRpm: 300, level: 2.0 }, gearTime: 1, fixedGear: true,
};
export default DOX_FLIGHT;
