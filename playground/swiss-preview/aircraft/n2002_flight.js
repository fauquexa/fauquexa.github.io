// Flight model data of the EFW N-20.02 Arbalete, same fields as PC24_FLIGHT. It flew 91 times between 16 November 1951 and 10 May 1954. SI units; est = estimated.
// [A] https://all-aero.com/2024/12/19/efw-n-20-aiguillon-n-20-01-n-20-2-arbalete (its wing area of 12.63 m2 does not fit the measured plan; 19.1 m2 is that of the glider of the same span)
// [W] https://de.wikipedia.org/wiki/EFW_N-20 and https://en.wikipedia.org/wiki/EFW_N-20; [M] measured on this model
const kt = 0.514444, kmh = 1 / 3.6;
export const N2002_FLIGHT = {
  name: 'EFW N-20.02 Arbalete', engine: '4 x Turbomeca Pimene',
  span: 7.56, length: 7.53, height: 2.3, wingArea: 19.1,                                                        // [W]
  mass: { empty: 1540, max: 1800, fuel: 160 /* est */ }, use: 1740 /* est */,                                   // kg [A]
  thrust: { max: 3920 },                                                                                       // N static: 4 x 0.98 kN [W]
  limits: { vmo: 750 * kmh, mmo: 0.75 /* est */, vd: 780 * kmh /* est */, gearFlaps: 170 * kt /* est */, g: [-3, 6] /* est */, gFlaps: [0, 3] /* est */, ceiling: 8000 },              // [W]
  speeds: { stallClean: 78 * kt /* est */, stallLanding: 71 * kt /* est */, levelSeaLevel: 720 * kmh, cruise: 570 * kmh, climbRate: 5 /* [A] */, takeoffRun: 900 /* est */, landingRun: 700 /* est */ },   // [W] top and cruising speed
  deflection: { flaps: [8, 14, 20], elevatorUp: 20, elevatorDown: 14, aileronUp: 14, aileronDown: 12, elevonMax: 26, rudder: 24, airbrake: 0 },   // degrees, est
  aero: { cd0: 0.0086, k: 0.125, cla: 3.0, clMax: 0.90, clMaxFlaps: 1.09, cdGear: 0.020, cdFlaps: 0.030, cdBrake: 0, rollRate: 150, pitchRate: 32 },   // est; cd0 from the top speed and the thrust, clMax from the stall speeds
  sound: { idle: 0.40 /* est */, level: 1.0 }, gearTime: 6 /* s, est */,
};
export default N2002_FLIGHT;
