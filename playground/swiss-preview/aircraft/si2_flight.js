// Flight model data of Solar Impulse 2, same fields as PC21_FLIGHT. SI units; est = estimated (how: si2.md).
// [W] https://en.wikipedia.org/wiki/Solar_Impulse  [A] https://www.airport-technology.com/projects/solar-impulse-2-hb-sib-solar-airplane/
const kmh = 1 / 3.6;
export const SI2_FLIGHT = {
  name: 'Solar Impulse 2', engine: '4 electric motors, 13 kW each',
  span: 71.9, length: 22.4, height: 6.37, wingArea: 269.5 /* est: the published figure is the area of the cells; the wing measured on photographs is about as large */,   // [W]
  mass: { empty: 2200 /* est */, max: 2300, fuel: 0, battery: 633 }, use: 2300,                          // kg [W]
  power: { max: 52e3, lowSpeed: 52e3, climb: 40e3 /* est */, solar: 66e3 /* peak of the cells [W] */, battery: 164 * 3.6e6 /* J: 4 x 41 kWh [W] */ },   // W, all four motors together [W]
  prop: { diameter: 4.0, blades: 2, rpm: 525 /* at most [A] */, groundIdle: 0, efficiency: 0.80 /* est */, count: 4 }, props: 4,
  limits: { vmo: 140 * kmh /* [W], true speed high up */, vd: 150 * kmh /* est */, gearFlaps: 90 * kmh /* est */, g: [0, 2.0] /* est */, gFlaps: [0, 2.0], ceiling: 12000, bank: 10 /* degrees, est */ },   // [W]
  speeds: { stallClean: 35 * kmh /* est */, stallLanding: 35 * kmh /* est */, takeoff: 44 * kmh /* [A]; [W] has 36 */, cruise: 70 * kmh /* [A] */, night: 60 * kmh /* [W] */, bestGlide: 45 * kmh /* est */, levelSeaLevel: 95 * kmh /* est */, climbRate: 1.3 /* est */, takeoffRun: 150 /* est */, landingRun: 200 /* est */ },
  deflection: { flaps: [0, 0], aileronUp: 18, aileronDown: 14, elevatorUp: 20, elevatorDown: 16, rudder: 25 },   // degrees, est
  aero: { cd0: 0.0125, k: 0.0180, cla: 5.6, clMax: 1.45, clMaxFlaps: 1.45, cdGear: 0.0010, cdFlaps: 0, cdBrake: 0, rollRate: 8, pitchRate: 12 },   // est; aspect ratio 19.2: best glide about 33 to 1
  sound: { blades: 2, diameter: 4.0, maxRpm: 525, level: 1 }, gearTime: 14 /* s, est */, tailwheel: true,
};
export default SI2_FLIGHT;
