// Flight data of the Pilatus PC-10 "Twin Projekt" (about 1970). The aircraft was never built: only the values marked [D] are published project data,
// everything else is an estimate ("est") from its size and from comparable types (de Havilland Canada DHC-6-300 with the same engines).
// [D] Wikipedia (de) "Pilatus PC-10", Pilatus Chronicle 2023 p. 9 (16 passengers, rear hatch), three-view on Wikimedia Commons. [E] engine: PT6A-27, 680 shp class
const kt = 0.514444, ft = 0.3048;
export const PC10_FLIGHT = {
  name: 'Pilatus PC-10', engine: '2 x Pratt & Whitney Canada PT6A-27', project: true,
  span: 19.00, length: 13.50, height: 6.08 /* [D] */, wingArea: 44.8 /* measured on the drawing */, crew: 2, seats: 16 /* [D] */,
  mass: { empty: 3200, max: 5600, landing: 5500, fuel: 1100 }, use: 4800,                                      // kg, est; payload "nearly two tonnes" [D]
  power: { max: 2 * 507e3, climb: 2 * 462e3, cruise: 2 * 440e3 },                                              // W: 680 shp each [E]; climb and cruise est
  prop: { count: 2, diameter: 2.59 /* measured on the drawing */, blades: 3, rpm: 2200, groundIdle: 1000, efficiency: 0.80 },   // est
  limits: { vmo: 170 * kt, va: 130 * kt, flaps20: 103 * kt, flaps40: 93 * kt, g: [-1.5, 3.2], gFlaps: [0, 2], ceiling: 25000 * ft },   // est
  speeds: { stallLanding: 52 * kt, stallClean: 66 * kt, cruiseMax: 170 * kt, climbRate: 1700 * ft / 60 },       // est
  deflection: { flaps: [10, 20, 40], aileronUp: 22, aileronDown: 15, elevatorUp: 25, elevatorDown: 18, rudder: 25 },   // est
  aero: { cd0: 0.044, k: 0.046, cla: 5.3, clMax: 1.60, clMaxFlaps: 2.60, cdGear: 0, cdFlaps: 0.070, rollRate: 45, pitchRate: 22 },   // est; the fixed undercarriage is in cd0
  fixedGear: true, gearTime: 1,
  sound: { blades: 3, diameter: 2.59, bladeHz: 75.77 /* of the recorded loop */, idleNg: 0.52, level: 1.1 },
};
export default PC10_FLIGHT;
