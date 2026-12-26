// Flight model data of the N-11 project (never built), same fields as P16_FLIGHT. SI units; est = estimated by us.
// [B] G. Bridel, Schweizerische Bauzeitung 92 (1974), no. 45, p. 1016: figures worked out by the designers in 1946. Nothing here was ever flown.
const kt = 0.514444, kmh = 1 / 3.6;
export const N11_FLIGHT = {
  name: 'N-11 (project of 1946)', engine: 'Escher Wyss EW-Koaxial 3000/4500 two-stream engine',
  span: 10.0, length: 13.0, height: 4.1 /* shape as drawn on shortened legs; [B] says 3.9 */, wingArea: 32.2 /* from the aspect ratio 3.1 [B]; our copy of the small drawing gives 29 to 30 */,
  mass: { empty: 3950 /* est */, max: 6530, fuel: 1750 /* est */ }, use: 5700,                                  // kg, take-off mass 5700 (6530) [B]
  thrust: { max: 44130 /* 4500 kp with additional burning */, dry: 29420 /* 3000 kp */ },                      // N static at sea level [B]
  limits: { vmo: 1120 * kmh, mmo: 0.95 /* est */, vd: 1160 * kmh /* est */, gearFlaps: 210 * kt /* est */, g: [-3.5, 7] /* est */, gFlaps: [0, 3] /* est */, ceiling: 15000 /* est */ },
  speeds: { stallClean: 108 * kt /* est */, stallLanding: 90 * kt /* est */, levelSeaLevel: 1120 * kmh, cruise: 430 * kt /* est */, climbRate: 133, takeoffRun: 150 /* with additional burning [B]; very optimistic */, landingRun: 500 /* est */ },   // speed and climb with additional burning [B]
  deflection: { flaps: [14, 28, 42], aileronUp: 20, aileronDown: 15, aileronDroop: 0, elevatorUp: 25, elevatorDown: 15, rudder: 25, airbrake: 58 },   // degrees, est
  aero: { cd0: 0.0175, k: 0.115, cla: 3.4, clMax: 0.92, clMaxFlaps: 1.34, cdGear: 0.022, cdFlaps: 0.075, cdBrake: 0.045, rollRate: 160, pitchRate: 32 },   // est
  sound: { idle: 0.34 /* est */, level: 1.15 }, gearTime: 6 /* s, est */,
};
export default N11_FLIGHT;
