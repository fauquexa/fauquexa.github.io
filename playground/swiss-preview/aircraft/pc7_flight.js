// Flight data of the PC-7 (turbo trainer, first series). SI units, speeds as indicated in m/s.
// Sources: [T] Swiss type certificate data sheet F 56-20, https://www.bazl.admin.ch/dam/en/sd-web/dvZoMJn2lxE3/F%2056-20.pdf ; [A] Swiss Air Force and PC-7 Team data (span, length, height, empty mass); the rest estimated ("est")
const kt = 0.514444, ft = 0.3048;
export const PC7_FLIGHT = {
  name: 'Pilatus PC-7', engine: 'Pratt & Whitney Canada PT6A-25A',
  span: 10.40, length: 9.775, height: 3.21, wingArea: 16.60, crew: 2,                                       // [A]
  mass: { empty: 1330, aerobatic: 1900, max: 2700, zeroFuel: 1664, fuel: 474 * 0.8 }, use: 1900,           // kg [T][A]; fuel 474 l usable at 0.8 kg/l
  power: { max: 410e3, lowSpeed: 410e3, climb: 410e3 },                                                     // W: 550 shp at 2200 rpm [T]
  prop: { diameter: 2.36, blades: 3, rpm: 2200, groundIdle: 1250 /* est */, efficiency: 0.80 /* est */ },   // Hartzell HC-B3TN-2 / T10173C-8 [T]
  limits: { vmo: 270 * kt, mmo: 0.55, vd: 300 * kt /* est */, va: 175 * kt, gearFlaps: 135 * kt, g: [-3, 6], gUtility: [-2.25, 4.5], gFlaps: [0, 2] /* est */, ceiling: 25000 * ft },   // [T]
  speeds: { stallClean: 71 * kt, stallLanding: 64 * kt, levelSeaLevel: 222 * kt, climbRate: 2150 * ft / 60 },   // est, at 1900 kg
  deflection: { flaps: [23, 50], aileronUp: 20, aileronDown: 11, elevatorUp: 18.5, elevatorDown: 16, rudder: 24 },   // degrees [T]
  aero: { cd0: 0.0255, k: 0.054, cla: 5.0, clMax: 1.38, clMaxFlaps: 1.70, cdGear: 0.024, cdFlaps: 0.060, cdBrake: 0, rollRate: 130, pitchRate: 55 },   // est; clMax follow from the stall speeds, cd0 from the level speed
  sound: { blades: 3, diameter: 2.36, bladeHz: 75.77 /* of the recorded loop */, idleNg: 0.55, level: 0.9 }, gearTime: 6 /* s, est */,
};
