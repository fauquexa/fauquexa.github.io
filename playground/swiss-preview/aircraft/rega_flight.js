// Flight data of Rega's AW109SP "Da Vinci" for the helicopter physics. SI units; est = estimated or derived, not taken from a source.
// [E] EASA type certificate data sheet EASA.R.005, AW109SP   [L] figures of the maker as commonly quoted, not checked against the flight manual   [M] measured on photographs
const kmh = 1 / 3.6, kt = 0.514444, ft = 0.3048, hp = 745.7;
export const REGA_FLIGHT = {
  name: 'AgustaWestland AW109SP Da Vinci', engine: 'Pratt & Whitney Canada PW207C', helicopter: true, engines: 2,
  rotor: { diameter: 10.83 /* [E] */, blades: 4, rpm: 384 /* [E] 100 % of the family */, chord: 0.336 /* [M] */, clockwise: false /* seen from above */, hub: [0, 1.90, 0] /* from the centre of gravity */,
    tailDiameter: 1.94 /* [E] */, tailBlades: 2, tailRpm: 2085 /* est: figure of the family */, tail: [-0.42, 0.962, 6.55] },
  length: 11.66 /* fuselage [E] */, lengthRotor: 12.96 /* [L] */, height: 3.40 /* [E] */, width: 3.29 /* stabiliser [E] */, span: 10.83,
  mass: { empty: 2050 /* est: with medical equipment and hoist */, max: 3175 /* [E] */, fuel: 450 /* est: 563 l [E] */ }, use: 2750 /* est: pilot, paramedic, doctor, half fuel */,
  power: { max: 960 * hp /* gearbox, 5 minutes [E] */, continuous: 900 * hp /* [E] */, oneEngine: 600 * hp /* [E] continuous, one engine */, engines: 2 * 735 * hp /* turbines at take-off [E] */, hover: 480e3 /* est, at 2,750 kg low down */ },
  limits: { vne: 168 * kt /* [E] */, vnePowerOff: 128 * kt /* [E] */, ceiling: 20000 * ft /* [E] */, climb: 9.5 /* est */, descent: 9 /* est */, sideways: 40 * kt /* est */, g: [-0.5, 3] /* est */ },
  speeds: { cruise: 240 * kmh /* est: 265 with the gear up, less about 9 % for the drag of wheels and snow pads */, bestClimb: 60 * kt /* est */, max: 150 * kt /* est, level flight with the gear down */, climbRate: 9.5 /* est */, range: 770e3 /* est */ },
  attitude: { hoverPitch: 3 /* degrees nose up, est */, hoverRoll: -2 /* left side low, est */, maxPitch: 30, maxRoll: 60, discTilt: 6 /* degrees at full cyclic, as drawn */ },
  fixedGear: true /* snow pads are clamped round the wheels: they do not go into the bays, and the photographs of Rega's aircraft in flight show the gear down */, gearTime: 0, spinUp: 25 /* s, est */, sound: { rpm: 384, blades: 4, tailRpm: 2085, tailBlades: 2, level: 1 },
};
export default REGA_FLIGHT;
