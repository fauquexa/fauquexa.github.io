// Fieseler Fi 156 C-3/Trop. Published values carry their source; 'est' marks an own estimate. Field names as PC21_FLIGHT.
// Sources: [W] https://en.wikipedia.org/wiki/Fieseler_Fi_156   [A] https://www.aopa.org/news-and-media/all-news/2016/june/pilot/lbird   [H] https://haa-uk.aero/document/flying-the-fieseler-storch/
//          [D] measured on an open three-view drawing, see storch.md
const kmh = 1 / 3.6;
export const STORCH_FLIGHT = {
  name: 'Fieseler Fi 156 Storch', engine: 'Argus As 10C-3, inverted air-cooled V-8',
  span: 14.25, length: 9.90, height: 3.05, wingArea: 26,                                                    // [W]
  mass: { empty: 930, max: 1325, fuel: 148 * 0.72 /* est */ }, use: 1240,                                   // kg [W]; use: est, two people and fuel
  power: { max: 179e3, lowSpeed: 179e3, climb: 160e3 /* est */ },                                           // W: 240 hp [W][A]
  prop: { diameter: 2.59 /* 102 inches [A] */, blades: 2, rpm: 2000, groundIdle: 550 /* est */, efficiency: 0.70 /* est, fixed wooden propeller */, gear: 1 },
  limits: { vmo: 175 * kmh, vd: 230 * kmh /* est */, gearFlaps: 125 * kmh /* [H] */, g: [-1.8, 3.8] /* est */, gFlaps: [0, 2] /* est */, ceiling: 4600 },   // [W]
  speeds: { stallClean: 66 * kmh /* est */, stallLanding: 50 * kmh /* [W] */, levelSeaLevel: 175 * kmh, cruise: 150 * kmh, climbRate: 4.8 /* est */, takeOffRun: 65, landingRun: 20 },   // [W]
  deflection: { flaps: [20, 40] /* [H] */, aileronDroop: 15 /* [A] */, aileronUp: 25, aileronDown: 20, elevatorUp: 30, elevatorDown: 22, rudder: 30 },   // rest est
  aero: { cd0: 0.0570, k: 0.052, cla: 4.8, clMax: 2.27, clMaxFlaps: 3.95, cdGear: 0, cdFlaps: 0.11, rollRate: 45, pitchRate: 38 },   // est; cd0 from the level speed, lift with fixed slats and slotted flaps from the least speeds
  sound: { gear: 1, blades: 2, diameter: 2.59, maxRpm: 2000, idleRpm: 550, level: 0.45 }, gearTime: 0 /* fixed */, tailwheel: true,
};
export default STORCH_FLIGHT;
