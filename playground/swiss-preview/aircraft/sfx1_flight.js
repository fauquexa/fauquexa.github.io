// Smartflyer SFX1, hybrid-electric four-seater with the propeller on the fin. Same fields as PC12_FLIGHT, SI units.
// [P] published by the maker or quoted from them by the press (list: sfx1.md); [M] measured on photographs, scale from the main tyres (15 x 6.00-6);
// est = our own estimate. The aircraft was rolled out on 6 November 2024; we know of no confirmed flight, so no figure here is a flight-test result.
const kt = 0.514444;
export const SFX1_FLIGHT = {
  name: 'Smartflyer SFX1', engine: 'Electric motor, Rotax 914 as range extender',
  span: 14.0 /* [M] */, length: 9.2 /* [M] */, height: 3.7 /* [M], propeller tip */, wingArea: 14.4 /* [M] */, crew: 1, seats: 4,
  mass: { empty: 1000 /* [P] about */, max: 1400 /* [P] */, fuel: 60 /* est */ }, use: 1300 /* est */,
  power: { max: 160e3 /* [P] take-off */, climb: 120e3 /* est */, cruise: 55e3 /* [P] 50 to 60 kW */ },
  prop: { diameter: 2.18 /* [M] */, blades: 3, count: 1, rpm: 2300 /* est */, groundIdle: 0, efficiency: 0.83 /* est */ },
  limits: { vmo: 175 * kt /* est */, vd: 200 * kt /* est */, va: 110 * kt /* est */, gearFlaps: 95 * kt /* est */, g: [-1.5, 3.8] /* est */, ceiling: 4500 /* est */ },
  speeds: { cruise: 120 * kt /* [P] */, levelSeaLevel: 168 * kt /* est */, stallLanding: 50 * kt /* est */, stallClean: 60 * kt /* est */, climbRate: 5 /* est */, takeOffRoll: 380 /* est */, range: 800e3 /* [P] */ },
  deflection: { flaps: [15, 35], aileronUp: 20, aileronDown: 14, elevatorUp: 12, elevatorDown: 6, rudder: 24, noseWheel: 25 },   // degrees, est
  aero: { cd0: 0.0205, k: 0.0290, cla: 5.4, clMax: 1.55, clMaxFlaps: 2.20, cdGear: 0, cdFlaps: 0.055, rollRate: 60, pitchRate: 32 },   // est; cd0 from 120 kt with 55 kW
  sound: { blades: 3, diameter: 2.18, bladeHz: 75.77, idleNg: 0.3, level: 3.6 }, fixedGear: true, gearTime: 0,
};
export default SFX1_FLIGHT;
