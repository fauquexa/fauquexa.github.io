// Flight data of the Pilatus SB-5 (project of 1944-45, never built). Published values carry their source; 'est' marks an own estimate.
// Sources: [W] https://de.wikipedia.org/wiki/Studienb%C3%BCro_f%C3%BCr_Spezialflugzeuge_SB-5 and the table in https://de.wikipedia.org/wiki/Pilatus_SB-2 (after K. Gross, Pilatus SB-2 Pelican, ISBN 978-3-7494-3640-8)
//          [P] http://pilatus-history-and-news.blogspot.com/2010/10/pilatusles-projets.html (5 t, 9 passengers, 1000 hp)
const kmh = 1 / 3.6;
export const SB5_FLIGHT = {
  name: 'Pilatus SB-5', engine: 'Wright Cyclone (project)',
  span: 22, length: 13 /* "ca. 13 m" [W] */, height: 3.6 /* est */, wingArea: 55, crew: 2, passengers: 9,         // [W]
  mass: { empty: 3150 /* est */, max: 5000 /* [W][P] */, gross: 5000, fuel: 650 /* est */ }, use: 4700,           // kg
  power: { max: 883e3 /* 1200 hp, upper end of 1000-1200 [W] */, climb: 736e3 /* 1000 hp */, cruise: 480e3 /* est */ },
  fixedGear: true, prop: { count: 1, diameter: 3.56 /* measured on the display model */, blades: 3 /* [W] */, rpm: 1560 /* est, geared engine: 2500 x 0.625 */, cruise: 1220 /* est */, groundIdle: 420 /* est */, efficiency: 0.80 /* est */ },
  limits: { vmo: 290 * kmh, vfe: 145 * kmh, g: [-1.5, 3.5], ceiling: 6000 },                                      // all est
  speeds: { stallLanding: 82 * kmh, minLevel: 92 * kmh, levelSeaLevel: 250 * kmh /* [W] */, cruise: 210 * kmh, climbRate: 6.0, takeoffRun: 190, landingRun: 180 },   // est except the level speed; m/s, m
  deflection: { flaps: [20, 45], aileronDroop: 12, aileronUp: 24, aileronDown: 14, elevatorUp: 28, elevatorDown: 20, rudder: 25 },   // degrees, all est
  aero: { cd0: 0.059, k: 0.046, cla: 5.0, clMax: 1.60, clMaxFlaps: 2.80, cdGear: 0, cdFlaps: 0.075, cdBrake: 0, rollRate: 32, pitchRate: 20 },   // est; cd0 (fixed gear included) follows from the level speed, clMaxFlaps from the estimated stall speed
  sound: { cylinders: 9, gear: 0.625, firingHz: 123.77, frontHz: 150.53, blades: 3, diameter: 3.56, level: 1.15 }, gearTime: 0 /* fixed gear */,
};
