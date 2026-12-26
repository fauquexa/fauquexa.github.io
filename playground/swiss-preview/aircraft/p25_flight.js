// Flight model data of the Dornier Altenrhein P-25.11, same fields as PC24_FLIGHT. SI units. The aircraft was never built: every figure is a project figure or an estimate.
// [B] table 8 (P-25.11, July 1947) in Georges Bridel, Schweizerische Strahlflugzeuge und Strahltriebwerke, Schweizerische Bauzeitung 94 (1976), p. 140; [M] measured on this model; est = estimated
const kt = 0.514444, kmh = 1 / 3.6;
export const P25_FLIGHT = {
  name: 'Dornier Altenrhein P-25.11', engine: '2 x Sulzer D-90 (project)',
  span: 12.0 /* [B] */, length: 14.5, height: 4.0 /* [M] */, wingArea: 32 /* [M], aspect ratio 4.5 in [B] */,
  mass: { empty: 5400 /* est */, max: 8200 /* [B] */, fuel: 2000 /* est */ }, use: 7400 /* est */,          // kg
  thrust: { max: 58840 /* 2 x 3000 kp [B] */ },                                                             // N, both engines, static at sea level
  limits: { vmo: 1120 * kmh /* est */, mmo: 0.90 /* [B] */, vd: 1180 * kmh /* est */, gearFlaps: 210 * kt /* est */, g: [-4, 8] /* est */, gFlaps: [0, 3] /* est */, ceiling: 15000 /* est */ },
  speeds: { stallClean: 228 * kmh /* est */, stallLanding: 172 * kmh /* est, near the 165 km/h given for the P-25.20 of 1948 */, levelSeaLevel: 1120 * kmh, cruise: 420 * kt /* est */, climbRate: 80 /* est */, takeoffRun: 450 /* est */, landingRun: 430 /* est */ },
  deflection: { flaps: [15, 28, 42], aileronUp: 18, aileronDown: 14, aileronDroop: 14, elevatorUp: 22, elevatorDown: 14, rudder: 22, airbrake: 56 },   // degrees, est
  aero: { cd0: 0.0155, k: 0.080, cla: 4.2, clMax: 1.15, clMaxFlaps: 1.95, cdGear: 0.024, cdFlaps: 0.080, cdBrake: 0.055, rollRate: 130, pitchRate: 30 },   // est
  sound: { idle: 0.34 /* est */, level: 1.10 }, gearTime: 7 /* s, est */,
};
export default P25_FLIGHT;
