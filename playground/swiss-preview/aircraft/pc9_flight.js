// PC-9(M). Sources: [T] FOCA type certificate data sheet F 56-32 issue 4, https://www.bazl.admin.ch/dam/en/sd-web/vOWjVGQ1il84/pc-9_m_tcds_f56-32_4.pdf
//        [W] https://en.wikipedia.org/wiki/Pilatus_PC-9 ; est = our own estimate
const kt = 0.514444, ft = 0.3048;
export const PC9_FLIGHT = {
  name: 'Pilatus PC-9(M)', engine: 'Pratt & Whitney Canada PT6A-62',
  span: 10.125, length: 10.14, height: 3.26, wingArea: 16.29, crew: 2,                                       // [W]
  mass: { empty: 1725, aerobatic: 2350, max: 3200, fuel: 518 * 0.806 }, use: 2250,                           // kg [T], empty [W]; 518 l usable; use: est, two crew and part fuel
  power: { max: 708e3, climb: 671e3, cruise: 671e3 },                                                       // W: 950 shp take-off, 900 shp climb and cruise [T]
  prop: { diameter: 2.438, blades: 4, count: 1, rpm: 2000, groundIdle: 1200 /* est */, efficiency: 0.82 /* est */ },   // Hartzell HC-D4N-2A / D9512A [T]
  limits: { vmo: 320 * kt, mmo: 0.65, vd: 360 * kt /* est */, va: 205 * kt, gearFlaps: 150 * kt, g: [-3.5, 7], gUtility: [-2.25, 4.5], gFlaps: [0, 3] /* est */, ceiling: 25000 * ft },   // [T]
  speeds: { stallClean: 77 * kt, stallLanding: 69 * kt, levelSeaLevel: 270 * kt /* est */, level25000ft: 300 * kt, climbRate: 4090 * ft / 60 },   // stall at 2350 kg [T]; level speed at 25,000 ft and climb [W]
  deflection: { flaps: [23, 50], aileronUp: 20, aileronDown: 11, elevatorUp: 18.5, elevatorDown: 16, rudder: 24, airbrake: 70 },        // degrees [T]
  aero: { cd0: 0.0245, k: 0.055, cla: 5.0, clMax: 1.47, clMaxFlaps: 1.83, cdGear: 0.022, cdFlaps: 0.050, cdBrake: 0.045, rollRate: 150, pitchRate: 55 },   // est; clMax follow from the stall speeds, cd0 from the level speed
  sound: { blades: 4, diameter: 2.438, bladeHz: 75.77 /* of the recorded loop */, idleNg: 0.55, level: 1 }, gearTime: 6 /* s, est */,
};
export default PC9_FLIGHT;
