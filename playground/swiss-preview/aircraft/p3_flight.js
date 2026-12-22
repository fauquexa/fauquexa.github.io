// Pilatus P-3-05. Published values carry their source; 'est' marks an own estimate. Field names as PC21_FLIGHT.
// Sources: [V] Swiss Armed Forces, "Geschichte der Luftwaffe, ausgemusterte Mittel", section 1.11, https://www.vtg.admin.ch/dam/de/sd-web/5R5TuTlao8Qv/Geschichte_LW_ausgemusterte_Mittel_DE.pdf
//          [J] Jane's All the World's Aircraft 1958-59 (P-3-03) as quoted in https://en.wikipedia.org/wiki/Pilatus_P-3
//          [O] P-3 owners, https://pilatusp-3.com/2007/08/25/pilatus-p3-data/ (they give 1,240 kg empty and 1,575 kg gross for aircraft in civil use)
//          [L] Lycoming O-435 family, https://en.wikipedia.org/wiki/Lycoming_O-435
export const P3_FLIGHT = {
  name: 'Pilatus P-3-05', engine: 'Lycoming GO-435-C2A2, six cylinders, geared',
  span: 10.40, length: 8.75, height: 3.05, wingArea: 16.50,                                               // [V]; Jane's gives 16.55
  mass: { empty: 1190, aerobatic: 1415, max: 1530, fuel: 160 * 0.72 }, use: 1450,                          // kg [V]; aerobatic = normal mass and fuel 160 l [J], 0.72 kg/l; use: est, two crew and part fuel
  power: { max: 194e3, lowSpeed: 194e3, climb: 177e3 },                                                   // W: 260 hp at 3,400 rpm for take-off [J][L], 240 PS at 3,000 rpm rated [V]
  prop: { diameter: 2.13, blades: 3, rpm: 2183, groundIdle: 520 /* est */, efficiency: 0.80 /* est */, gear: 0.642 /* 77:120, GO-435-C2 */, pitch: [15, 33] },   // Hartzell HC-83, constant speed [V]
  limits: { vmo: 310 / 3.6 * 1.25 /* est */, vd: 500 / 3.6, gearFlaps: 200 / 3.6, g: [-3, 6], gFlaps: [0, 2.5] /* est */, ceiling: 5000 },   // gear and flap speed, g limits [O]; vne 500 km/h [J][O]; service ceiling 5,000 m [V]
  speeds: { stallClean: 113 / 3.6 /* est */, stallLanding: 100 / 3.6, levelSeaLevel: 310 / 3.6, cruise: 252 / 3.6, climbRate: 6.6 },   // [J][V]
  deflection: { flaps: [20, 40], aileronUp: 20, aileronDown: 14, elevatorUp: 26, elevatorDown: 18, rudder: 26 },   // est
  aero: { cd0: 0.0215, k: 0.062, cla: 4.7, clMax: 1.42, clMaxFlaps: 1.78, cdGear: 0.022, cdFlaps: 0.055, rollRate: 95, pitchRate: 45 },   // est; clMaxFlaps from the stall speed at 1,415 kg, cd0 from the level speed at sea level
  sound: { gear: 0.642, blades: 3, diameter: 2.13, maxRpm: 3400, idleRpm: 810, level: 1 }, gearTime: 6 /* s, est */,
};
export default P3_FLIGHT;
