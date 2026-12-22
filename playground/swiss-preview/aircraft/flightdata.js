// Flight data. Published values carry their source; 'est' marks an own estimate.
// Sources: [T] type certificate data sheet FOCA F 56-35 issue 9, https://www.bazl.admin.ch/dam/de/sd-web/MhjFsi9OMf7P/PC_21_TCDS_F56-35_issue_9.pdf
//          [F] Pilatus PC-21 fact sheet, https://oldwww.pilatus-aircraft.com/data/document/Pilatus-Aircraft-Ltd-PC-21-Factsheet.pdf
const kt = 0.514444, ft = 0.3048;
export const PC21_FLIGHT = {
  name: 'Pilatus PC-21', engine: 'Pratt & Whitney Canada PT6A-68B',
  span: 9.11, length: 11.23, height: 3.75, wingArea: 15.22,                                             // [F]
  mass: { empty: 2280, aerobatic: 3100, max: 4250, fuel: 675 * 0.8 }, use: 3000,                         // kg [F]; fuel 675 l at 0.8 kg/l; use: est, one or two crew with part fuel
  power: { max: 1194e3, lowSpeed: 805e3, climb: 1063e3 },                                                // W: 1600 shp, 1080 shp at low speed, 1425 shp climb / cruise [T][F]
  prop: { diameter: 2.388, blades: 5, rpm: 2000, groundIdle: 1200 /* est */, efficiency: 0.82 /* est */ },  // Hartzell HC-E5A-2 / E9193 [T]
  limits: { vmo: 370 * kt, mmo: 0.72, vd: 420 * kt, gearFlaps: 180 * kt, g: [-4, 8], gUtility: [-2.5, 5], gFlaps: [0, 4], ceiling: 25000 * ft },   // [T]
  speeds: { stallClean: 92 * kt, stallLanding: 81 * kt, levelSeaLevel: 323 * kt, level10000ft: 337 * kt, climbRate: 4091 * ft / 60 },              // [F]
  deflection: { flaps: [20, 34], aileronUp: 17.5, aileronDown: 14, elevatorUp: 23, elevatorDown: 16, rudder: 28, airbrake: 65.5 },                  // degrees [T]
  aero: { cd0: 0.0222, k: 0.052, cla: 5.0, clMax: 1.46, clMaxFlaps: 1.88, cdGear: 0.022, cdFlaps: 0.045, cdBrake: 0.055, rollRate: 200, pitchRate: 60 },  // est; clMax follow from the stall speeds at 3100 kg, cd0 from the level speed; roll > 200 deg/s is the maker's claim [F]
  sound: { blades: 5, diameter: 2.388, bladeHz: 75.77, idleNg: 0.55, level: 1 },
};
// PC-24. Sources: [P] Pilatus "PC-24 Just the Facts", https://www.pilatus-aircraft.com/assets/files/PC-24-Just-The-Facts_2026-05-22-083119_osoc.pdf
//        [E] EASA type certificate data sheet A.594, https://www.easa.europa.eu/en/downloads/44366/en ; [C] placard in the cockpit (photograph)
export const PC24_FLIGHT = {
  name: 'Pilatus PC-24', engine: '2 x Williams International FJ44-4A-QPM',
  span: 17.00, length: 16.80, height: 5.30, wingArea: 30.91, crew: 2,                                       // [P]
  mass: { empty: 5243 /* basic operating weight */, max: 8500, landing: 7865, zeroFuel: 6650, fuel: 2705 }, use: 7000,   // kg [P][E]; use: est, four passengers and part fuel
  thrust: { max: 2 * 3420 * 4.44822, reserve: 2 * 3600 * 4.44822 },                                         // N: 3,420 lbf each, 3,600 with automatic thrust reserve [E]
  limits: { vmo: 290 * kt, mmo: 0.74, vd: 360 * kt, va: 187 * kt, gear: 250 * kt, flaps8: 200 * kt, flaps15: 200 * kt, flaps33: 175 * kt, g: [-1, 3] /* est, CS-23 commuter category */, ceiling: 45000 * ft },   // [E][C]
  speeds: { stallLanding: 82 * kt, cruiseMax: 440 * kt, climbRate: 3960 * ft / 60 },                        // cruise at 28,000 ft [P]
  deflection: { flaps: [8, 15, 33], aileronUp: 24, aileronDown: 15, elevatorUp: 22, elevatorDown: 15, rudder: 25, spoiler: 50 },   // flaps [E]; the others est
  aero: { cd0: 0.0225, k: 0.042, cla: 5.3, clMax: 1.55, clMaxFlaps: 2.27, cdGear: 0.020, cdFlaps: 0.055, cdBrake: 0.045, rollRate: 60, pitchRate: 20 },   // est; clMaxFlaps follows from the stall speed at the landing mass
  sound: { idle: 0.27 /* est */, level: 1 }, gearTime: 6 /* s, est */,
};
// PC-12 NGX (type PC-12/47E, MSN 2001 and up). Sources: [J] Pilatus "PC-12 NGX Just the Facts" (2024), https://oldwww.pilatus-aircraft.com/data/document/2024_PC-12_NGX_Just_The_Facts_6667f3a4e3383.pdf
//        [A] EASA type certificate data sheet A.089 issue 11, https://www.easa.europa.eu/en/downloads/7348/en
export const PC12_FLIGHT = {
  name: 'Pilatus PC-12 NGX', engine: 'Pratt & Whitney Canada PT6E-67XP',
  span: 16.28, length: 14.40, height: 4.26, wingArea: 25.81, crew: 1,                                        // [J]
  mass: { empty: 3086 /* basic operating weight */, max: 4740, landing: 4500, zeroFuel: 4100, fuel: 1227 }, use: 4200,    // kg [J][A]; use: est, four passengers and part fuel
  power: { max: 895e3, climb: 895e3, cruise: 820e3 },                                                       // W: 1200 shp take-off and climb, 1100 shp maximum cruise [A]
  prop: { diameter: 2.667, blades: 5, rpm: 1700, groundIdle: 1050 /* est */, efficiency: 0.85 /* est */ },  // Hartzell HC-E5A-31A / NC10245B [A]
  limits: { vmo: 240 * kt, mmo: 0.49, va: 166 * kt, gearOperate: 180 * kt, gearDown: 240 * kt, flaps15: 165 * kt, flaps40: 130 * kt, g: [-1.32, 3.3], gFlaps: [0, 2], ceiling: 30000 * ft },   // [A]; va depends on the mass (161 to 170 kt)
  speeds: { stallLanding: 67 * kt, cruiseMax: 290 * kt, climbRate: 1920 * ft / 60 },                        // cruise at 22,000 ft [J]
  deflection: { flaps: [15, 30, 40], aileronUp: 20, aileronDown: 14, elevatorUp: 25, elevatorDown: 15, rudder: 25 },   // flaps [A][J]; the others est
  aero: { cd0: 0.0234, k: 0.045, cla: 5.4, clMax: 1.60, clMaxFlaps: 2.35, cdGear: 0.018, cdFlaps: 0.050, rollRate: 55, pitchRate: 20 },   // est; clMaxFlaps follows from the stall speed at the landing mass, cd0 from the cruise speed
  sound: { blades: 5, diameter: 2.667, bladeHz: 75.77 /* of the recorded loop */, idleNg: 0.55, level: 1 }, gearTime: 6 /* s, est */,
};
export default { pc21: PC21_FLIGHT, pc24: PC24_FLIGHT, pc12: PC12_FLIGHT };
