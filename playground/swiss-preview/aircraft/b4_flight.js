// Flight data of the Pilatus B4-PC11AF. Published values carry their source, 'est' marks an own estimate (more in b4.md).
// Sources: [S] Swiss Aerobatic Gliding Association, https://sagach.ch/pilatus-b4-pc11/ (from the LBA and FOCA data sheets)
//          [X] XCSoar PolarStore.cpp, https://github.com/XCSoar/XCSoar : polar of B4 PH-448 with fixed gear, measured at the Idaflieg meeting, Aalen 1973, 306 kg
//          [H] M. Hardy, Gliders and Sailplanes of the World, https://aviadejavu.ru/Site/Crafts/Craft32130.htm ; [W] https://en.wikipedia.org/wiki/Pilatus_B-4
const kmh = 1 / 3.6;
export const B4_FLIGHT = {
  name: 'Pilatus B4-PC11AF', engine: null, glider: true,
  span: 15.00, length: 6.57, height: 1.57, wingArea: 14.04, crew: 1,                                          // [W][S]
  mass: { empty: 240, aerobatic: 350, max: 350, fuel: 0 }, use: 330,                                            // kg [S]; use: est, one pilot with parachute
  thrust: { max: 0 }, power: { max: 0 },
  limits: { vne: 240 * kmh, vmo: 240 * kmh, va: 163 * kmh, tow: 180 * kmh /* aerotow [H] */, g: [-4.7, 7.0], ceiling: 8000 /* est, oxygen */ },   // [S]
  speeds: { stallClean: 60 * kmh, stallLanding: 62 * kmh /* est, airbrakes out */, bestGlide: 85 * kmh, minSink: 75 * kmh, approach: 95 * kmh /* est */, touchdown: 65 * kmh /* est */, towRelease: 110 * kmh /* est */ },   // [S]
  glide: { claimed: 35, claimedSink: 0.64, measured: 29.8 },                                                     // maker's 35:1 at 85 km/h and 0.64 m/s at 75 km/h [S]; "measured" follows from the polar below
  polar: { mass: 306, points: [[90 * kmh, -0.847], [126 * kmh, -1.644], [198 * kmh, -5.098]] },                  // m/s, m/s [X]
  deflection: { aileronUp: 25, aileronDown: 13, elevatorUp: 25, elevatorDown: 20, rudder: 30, airbrake: 0 },    // degrees, est (about +-20 deg of aileron can be seen on photographs)
  // cd0 and k fit the three measured points within 6 %; clMax follows from the stall speed at 350 kg; the rest est (it rolls lazily [S])
  aero: { cd0: 0.0112, k: 0.0250, cla: 5.6, clMax: 1.44, clMaxFlaps: 1.36, cdGear: 0.0012, cdFlaps: 0, cdBrake: 0.052, rollRate: 60, pitchRate: 45 },
  sound: { level: 1 }, gearTime: 1.6 /* s, pulled up by hand, est */,
};
export default B4_FLIGHT;
