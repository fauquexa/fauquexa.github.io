// Flight model data of Oskar Bider's Bleriot XI (tandem, 80 hp Gnome), same fields as PC21_FLIGHT. SI units; est = estimated.
// [V] Swiss Museum of Transport, Bleriot XI-b VHS-499, Bider's second machine of the same pattern: https://sammlung.verkehrshaus.ch/en/collection/item/118258/ (320 / 530 kg, 22.64 m2, 105 km/h, 3500 m, 250 km)
// [G] Swiss Museum of Transport, engine Gnome 7 N no. 2381 of the Alpine flight, VHS-494: https://sammlung.verkehrshaus.ch/en/collection/item/119548/ (80 hp, 1200 rpm, 86.6 kg)
// [M] measured on photographs, see bider.md
const kmh = 1 / 3.6;
export const BIDER_FLIGHT = {
  name: 'Blériot XI', engine: 'Gnome 7-cylinder rotary, 80 hp', fixedGear: true,
  span: 10.9 /* [M]; the museum lists 11.0 */, length: 8.38 /* [M]; museum 8.40 */, height: 2.67 /* [M] */, wingArea: 22.6,        // [V]
  mass: { empty: 320, max: 530, fuel: 60 /* est */ }, use: 460 /* est: Bider alone, light on fuel */,                                // kg [V]
  power: { max: 58.8e3, lowSpeed: 58.8e3, climb: 58.8e3 },                                                                          // W [G]
  prop: { diameter: 2.55 /* [M] */, blades: 2, count: 1, rpm: 1200, groundIdle: 640 /* est: blipping */, efficiency: 0.66 /* est */ },
  limits: { vmo: 120 * kmh /* est */, vd: 140 * kmh /* est */, gearFlaps: 120 * kmh, g: [-1, 2.5] /* est */, gFlaps: [0, 2.5], ceiling: 3500 },   // [V]
  speeds: { stallClean: 56 * kmh /* est */, stallLanding: 56 * kmh /* est */, levelSeaLevel: 105 * kmh, cruise: 95 * kmh /* est */, climbRate: 2.2 /* est */, takeoffRun: 80 /* est */, landingRun: 90 /* est, no brakes */, range: 250e3 },   // [V]
  deflection: { flaps: [0, 0], aileronUp: 5, aileronDown: 5 /* twist of the wing tip */, elevatorUp: 26, elevatorDown: 24, rudder: 28 },              // degrees, est
  aero: { cd0: 0.088, k: 0.085, cla: 4.0, clMax: 1.36, clMaxFlaps: 1.36, cdGear: 0, cdFlaps: 0, cdBrake: 0, rollRate: 22, pitchRate: 30 },       // est; cd0 from 105 km/h
  sound: { cylinders: 7, blades: 2, diameter: 2.55, maxRpm: 1200, idleRpm: 640, level: .5 }, gearTime: 1, tailwheel: true, noBrakes: true,
};
export default BIDER_FLIGHT;
