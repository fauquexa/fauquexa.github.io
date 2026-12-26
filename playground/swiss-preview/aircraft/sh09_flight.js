// Flight data of the SKYe SH09 (later Leonardo AW09) for the helicopter physics. SI units; est = estimated or derived, not taken from a source.
// [K] figures published by the maker and quoted by the press for the prototypes and the planned series aircraft   [M] measured on photographs of HB-ZXC
const kmh = 1 / 3.6, kt = 0.514444, hp = 745.7;
export const SH09_FLIGHT = {
  name: 'Marenco / Kopter SKYe SH09', engine: 'Honeywell HTS900', helicopter: true, engines: 1,
  rotor: { diameter: 10.96 /* [M], published as 11 m */, blades: 5, rpm: 372 /* est: tip speed 213 m/s */, chord: 0.30 /* est from [M] */, clockwise: true /* seen from above: read off the swept tips of the parked blades */, hub: [0, 1.842, -0.045] /* from the centre of gravity */,
    tailDiameter: 1.2 /* [K], [M] 1.22 */, tailBlades: 10, tailRpm: 3100 /* est: tip speed 195 m/s */, tail: [0.03, 0.735, 6.35] },
  length: 10.63 /* nose to ring [M] */, lengthRotor: 13.13 /* [K] */, height: 3.46 /* skids to top of the fin [M]; 3.74 published */, width: 3.14 /* stabiliser [M] */, span: 10.96,
  mass: { empty: 1300 /* [K] */, max: 2650 /* [K] */, fuel: 600 /* est: 750 l [K] */ }, use: 2150 /* est: two pilots, test equipment, half fuel */,
  power: { max: 1020 * hp /* turbine at take-off [K] */, continuous: 780 * hp /* est */, oneEngine: 0, engines: 1020 * hp /* [K] */, hover: 360e3 /* est, at 2,150 kg low down */ },
  limits: { vne: 280 * kmh /* [K] */, vnePowerOff: 200 * kmh /* est */, ceiling: 6100 /* [K] */, climb: 10 /* est */, descent: 9 /* est */, sideways: 40 * kt /* est */, g: [-0.5, 3] /* est */ },
  speeds: { cruise: 260 * kmh /* [K] */, bestClimb: 62 * kt /* est */, max: 270 * kmh /* est */, climbRate: 10 /* est */, range: 800e3 /* [K] */ },
  attitude: { hoverPitch: 3 /* degrees nose up, est */, hoverRoll: 2 /* right side low, est: the rotor turns the other way round than on the Rega helicopter */, maxPitch: 30, maxRoll: 60, discTilt: 6 /* degrees at full cyclic, as drawn */ },
  fixedGear: true, gearTime: 0, spinUp: 22 /* s, est */, sound: { rpm: 372, blades: 5, tailRpm: 3100, tailBlades: 10, level: .85 },
};
export default SH09_FLIGHT;
