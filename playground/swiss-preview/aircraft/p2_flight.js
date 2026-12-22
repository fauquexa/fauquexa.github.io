// Flight model data of the Pilatus P-2, same fields as PC21_FLIGHT. SI units; est = estimated.
// [J] Jane's 1951-52 quoted in https://en.wikipedia.org/wiki/Pilatus_P-2   [F] https://www.flugzeuginfo.net/acdata_php/acdata_p2_en.php
// [V] Verkehrshaus der Schweiz, https://sammlung.verkehrshaus.ch/en/collection/item/118582   [A] https://www.airpower.gv.at/pilatus-p-2/?lang=en
// [M] measured on photographs (see p2.md)
const kmh = 1 / 3.6;
export const P2_FLIGHT = {
  name: 'Pilatus P-2-06', engine: 'Argus As 410A-2',
  span: 11.00, length: 9.07, height: 2.70, wingArea: 17.0,                                               // [J][F]
  mass: { empty: 1380, max: 1970 /* P-2-06 [A]; P-2-05: 1800 [F] */, fuel: 225 * 0.72 }, use: 1800,      // kg; 225 l in three tanks [V]
  power: { max: 347e3, lowSpeed: 330e3 /* est */, climb: 280e3 },                                        // W: 465 hp for take-off, 370 hp at 2,000 m [J]
  prop: { diameter: 2.46 /* [M] */, blades: 2, rpm: 2050 /* est: 3,100 rpm at the crank through the reduction gear */, groundIdle: 520 /* est */, efficiency: 0.79 /* est */ },
  limits: { vmo: 340 * kmh, vd: 720 * kmh /* [J] never exceed */, gearFlaps: 200 * kmh /* est */, g: [-3, 6] /* est */, gFlaps: [0, 3] /* est */, ceiling: 6600 },   // [J]
  speeds: { stallClean: 118 * kmh /* est */, stallLanding: 98 * kmh /* est, from the landing speed of 105 km/h [J] */, levelSeaLevel: 322 * kmh /* est */, level2500m: 340 * kmh, cruise: 332 * kmh, climbRate: 6.5, takeoffRun: 231, landingRun: 157, range: 865e3 },   // [J]
  deflection: { flaps: [20, 45], aileronUp: 24, aileronDown: 16, elevatorUp: 28, elevatorDown: 22, rudder: 28 },   // degrees, est from photographs
  aero: { cd0: 0.030, k: 0.058, cla: 4.7, clMax: 1.58, clMaxFlaps: 2.29, cdGear: 0.024, cdFlaps: 0.060, cdBrake: 0, rollRate: 90, pitchRate: 45 },   // est; cd0 from 340 km/h at 2,500 m, clMax from the landing speed at 1,800 kg
  sound: { blades: 2, diameter: 2.46, cylinders: 12, gear: 0.66 /* est */, maxRpm: 3100, idleRpm: 800, level: 1 }, gearTime: 9 /* s, est */, tailwheel: true,
};
export default P2_FLIGHT;
