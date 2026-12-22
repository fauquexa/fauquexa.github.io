// Pilatus P-5 (project of 1951, never built). Published design values carry their source; 'est' marks an own estimate. Field names as PC21_FLIGHT.
// Sources: [W] R. Eichenberger, Pilatus Flugzeuge 1939-1989, as quoted in https://en.wikipedia.org/wiki/Pilatus_P-5   [D] https://de.wikipedia.org/wiki/Pilatus_P-5
//          [V] https://www.aviationsmilitaires.net/v3/kb/aircraft/show/2807/pilatus-p-5   [E] EASA type certificate data sheet E.239, Walter Minor
const kmh = 1 / 3.6;
export const P5_FLIGHT = {
  name: 'Pilatus P-5', engine: 'Walter Minor 6-III, six cylinders in line, inverted, direct drive',
  span: 12.00, length: 9.20, height: 2.50, wingArea: 21.6,                                                  // [W][V]
  mass: { empty: 860, max: 1230 /* est */, fuel: 120 * 0.72 /* est */ }, use: 1130,                         // kg; empty [W]; use: est, two crew, radio, half fuel
  power: { max: 119e3, lowSpeed: 119e3, climb: 110e3 /* est */ },                                           // W: 160 hp at 2500 rpm [W]
  prop: { diameter: 2.17 /* from the three-view */, blades: 2, rpm: 2500, groundIdle: 550 /* est */, efficiency: 0.76 /* est */, gear: 1 /* [E] */ },
  limits: { vmo: 190 * kmh, vd: 250 * kmh /* est */, gearFlaps: 120 * kmh /* est */, g: [-1.5, 3.8] /* est */, gFlaps: [0, 2] /* est */, ceiling: 4800 },   // [W]
  speeds: { stallClean: 66 * kmh /* est */, stallLanding: 53 * kmh, levelSeaLevel: 190 * kmh, cruise: 160 * kmh /* est */, climbRate: 6, takeOffRun: 65, landingRun: 50 },   // [W]
  deflection: { flaps: [20, 45], aileronUp: 25, aileronDown: 16, elevatorUp: 28, elevatorDown: 20, rudder: 28 },   // est
  aero: { cd0: 0.052, k: 0.060, cla: 4.8, clMax: 2.35, clMaxFlaps: 3.45, cdGear: 0, cdFlaps: 0.095, rollRate: 60, pitchRate: 40 },   // est; cd0 (gear, struts and slats included) from the level speed, clMax with fixed slats and slipstream from the published least speed
  sound: { gear: 1, blades: 2, diameter: 2.17, maxRpm: 2500, idleRpm: 600, level: 0.42 }, gearTime: 0 /* fixed */, fixedGear: true,
};
export default P5_FLIGHT;
