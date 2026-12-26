// Flight model data of the EFW N-20.10 Aiguillon, same fields as PC24_FLIGHT. The real aircraft only hopped during taxi tests in 1952: everything about its flight is the
// value planned by the works, or estimated so that it flies as planned. SI units; est = estimated.
// [W] https://de.wikipedia.org/wiki/EFW_N-20 and https://en.wikipedia.org/wiki/EFW_N-20 (planned performance); [M] measured on this model
const kt = 0.514444, kmh = 1 / 3.6;
export const N20_FLIGHT = {
  name: 'EFW N-20.10 Aiguillon', engine: '4 x Swiss-Mamba',
  span: 12.6, length: 12.5, height: 4.2 /* on its wheels [M]; the published 3.13 m fits the airframe without gear */, wingArea: 54.0,                 // [W]
  mass: { empty: 6550, max: 9000, fuel: 1600 /* est */ }, use: 8500 /* est */,                                  // kg [W]
  thrust: { max: 58800 },                                                                                      // N static: 4 x 14.7 kN of the planned SM-05 engine [W]; the SM-01 fitted in 1952 gave about 4 x 6 kN, too little to fly
  limits: { vmo: 1000 * kmh, mmo: 0.90 /* est */, vd: 1050 * kmh /* est */, gearFlaps: 220 * kt /* est */, g: [-3, 7] /* est */, gFlaps: [0, 3] /* est */, ceiling: 11000 },          // [W]
  speeds: { stallClean: 100 * kt /* est */, stallLanding: 150 * kmh, levelSeaLevel: 1000 * kmh, cruise: 400 * kt /* est */, climbRate: 45 /* est */, takeoffRun: 900, landingRun: 500 },   // [W] planned
  deflection: { flaps: [25, 50, 74], elevatorUp: 20, elevatorDown: 14, aileronUp: 14, aileronDown: 12, elevonMax: 26, rudder: 24, airbrake: 74 },   // degrees, est; flaps and airbrake = shoulder flaps
  aero: { cd0: 0.0150, k: 0.125, cla: 3.0, clMax: 0.97, clMaxFlaps: 1.45, cdGear: 0.018, cdFlaps: 0.040, cdBrake: 0.034, rollRate: 130, pitchRate: 28 },   // est; clMax follows from the stall speeds at 8,500 kg, cd0 from the planned top speed
  sound: { idle: 0.36 /* est */, level: 1.15 }, gearTime: 7 /* s, est */,
};
export default N20_FLIGHT;
