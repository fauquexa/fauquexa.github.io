// Flight data of the Northrop F-5E Tiger II (Swiss Air Force).
// [M] USAF museum fact sheet https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/ , [W] https://en.wikipedia.org/wiki/Northrop_F-5 , https://en.wikipedia.org/wiki/General_Electric_J85 ; est = own estimate
const kt = .514444, ft = .3048;
export const TIGER_FLIGHT = {
  name: 'Northrop F-5E Tiger II', engine: '2 x General Electric J85-GE-21 with afterburner',
  span: 8.13, length: 14.45, height: 4.07, wingArea: 17.28, crew: 1,                                              // [W]
  mass: { empty: 4349, max: 11187, fuel: 2000 /* est, internal */ }, use: 6400 /* est, clean with internal fuel */,  // kg [W]
  thrust: { dry: 2 * 15500, max: 2 * 22000, idle: .05 },                                                          // N, sea level, without and with afterburner [W]
  limits: { vmo: 710 * kt, mmo: 1.6, vd: 750 * kt /* est */, gearFlaps: 230 * kt /* est */, g: [-3, 7.33], gFlaps: [0, 4] /* est */, ceiling: 51800 * ft },   // [W], est where marked
  speeds: { stallClean: 150 * kt /* est */, stallLanding: 124 * kt, levelSeaLevel: 640 * kt /* est */, cruise: 500 * kt, climbRate: 34500 * ft / 60, takeoffRun: 610, landingRun: 760, range: 2480e3 },   // stall, climb [W]; runs, cruise est
  deflection: { flaps: 20, slats: 24, aileronUp: 35, aileronDown: 25, tailUp: 17, tailDown: 5, rudder: 30, airbrake: 45, rate: 90 },   // degrees; [W] and est
  aero: { cd0: .0200, k: .13, cla: 3.6, clMax: 1.10, clMaxFlaps: 1.45, cdGear: .030, cdFlaps: .035, cdBrake: .045, cdWave: .025, waveMach: [.92, 1.12], rollRate: 220, pitchRate: 26 },   // est
  gearTime: 6 /* est */, sound: { idle: .48, level: 1 },
};
