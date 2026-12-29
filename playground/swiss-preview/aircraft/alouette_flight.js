// Flight data of the Alouette III (SE 3160 / SA 316) for the helicopter physics. SI units; est = estimated or derived, not taken from a source.
// [P] published figures of the type   [M] measured on photographs of the Swiss aircraft
const kmh = 1 / 3.6, kt = 0.514444, hp = 745.7;
export const ALOUETTE_FLIGHT = {
  name: 'Sud Aviation SA 316 Alouette III', engine: 'Turbomeca Artouste IIIB', helicopter: true, engines: 1,
  rotor: { diameter: 11.02 /* [P] */, blades: 3, rpm: 353 /* [P] */, chord: 0.35 /* [P] */, clockwise: true /* seen from above, as on all French helicopters */, hub: [0, 1.62, -0.06] /* from the centre of gravity */,
    tailDiameter: 1.91 /* [P] */, tailBlades: 3, tailRpm: 2001 /* [P] */, tail: [0.28, 0.55, 6.32] },
  length: 10.17 /* nose to tail rotor [P] */, lengthRotor: 12.84 /* [P] */, height: 3.0 /* [P] */, width: 2.6 /* wheel track [P] */, span: 11.02,
  mass: { empty: 1143 /* [P] */, max: 2200 /* [P] */, fuel: 450 /* 575 l [P] */ }, use: 1750 /* est: two pilots, half fuel, equipment */,
  power: { max: 570 * hp /* 870 hp turbine limited to 570 [P] */, continuous: 542 * hp /* est */, oneEngine: 0, engines: 870 * hp /* [P] */, hover: 300e3 /* est, at 1,750 kg low down */ },
  limits: { vne: 210 * kmh /* [P] */, vnePowerOff: 170 * kmh /* est */, ceiling: 4000 /* [P] */, climb: 5.5 /* est, light */, descent: 8 /* est */, sideways: 30 * kt /* est */, g: [-0.5, 2.5] /* est */ },
  speeds: { cruise: 185 * kmh /* [P] */, bestClimb: 55 * kt /* est */, max: 210 * kmh /* [P] */, climbRate: 4.3 /* [P] at full weight */, range: 480e3 /* [P] */ },
  attitude: { hoverPitch: 3 /* degrees nose up, est */, hoverRoll: 2 /* right side low, est */, maxPitch: 30, maxRoll: 55, discTilt: 6 /* degrees at full cyclic, as drawn */ },
  fixedGear: true, gearTime: 0, spinUp: 26 /* s, est */, sound: { rpm: 353, blades: 3, tailRpm: 2001, tailBlades: 3, level: 1 },
};
export default ALOUETTE_FLIGHT;
