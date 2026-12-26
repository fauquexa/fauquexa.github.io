// F+W C-3605. Sources: [W] https://en.wikipedia.org/wiki/F%2BW_C-3605 ; [K] https://pickledwings.com/fw-c-3605-schlepp-alpine-anteater/ ; [M] measured on photographs (c3605.md) ; est = our own estimate
const kt = 0.514444, ft = 0.3048;
export const C3605_FLIGHT = {
  name: 'F+W C-3605', engine: 'Lycoming T53-L-7',
  span: 13.74, length: 12.03, height: 4.05, wingArea: 28.7, crew: 2,                                        // [W]
  mass: { empty: 2634, max: 3716, fuel: 510 * 0.8 }, use: 3300,                                             // kg [W]; 510 l [K]; use: gross weight [W]
  power: { max: 820e3, climb: 740e3 /* est */, cruise: 600e3 /* est */ },                                   // W: 1100 shp [W]
  prop: { diameter: 3.05, blades: 3, count: 1, rpm: 1700 /* est */, groundIdle: 800 /* est */, efficiency: 0.80 /* est */ },   // Hamilton Standard 53C51 [K]
  limits: { vmo: 550 / 3.6 /* est from [K] */, vd: 600 / 3.6 /* est */, va: 330 / 3.6 /* est */, gearFlaps: 240 / 3.6 /* est */, g: [-3, 5] /* [K] */, ceiling: 33000 * ft },   // ceiling [W]
  speeds: { stallClean: 130 / 3.6 /* est */, stallLanding: 112 / 3.6 /* est */, levelSeaLevel: 430 / 3.6 /* est */, cruise: 184 * kt /* [W] */, climbRate: 2500 * ft / 60 /* [W] */ },
  deflection: { flaps: [20, 50], aileronUp: 22, aileronDown: 15, elevatorUp: 25, elevatorDown: 20, rudder: 25 },   // degrees, est
  aero: { cd0: 0.0220, k: 0.056, cla: 4.9, clMax: 1.42, clMaxFlaps: 1.90, cdGear: 0.018, cdFlaps: 0.055, rollRate: 85, pitchRate: 45 },   // est
  sound: { blades: 3, diameter: 3.05, bladeHz: 75.77 /* of the recorded loop */, idleNg: 0.55, level: 2.1 }, gearTime: 9 /* s, est */,
};
export default C3605_FLIGHT;
