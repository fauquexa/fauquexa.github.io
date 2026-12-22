// Pilatus P-4 (HB-AET). Published values carry their source; 'est' marks an own estimate. Field names as PC21_FLIGHT.
// Sources: [W] Jane's 1951-52 as quoted in https://en.wikipedia.org/wiki/Pilatus_P-4   [V] http://www.aviationsmilitaires.net/v3/kb/aircraft/show/1798
//          [A] https://all-aero.com/2025/03/09/pilatus-p4   [L] Lycoming O-435 family, https://en.wikipedia.org/wiki/Lycoming_O-435
const kmh = 1 / 3.6;
export const P4_FLIGHT = {
  name: 'Pilatus P-4', engine: 'Lycoming GO-435-C2A, six cylinders, geared',
  span: 11.85, length: 8.60, height: 2.50, wingArea: 20.9,                                                  // [W][V]
  mass: { empty: 910, max: 1500, fuel: 230 * 0.72 }, use: 1300,                                             // kg [W][V]; 230 l at 0.72 kg/l; use: est, pilot, one passenger, luggage and fuel
  power: { max: 179e3, lowSpeed: 179e3, climb: 164e3 /* est */ },                                           // W: 240 hp [V]; the first engine gave 190 hp [W]
  prop: { diameter: 2.156 /* from the maker's side view */, blades: 2, rpm: 2183, groundIdle: 480 /* est */, efficiency: 0.78 /* est */, gear: 0.642 /* 77:120 [L] */ },
  limits: { vmo: 245 * kmh, vd: 310 * kmh /* est */, gearFlaps: 150 * kmh /* est */, g: [-1.5, 3.8] /* est, normal category */, gFlaps: [0, 2] /* est */, ceiling: 5000 },   // [W]
  speeds: { stallClean: 90 * kmh /* est */, stallLanding: 77 * kmh, levelSeaLevel: 245 * kmh, cruise: 200 * kmh /* est; the published 152 looks like miles per hour, or economy cruise */, climbRate: 4.5, takeOffRun: 170, landingRun: 120 },   // [W][V][A]
  deflection: { flaps: [20, 45], aileronUp: 25, aileronDown: 16, elevatorUp: 28, elevatorDown: 20, rudder: 28 },   // est
  aero: { cd0: 0.032, k: 0.063, cla: 4.9, clMax: 1.60, clMaxFlaps: 2.30, cdGear: 0, cdFlaps: 0.075, rollRate: 55, pitchRate: 35 },   // est; cd0 (fixed gear and struts included) from the level speed, clMaxFlaps from the least speed near full mass
  sound: { gear: 0.642, blades: 2, diameter: 2.156, maxRpm: 3400, idleRpm: 750, level: 0.42 }, gearTime: 0 /* fixed */,
};
export default P4_FLIGHT;
