// Swiss Excellence Risen (Porto Aviation Group), version 912 iS with the 9.00 m wing.
// Sources: [D] maker's data sheet and brochure, https://www.portoaviationgroup.com ; est = our own estimate
const kt = 0.514444, kmh = 1 / 3.6;
export const RISEN_FLIGHT = {
  name: 'Swiss Excellence Risen', engine: 'Rotax 912 iS',
  span: 9.00, length: 6.80, height: 2.19 /* est, measured on the model */, wingArea: 9.70, crew: 2,             // [D]
  mass: { empty: 337, max: 600, fuel: 100 * 0.72 }, use: 540 /* est: two people, half fuel */,                 // kg [D]
  power: { max: 73.5e3, climb: 73.5e3, cruise: 55e3 },                                                       // W: 100 hp [D]
  prop: { diameter: 1.75 /* est */, blades: 2, count: 1, rpm: 2387 /* 5800 / 2.43 */, groundIdle: 740 /* est */, efficiency: 0.84 /* est */ },
  limits: { vmo: 284 * kmh, vd: 340 * kmh, va: 210 * kmh /* est */, gearFlaps: 140 * kmh /* est */, g: [-3, 5], ceiling: 5500 /* est */ },      // [D]
  speeds: { stallLanding: 70 * kmh, stallClean: 92 * kmh /* est */, levelSeaLevel: 325 * kmh, cruise75: 295 * kmh, bestClimb: 160 * kmh, climbRate: 8, takeOffRoll: 170, glide: 23 },   // [D]
  deflection: { flaps: [15, 38], aileronUp: 20, aileronDown: 14, ruddervator: 22 },                          // degrees, est from photographs
  aero: { cd0: 0.0136, k: 0.0440, cla: 5.3, clMax: 1.42, clMaxFlaps: 2.65, cdGear: 0.030, cdFlaps: 0.060, rollRate: 95, pitchRate: 45 },       // est; cd0 checked against the level speed at sea level
  // flat four, geared 2.43 : 1: its firing frequency equals that of the recorded flat six at two thirds of the crank speed
  sound: { gear: 1 / (2.43 * 2 / 3), blades: 2, diameter: 1.75, maxRpm: 3867, idleRpm: 1200, level: 1.65 }, gearTime: 8 /* s, est */,
};
export default RISEN_FLIGHT;
