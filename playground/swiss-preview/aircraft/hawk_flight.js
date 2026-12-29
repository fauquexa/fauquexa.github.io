// Flight model data of the BAe Hawk T.66, same fields as P16_FLIGHT. SI units. 'pub' = published figures of the Hawk 60 series, 'est' = own estimate, 'pho' = measured in photographs.
const kt = 0.514444, kmh = 1 / 3.6, D = 180 / Math.PI;
export const HAWK_FLIGHT = {
  name: 'BAe Hawk T.66', engine: 'Rolls-Royce/Turbomeca Adour 861',
  span: 9.39, length: 11.17, height: 3.99, wingArea: 16.69,                                                       // pub
  mass: { empty: 4010, max: 5700 /* trainer, no stores */, fuel: 1340 }, use: 5150 /* est */,                     // kg, pub
  thrust: { max: 25400 },                                                                                         // N, 5700 lbf, pub, no reheat
  limits: { vmo: 550 * kt /* est */, mmo: 0.88 /* pub, level */, vd: 575 * kt /* pub */, gearFlaps: 200 * kt /* est */, g: [-4, 8] /* pub */, gFlaps: [0, 4] /* est */, ceiling: 14000 /* est */ },
  speeds: { stallClean: 113 * kt /* est */, stallLanding: 96 * kt /* pub */, levelSeaLevel: 1000 * kmh, cruise: 430 * kt, climbRate: 59, takeoffRun: 550, landingRun: 500 },   // est around pub
  deflection: { flaps: [25, 50], aileron: 12, tailUp: 15, tailDown: 6.6, rudder: 20, airbrake: 60 },              // degrees, est
  aero: { cd0: 0.0205, k: 0.076, cla: 4.5, clMax: 1.45, clMaxFlaps: 2.00, cdGear: 0.030, cdFlaps: 0.075, cdBrake: 0.055, cdWave: 0.060, waveMach: [0.82, 1.02], rollRate: 170, pitchRate: 26, aStall: 0.34 * D },   // est
  sound: { idle: 0.42 /* est */, level: 1.15 }, gearTime: 5 /* s, est */,
};
export default HAWK_FLIGHT;
