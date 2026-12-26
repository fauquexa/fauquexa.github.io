// PC-7 MkII / MKX. Sources: [T] FOCA type certificate data sheet F 56-25 issue 10 (PC-7 MkII), https://www.bazl.admin.ch/dam/de/sd-web/vRsoGE5t1gVv/foca-f-56-25-10.pdf
//        [B] maker's brochure PC-7 MKX, https://www.pilatus-aircraft.com/assets/files/Pilatus-PC-7-MKX.pdf ; est = our own estimate
const kt = 0.514444, ft = 0.3048;
export const PC7MK2_FLIGHT = {
  name: 'Pilatus PC-7 MKX', engine: 'Pratt & Whitney Canada PT6A-25C',
  span: 10.46, length: 10.26, height: 3.26, wingArea: 16.28, crew: 2,                                        // [B]
  mass: { empty: 1750 /* est */, aerobatic: 2350, max: 2850, fuel: 518 * 0.806 }, use: 2250,                // kg [T]; 518 l usable; use: est, two crew and part fuel
  power: { max: 522e3, climb: 522e3, cruise: 522e3 },                                                       // W: 700 shp take-off, climb and cruise [T]
  prop: { diameter: 2.438, blades: 4, count: 1, rpm: 2040, groundIdle: 1200 /* est */, efficiency: 0.82 /* est */ },   // Hartzell HC-D4N-2D or -2E with D 9512A blades [T]
  limits: { vmo: 300 * kt, mmo: 0.60, vd: 340 * kt /* est */, va: 210 * kt, gearFlaps: 150 * kt, g: [-3.5, 7], gUtility: [-2.25, 4.5], gFlaps: [0, 2], ceiling: 25000 * ft },   // [T], gFlaps [B]
  speeds: { stallClean: 77 * kt /* est, as the PC-9 */, stallLanding: 69 * kt, levelSeaLevel: 240 * kt, level10000ft: 251 * kt, climbRate: 2675 * ft / 60 },   // [B]
  deflection: { flaps: [23, 50], aileronUp: 20, aileronDown: 11, elevatorUp: 18.5, elevatorDown: 16, rudder: 24, airbrake: 70 /* est, as the PC-9 */ },        // degrees [T]
  aero: { cd0: 0.0217, k: 0.055, cla: 5.0, clMax: 1.47, clMaxFlaps: 1.83, cdGear: 0.022, cdFlaps: 0.050, cdBrake: 0.045, rollRate: 140, pitchRate: 55 },   // est; cd0 checked against the level speed at sea level
  sound: { blades: 4, diameter: 2.438, bladeHz: 75.77 /* of the recorded loop */, idleNg: 0.55, level: 2.3 }, gearTime: 6 /* s, est */,
};
export default PC7MK2_FLIGHT;
