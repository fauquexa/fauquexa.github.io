// Flight data of the SB-1 (design study, never built). Published values carry their source; 'est' marks an own estimate: nothing was ever measured in flight.
// Sources: [W] https://de.wikipedia.org/wiki/Studienb%C3%BCro_f%C3%BCr_Spezialflugzeuge_SB-1 and https://en.wikipedia.org/wiki/Studienb%C3%BCro_f%C3%BCr_Spezialflugzeuge_SB-1 (after K. Gross, Pilatus SB-2 Pelican, ISBN 978-3-7494-3640-8)
//          [M] measured on photographs of the display model, scaled to the published span
const kmh = 1 / 3.6;
export const SB1_FLIGHT = {
  name: 'SBSF SB-1', engine: 'one Argus As 410 (or As 10E) driving two propellers by belts',                   // [W]
  span: 15.0, length: 10.3, height: 3.20 /* est, on its wheels */, wingArea: 26.0, crew: 1,                      // [W]
  mass: { empty: 930 /* est */, max: 1450, gross: 1350 /* est */, fuel: 160 * 0.72 /* est, 160 l */ }, use: 1350, // kg; max [W]
  power: { max: 336e3 /* [W] */, climb: 285e3 /* est */, cruise: 200e3 /* est */ },                              // W, one engine for both propellers
  fixedGear: true, prop: { count: 2, diameter: 2.75 /* [M] */, blades: 2, rpm: 1400 /* est */, cruise: 1200 /* est */, groundIdle: 420 /* est */, efficiency: 0.74 /* est, belt losses included */ },
  limits: { vmo: 280 * kmh, vfe: 130 * kmh, g: [-1.5, 3.8], ceiling: 5500 },                                     // all est
  speeds: { stallLanding: 62 * kmh /* est */, minLevel: 68 * kmh /* est */, levelSeaLevel: 250 * kmh /* [W] */, cruise: 205 * kmh /* est */, climbRate: 7.5 /* est */, takeoffRun: 90 /* est */, landingRun: 80 /* est; design aim: stop within 100 m behind a 15 m obstacle [W] */ },   // m/s, m
  deflection: { flaps: [20, 45], aileronDroop: 12, aileronUp: 25, aileronDown: 14, elevatorUp: 28, elevatorDown: 20, rudder: 25, slatAlpha: 9 },   // degrees, all est (as the SB-2 model)
  aero: { cd0: 0.044, k: 0.047, cla: 4.9, clMax: 2.0, clMaxFlaps: 2.85, cdGear: 0, cdFlaps: 0.075, cdBrake: 0, rollRate: 45, pitchRate: 28 },   // est; cd0 (fixed gear included) follows from the published level speed and power, clMaxFlaps from the estimated stall speed
  sound: { cylinders: 12, gear: 2, firingHz: 173.12, frontHz: 143.67, blades: 2, diameter: 2.75, level: 1 }, gearTime: 0 /* fixed gear */,
};
