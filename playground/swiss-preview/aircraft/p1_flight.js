// Flight model data of the Pilatus P-1, same fields as PC21_FLIGHT. SI units; est = estimated. The aircraft was never built: even the
// figures marked [E] are the paper estimates of the project, not measurements.
// [E] Roland Eichenberger, Pilatus Flugzeuge 1939-1989 (Stans 1989), quoted in https://en.wikipedia.org/wiki/Pilatus_P-1 and https://de.wikipedia.org/wiki/Pilatus_P-1
// [M] measured on the side view in https://www.pilatus-aircraft.com/en/pilatus/heritage
const kmh = 1 / 3.6;
export const P1_FLIGHT = {
  name: 'Pilatus P-1', engine: 'Argus As 10 E2',
  span: 9.20, length: 6.90, height: 2.10, wingArea: 12.7,                                                // [E]
  mass: { empty: 850, max: 1150, fuel: 110 * 0.72 /* est */ }, use: 1080,                                // kg [E]
  power: { max: 180e3, lowSpeed: 176e3 /* est */, climb: 160e3 /* est */ },                              // W: 240 hp [E]
  prop: { diameter: 2.385 /* [M] */, blades: 2, rpm: 2000 /* est: direct drive */, groundIdle: 560 /* est */, efficiency: 0.80 /* est */ },
  limits: { vmo: 325 * kmh, vd: 480 * kmh /* est */, gearFlaps: 180 * kmh /* est */, g: [-3, 6] /* est */, gFlaps: [0, 3] /* est */, ceiling: 6000 },   // [E]
  speeds: { stallClean: 97 * kmh /* est */, stallLanding: 82 * kmh /* est */, levelSeaLevel: 320 * kmh /* est */, level600m: 325 * kmh, cruise: 285 * kmh /* est */, climbRate: 6.5, takeoffRun: 210 /* est */, landingRun: 190 /* est */, range: 600e3 /* est */ },   // [E]
  deflection: { flaps: [20, 45], aileronUp: 24, aileronDown: 16, elevatorUp: 28, elevatorDown: 22, rudder: 28 },   // degrees, est
  aero: { cd0: 0.0235, k: 0.060, cla: 4.6, clMax: 1.46, clMaxFlaps: 2.05, cdGear: 0.026, cdFlaps: 0.060, cdBrake: 0, rollRate: 110, pitchRate: 55 },   // est; cd0 from 325 km/h at 600 m
  sound: { cylinders: 8, blades: 2, diameter: 2.385, maxRpm: 2000, idleRpm: 560, level: 1 }, gearTime: 7 /* s, est */, tailwheel: true,
};
export default P1_FLIGHT;
