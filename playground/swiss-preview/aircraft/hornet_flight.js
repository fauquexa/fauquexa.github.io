// Flight data of the McDonnell Douglas F/A-18C Hornet (Swiss Air Force, F404-GE-402 engines).
// [W] https://en.wikipedia.org/wiki/McDonnell_Douglas_F/A-18_Hornet , [E] https://en.wikipedia.org/wiki/General_Electric_F404 , [N] NASA/TP-97-206539 (dimensions) https://ntrs.nasa.gov/citations/19980007172 ; est = own estimate
const kt = .514444, ft = .3048;
export const HORNET_FLIGHT = {
  name: 'McDonnell Douglas F/A-18C Hornet', engine: '2 x General Electric F404-GE-402 with afterburner',
  span: 11.43, length: 17.07, height: 4.66, wingArea: 37.16, crew: 1,                                            // [W][N]
  mass: { empty: 10433, max: 23541, fuel: 4900 /* internal, about */ }, use: 14500 /* est, clean with internal fuel */,   // kg [W]
  thrust: { dry: 2 * 48900, max: 2 * 78700, idle: .05 },                                                         // N, sea level, without and with afterburner [E]
  limits: { vmo: 740 * kt /* est */, mmo: 1.8, vd: 800 * kt /* est */, gearFlaps: 250 * kt, g: [-3, 7.5], gFlaps: [0, 2] /* est */, ceiling: 50000 * ft },   // [W], est where marked
  speeds: { stallClean: 125 * kt /* est */, stallLanding: 108 * kt /* est */, levelSeaLevel: 690 * kt /* est */, cruise: 570 * kt, climbRate: 50000 * ft / 60, takeoffRun: 430 /* est */, landingRun: 850 /* est */, range: 2017e3 },   // [W], est where marked
  deflection: { flaps: 45, slats: 34, aileronUp: 25, aileronDown: 42, aileronDroop: 42, tailUp: 24, tailDown: 10.5, rudder: 30, airbrake: 60, rate: 60 },   // degrees; HARV reports of NASA
  aero: { cd0: .0220, k: .125, cla: 4.2, clMax: 1.75, clMaxFlaps: 2.05, cdGear: .030, cdFlaps: .055, cdBrake: .045, cdWave: .028, waveMach: [.92, 1.12], rollRate: 200, pitchRate: 30 },   // est
  gearTime: 5 /* est */, sound: { idle: .55, level: 1.25 },
};
