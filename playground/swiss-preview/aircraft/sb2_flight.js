// Flight data of the Pilatus SB-2 Pelican. Published values carry their source; 'est' marks an own estimate.
// Sources: [W] https://de.wikipedia.org/wiki/Pilatus_SB-2 and https://en.wikipedia.org/wiki/Pilatus_SB-2 (after Jane's All the World's Aircraft 1947 and K. Gross, Pilatus SB-2 Pelican, ISBN 978-3-7494-3640-8)
//          [B] https://www.1000aircraftphotos.com/Contributions/Braas/10816.htm ; [A] https://afterburner.com.pl/?p=15441
const kmh = 1 / 3.6;
export const SB2_FLIGHT = {
  name: 'Pilatus SB-2 Pelican', engine: 'Pratt & Whitney R-985 Wasp Junior',
  span: 15.5, length: 9.9, height: 2.90 /* 3.2 in Jane's */, wingArea: 29.0, crew: 2,                          // [W]
  mass: { empty: 1600, max: 2400, gross: 2095 /* four passengers */, fuel: 340 * 0.72 }, use: 2100,            // kg [W][B]; 340 l; use: est
  power: { max: 333e3, climb: 298e3 /* est */, cruise: 209e3 /* 280 hp at 1950 rpm [B] */ },                   // W: 446 PS for take-off [W]
  fixedGear: true, prop: { count: 1, diameter: 2.68 /* measured on the drawing */, blades: 2, rpm: 2300 /* est, take-off */, cruise: 1950, groundIdle: 600 /* est */, efficiency: 0.78 /* est */ },   // Hamilton Standard, two positions [B]
  limits: { vmo: 270 * kmh, vfe: 130 * kmh, g: [-1.5, 3.8], ceiling: 5000 },                                    // ceiling [W]; the others est
  speeds: { stallLanding: 70 * kmh, minLevel: 76 * kmh, levelSeaLevel: 235 * kmh, cruise: 201 * kmh, climbRate: 5.0 /* est */, takeoffRun: 125, landingRun: 120 },   // m/s, m [W][A][B]
  deflection: { flaps: [20, 45], aileronDroop: 12, aileronUp: 25, aileronDown: 14, elevatorUp: 28, elevatorDown: 20, rudder: 25, slatAlpha: 9 },   // degrees, all est
  aero: { cd0: 0.049, k: 0.051, cla: 4.9, clMax: 1.95, clMaxFlaps: 3.0, cdGear: 0, cdFlaps: 0.075, cdBrake: 0, rollRate: 45, pitchRate: 25 },   // est; cd0 (fixed gear included) follows from the level speed, clMaxFlaps from the stall speed (slats, slotted flaps, slipstream)
  sound: { cylinders: 9, firingHz: 123.77, frontHz: 150.53, blades: 2, diameter: 2.68, level: 1 }, gearTime: 0 /* fixed gear */,
};
