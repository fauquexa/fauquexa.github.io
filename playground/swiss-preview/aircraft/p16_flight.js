// Flight model data of the FFA P-16 Mk III, same fields as PC24_FLIGHT. SI units; est = estimated.
// [W] table in https://de.wikipedia.org/wiki/FFA_P-16 (after "Die Flugzeuge der Welt", 1960) and https://en.wikipedia.org/wiki/FFA_P-16 ; [M] measured on this model
const kt = 0.514444, kmh = 1 / 3.6;
export const P16_FLIGHT = {
  name: 'FFA P-16 Mk III', engine: 'Armstrong Siddeley Sapphire ASSa.7',
  span: 11.15, length: 14.24, height: 4.26, wingArea: 30.0,                                                    // [W]
  mass: { empty: 7040, max: 11720, fuel: 2000 /* internal and tip tanks, est */ }, use: 9000 /* est */,        // kg [W]
  thrust: { max: 48950 },                                                                                      // N static at sea level, no reheat [W]
  limits: { vmo: 1118 * kmh, mmo: 0.95 /* est; faster in a dive */, vd: 1160 * kmh /* est */, gearFlaps: 230 * kt /* est */, g: [-3.75, 7] /* est */, gFlaps: [0, 3] /* est */, ceiling: 14000 },   // [W]
  speeds: { stallClean: 125 * kt /* est */, stallLanding: 179 * kmh, levelSeaLevel: 1118 * kmh, cruise: 430 * kt /* est */, climbRate: 65, takeoffRun: 560, landingRun: 300 /* with the brake parachute; 420 without */ },   // [W]
  deflection: { flaps: [15, 30, 48], aileronUp: 18, aileronDown: 14, aileronDroop: 16, elevatorUp: 24, elevatorDown: 14, rudder: 24, airbrake: 47 },   // degrees, est
  aero: { cd0: 0.0180, k: 0.090, cla: 3.7, clMax: 1.14, clMaxFlaps: 1.94, cdGear: 0.024, cdFlaps: 0.085, cdBrake: 0.045, rollRate: 150, pitchRate: 32 },   // est; clMax follows from the stall speeds at 9,000 kg, cd0 from the speed at sea level
  sound: { idle: 0.36 /* est */, level: 1.15 }, gearTime: 6 /* s, est */,
};
export default P16_FLIGHT;
