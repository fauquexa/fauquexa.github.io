// Flight model data of the Lockheed L-1049F Super Constellation, same fields as B17_FLIGHT. SI units; est = estimated or derived, not taken from a source.
// [W] https://en.wikipedia.org/wiki/Lockheed_L-1049_Super_Constellation   [K] commonly quoted figure of the type, not checked against a manual   [M] measured on photographs
const kmh = 1 / 3.6;
export const CONNIE_FLIGHT = {
  name: 'Lockheed L-1049F Super Constellation', engine: 'Wright R-3350 Duplex-Cyclone', props: 4,
  span: 37.62 /* [K] */, length: 34.62 /* [K] */, height: 7.54 /* [K] */, wingArea: 153.7 /* [K] */,
  mass: { empty: 33000 /* est */, max: 62370 /* [K] 137,500 lb */, fuel: 9000 /* est: display flight */ }, use: 45000 /* est: passengers and part of the fuel */,
  power: { max: 4 * 2424e3 /* [K] 3,250 hp each */, lowSpeed: 4 * 2380e3 /* est */, climb: 4 * 1790e3 /* est */ },   // W, all four engines
  prop: { diameter: 4.62 /* [M], est */, blades: 3, count: 4, rpm: 1269 /* 2,900 rpm through a 16:7 gear [K] */, groundIdle: 330 /* est */, efficiency: 0.80 /* est */ },
  limits: { vmo: 480 * kmh /* est */, vd: 540 * kmh /* est */, gearFlaps: 280 * kmh /* est */, g: [-1, 2.5] /* est */, gFlaps: [0, 2] /* est */, ceiling: 7600 /* est */ },
  speeds: { stallClean: 186 * kmh /* est, at 45 t */, stallLanding: 150 * kmh /* est */, levelSeaLevel: 500 * kmh /* est */, cruise: 435 * kmh /* est, as flown by the Flyers */, climbRate: 6.8 /* est */, takeoffRun: 900 /* est */, landingRun: 850 /* est */, range: 6000e3 /* est */ },
  deflection: { flaps: [15, 42], aileronUp: 20, aileronDown: 12, elevatorUp: 28, elevatorDown: 16, rudder: 22 },   // degrees, est
  aero: { cd0: 0.0260, k: 0.043, cla: 5.0, clMax: 1.76, clMaxFlaps: 2.70, cdGear: 0.022, cdFlaps: 0.060, cdBrake: 0, rollRate: 24, pitchRate: 15 },   // est
  sound: { cylinders: 18, blades: 3, diameter: 4.62, gear: 16 / 7, maxRpm: 1269, idleRpm: 330, level: 1 }, gearTime: 10 /* s, est: hydraulic */, tailwheel: false,
};
export default CONNIE_FLIGHT;
