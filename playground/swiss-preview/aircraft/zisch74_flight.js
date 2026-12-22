// Zisch 74, planing-foil boat. Published values carry their source; 'est' marks an own estimate. Field names as PC21_FLIGHT where they make sense for a boat.
// Sources: [D] Wankel's general arrangement drawing 3.3136 "Zisch 74", 1:25, reproduced at https://der-wankelmotor.de/Wasserfahrzeuge/TES/Zisch-74/zisch-74.html
//          [W] https://de.wikipedia.org/wiki/Gleitkufenboot ; [E] same page as [D], text: "Der Motor wurde auf 250PS gedrosselt"
const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const ZISCH74_FLIGHT = {
  name: 'Zisch 74', engine: 'Daimler-Benz DB M950 KE409, four-rotor Wankel', kind: 'boat',                   // [W][E]
  span: 2.21 /* over the outer foils: track 2.12 m between their centres + 0.09 m */, length: 6.90, height: 1.58, wingArea: 12 * 1.60 * 0.09,   // [D]: twelve foils of 1600 x 90 mm
  mass: { empty: 950, max: 1250, fuel: 90 }, use: 1150,                                                       // kg, all est (no published mass found): displacement of the measured hull up to the marked waterline, about 1.15 t
  power: { max: 184e3, unthrottled: 257e3 },                                                                 // W: limited to 250 PS, 350 PS without the limit [W][E]
  prop: { diameter: 0.276, blades: 3, count: 1, rpm: 4200, groundIdle: 550, efficiency: 0.62 },                         // diameter measured on [D]; the rest est
  limits: { vmo: 110 / 3.6 /* est */, g: [-1, 3] /* est */, roll: 25 /* degrees of bank in a turn, est */ },
  speeds: { max: 105 / 3.6 /* "ueber 100 km/h" [W] */, cruise: 80 / 3.6 /* est */, liftStart: 22 / 3.6 /* est */, onFoils: 48 / 3.6 /* est */ },
  deflection: { steer: 32 },                                                                                  // degrees of the Z-drive each way, est
  boat: {
    draughtRest: 0.90, draughtRestHull: 0.35, draughtFoils: 0.29, draughtFoilsSkis: 0.12,                      // m, to the skeg of the Z-drive / to the keel or skis; from the measured shape and the estimated mass
    waterRest: -0.020, waterFoils: -0.620,                                                                    // height of the water surface in the frame of the model (origin = centre of gravity)
    selfRighting: true,                                                                                       // rights itself from any position [W]
    turnRadius: 45 /* m at 80 km/h, est */, drag: { hump: 0.16, foils: 0.115 } /* resistance / weight at lift-off and at top speed, est */,
    /** how the boat sits at speed V (m/s): lift 0..1, pitch in degrees (bow up), height of the water surface in the model's frame */
    ride(V) { const lift = sstep(22 / 3.6, 48 / 3.6, V), hump = Math.exp(-(((V - 8.2) / 3.4) ** 2)); return { lift, pitch: 4.6 * hump + 0.5 * lift, water: -0.020 + (-0.620 + 0.020) * lift + 0.05 * hump }; },
  },
  aero: { cd0: 0.10, frontal: 0.95 /* m2 */, rollRate: 45, pitchRate: 20 },                                    // est
  sound: { idle: 900, max: 7000, pulses: 4 /* combustion pulses per turn of the shaft: one per rotor */, level: 1 }, gearTime: 0,
};
export default ZISCH74_FLIGHT;
