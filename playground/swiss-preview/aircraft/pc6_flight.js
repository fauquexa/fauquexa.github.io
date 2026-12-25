// Pilatus PC-6. Published values carry their source; 'est' marks an own estimate. Field names as PC21_FLIGHT.
// Sources: [T] FOCA type certificate data sheet F 56-10 issue 7, https://www.bazl.admin.ch/dam/it/sd-web/MhHgrj9FZ6uJ/pc-6_tcds_f56-107.pdf
//          [F] Pilatus PC-6 fact sheet, https://www.pc-6.com/vPilatus-Fact%20Sheet.pdf
const kt = 0.514444, ft = 0.3048;
const deflection = { flaps: [28, 38], aileronUp: 20, aileronDown: 13.5, elevatorUp: 30, elevatorDown: 25, rudder: 30, stabilizer: [-10, 2] };       // degrees [T]
export const PC6_FLIGHT = {
  name: 'Pilatus PC-6/B2-H4 Turbo-Porter', engine: 'Pratt & Whitney Canada PT6A-27',
  span: 15.87, length: 10.90, height: 3.20, wingArea: 30.15, crew: 1,                                       // [T]
  mass: { empty: 1400, max: 2800, landing: 2660, fuel: 640 * 0.8 }, use: 2200,                              // kg [T][F]; fuel 2 x 85 US gal at 0.8 kg/l; use: est
  power: { max: 410e3, lowSpeed: 410e3, climb: 410e3 },                                                     // W: 550 shp flat rated [T]
  prop: { diameter: 2.56, blades: 3, rpm: 2000, groundIdle: 1100 /* est */, efficiency: 0.80 /* est */ },   // Hartzell HC-B3TN-3D [T]
  limits: { vmo: 119 * kt, vd: 151 * kt /* vne */, va: 119 * kt, gearFlaps: 95 * kt, g: [-1.43, 3.58], gFlaps: [0, 2] /* est */, ceiling: 25000 * ft },   // [T]
  speeds: { stallClean: 58 * kt, stallLanding: 52 * kt, levelSeaLevel: 119 * kt, cruise: 125 * kt, climbRate: 1010 * ft / 60 },   // [F]
  deflection, aero: { cd0: 0.036, k: 0.050, cla: 5.2, clMax: 1.68, clMaxFlaps: 2.09, cdGear: 0, cdFlaps: 0.075, rollRate: 55, pitchRate: 28 },   // est; the lift coefficients follow from the stall speeds at 2,800 kg; the drag of the fixed undercarriage is part of cd0
  sound: { blades: 3, diameter: 2.56, bladeHz: 75.77, idleNg: 0.55, level: 1 }, fixedGear: true, gearTime: 0,
};
export const PC6_TURBO = { ...PC6_FLIGHT, name: 'Pilatus PC-6/B2-H2 Turbo-Porter', span: 15.20, wingArea: 28.50, mass: { empty: 1270, max: 2200, landing: 2200, fuel: 480 * 0.8 }, use: 1900, limits: { ...PC6_FLIGHT.limits, gearFlaps: 82 * kt, g: [-1.49, 3.72] }, speeds: { ...PC6_FLIGHT.speeds, stallClean: 52 * kt /* est */, stallLanding: 45 * kt /* est */ } };   // [T]
export const PC6_PISTON = {
  ...PC6_TURBO, name: 'Pilatus PC-6 Porter', engine: 'Lycoming GSO-480-B1A6, six cylinders, geared and supercharged', length: 10.20 /* est */,
  mass: { empty: 1230 /* est */, max: 1960, landing: 1960, fuel: 480 * 0.72 }, use: 1700, power: { max: 254e3, lowSpeed: 254e3, climb: 224e3 /* est */ },                                             // 340 hp at 3,400 rpm [T]
  prop: { diameter: 2.36, blades: 3, rpm: 2183, groundIdle: 550 /* est */, efficiency: 0.79 /* est */, gear: 0.642 }, sound: { piston: true, gear: 0.642, blades: 3, diameter: 2.36, maxRpm: 3400, idleRpm: 850, level: 1 },   // Hartzell, 93 in at most [T]; 77:120 reduction (est, as other geared engines of the family)
  speeds: { stallClean: 50 * kt /* est */, stallLanding: 42 * kt /* est */, levelSeaLevel: 112 * kt /* est */, cruise: 105 * kt /* est */, climbRate: 5.0 /* est */ },
};
// Undercarriage kits, weights [T] items 07 and 14: two EDO 58-4580 floats 256 kg in all, 146 kg more than the wheels they replace; ski installation 72.0 + 14.5 kg. No published speeds with floats or skis were found.
export const PC6_FLOAT = {
  ...PC6_PISTON, name: 'Pilatus PC-6 Porter on EDO 58-4580 floats', mass: { ...PC6_PISTON.mass, empty: 1230 + 146 /* est + [T] */ }, use: 1800,
  speeds: { stallClean: 51 * kt /* est */, stallLanding: 43 * kt /* est */, levelSeaLevel: 101 * kt /* est */, cruise: 94 * kt /* est */, climbRate: 3.7 /* est */ },
  aero: { ...PC6_PISTON.aero, cd0: .047 /* est: floats, struts and wires */, rollRate: 48 /* est */ },
};
export const PC6_SKI = {
  ...PC6_TURBO, name: 'Pilatus PC-6/B2-H2 Turbo-Porter on wheel-skis', mass: { ...PC6_TURBO.mass, empty: 1270 + 86.5 /* [T] */ }, use: 1950,
  speeds: { ...PC6_TURBO.speeds, stallClean: 52.5 * kt /* est */, stallLanding: 45.5 * kt /* est */, levelSeaLevel: 115 * kt /* est */, cruise: 120 * kt /* est */, climbRate: 970 * ft / 60 /* est */ },
  aero: { ...PC6_TURBO.aero, cd0: .040 /* est: skis and rigging */ },
};
export default PC6_FLIGHT;
