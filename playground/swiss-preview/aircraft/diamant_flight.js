// Flight data of the FFA Diamant 16.5. Published values carry their source, 'est' marks an own estimate (more in diamant.md).
// Sources: [F] FFA, technical data for new Diamant sailplanes, March 1967; [M] FFA flight manual FV-818 (three-view); [T] FAA type certificate G13EU
const kmh = 1 / 3.6, kt = .5144;
export const DIAMANT_FLIGHT = {
  name: 'FFA Diamant 16.5', engine: null, glider: true,
  span: 16.50, length: 7.56, height: 1.35, wingArea: 13.3, crew: 1,                                           // [F]
  mass: { empty: 230, max: 410, fuel: 0 }, use: 350,                                                          // kg [F]; 350 kg is the weight of the published performance
  thrust: { max: 0 }, power: { max: 0 },
  limits: { vne: 130 * kt, vmo: 130 * kt, va: 80 * kt /* est */, vfe: 80 * kt /* est */, tow: 80 * kt /* aerotow and winch [T] */, g: [-2.65, 5.3] /* est, usual for the class */, ceiling: 8000 /* est, oxygen */ },   // [T]
  speeds: { stallClean: 65 * kmh /* est */, stallLanding: 60 * kmh /* est, flaps down */, bestGlide: 100 * kmh, minSink: 70 * kmh, approach: 95 * kmh /* est */, touchdown: 65 * kmh /* est */, towRelease: 110 * kmh /* est */ },   // [F]
  glide: { claimed: 42, claimedSink: 0.55, measured: 39.6 },                                                   // maker: 42:1 at 100 km/h, 0.55 m/s at 70 km/h [F]; "measured" follows from cd0 and k below
  polar: { mass: 350, points: [[70 * kmh, -0.55], [100 * kmh, -0.66], [160 * kmh, -2.0]] },                    // m/s, m/s [F]
  deflection: { aileronUp: 21, aileronDown: 9, elevatorUp: 10, elevatorDown: 10, rudder: 30, flap: 15, droop: .8 /* ailerons follow the flaps, est */, airbrake: 0 },    // degrees [T]
  // cd0 and k fit the three published points within 8 %; the rest est
  aero: { cd0: 0.0087, k: 0.0165, cla: 5.8, clMax: 1.30, clMaxFlaps: 1.52, cdGear: 0.0014, cdFlaps: 0.006, cdBrake: 0.060, rollRate: 45, pitchRate: 40 },
  sound: { level: .92 }, gearTime: 1.6 /* s, pulled up by hand, est */,
};
export default DIAMANT_FLIGHT;
