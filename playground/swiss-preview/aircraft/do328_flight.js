// Flight model data of the Dornier 328-110 (Mod 10/20/30), same fields as PC12_FLIGHT. SI units; est = estimated or derived, not taken from a source.
// [E] EASA type certificate data sheet A.096 "Dornier 328 Series" issue 07, https://www.easa.europa.eu/en/downloads/7337/en
// [S] https://skybrary.aero/aircraft/d328 and other public data pages found by web search   [M] measured on photographs (do328.md)
const kt = 0.514444, ft = 0.3048;
export const DO328_FLIGHT = {
  name: 'Dornier 328-110', engine: 'Pratt & Whitney Canada PW119B', props: 2,
  span: 20.98, length: 21.28, height: 7.24, wingArea: 40.0, crew: 2,                                          // [E], wing area [S]
  mass: { empty: 8920 /* [S] */, max: 13990, landing: 13230, zeroFuel: 12610, fuel: 3450 /* est */ }, use: 12200,   // kg [E]; use: est, half full
  power: { max: 2 * 1625e3 /* 2,180 shp each [S] */, lowSpeed: 2 * 1550e3 /* est */, climb: 2 * 1450e3 /* est */ },
  prop: { diameter: 3.60 /* est, agrees with photographs [M] */, blades: 6, count: 2, rpm: 1300 /* est */, groundIdle: 800 /* est */, efficiency: 0.84 /* est */ },
  limits: { vmo: 270 * kt, mmo: 0.59, vd: 324 * kt, gear: 200 * kt, flaps12: 200 * kt, flaps20: 180 * kt, flaps32: 160 * kt, gearFlaps: 160 * kt, g: [-1, 2.5] /* est, transport category */, gFlaps: [0, 2] /* est */, ceiling: 31000 * ft },   // [E]
  speeds: { stallClean: 108 * kt /* est */, stallLanding: 86 * kt /* est */, cruiseMax: 335 * kt /* est, high-speed cruise */, climbRate: 10.5 /* est */, takeoffRun: 800 /* est */, landingRun: 600 /* est */, range: 1850e3 /* est, 33 passengers */ },
  deflection: { flaps: [12, 20, 32] /* [E] */, aileronUp: 24, aileronDown: 16, elevatorUp: 24, elevatorDown: 16, rudder: 24, spoiler: 50 },   // the others est
  aero: { cd0: 0.0260, k: 0.036, cla: 5.6, clMax: 1.62, clMaxFlaps: 2.55, cdGear: 0.022, cdFlaps: 0.060, cdBrake: 0.045, rollRate: 45, pitchRate: 16 },   // est
  sound: { blades: 6, diameter: 3.60, bladeHz: 75.77, idleNg: 0.58, level: 1 }, gearTime: 8 /* s, est */,
};
export default DO328_FLIGHT;
