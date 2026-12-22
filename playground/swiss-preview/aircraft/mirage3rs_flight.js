// Flight data of the Dassault Mirage IIIRS (Swiss Air Force). 'pub' = published figure, 'game' = taken over from mirage.js (tuned in the game), 'est' = own estimate.
const D = 180 / Math.PI;
export const MIRAGE3RS_FLIGHT = {
  name: 'Dassault Mirage IIIRS', engine: 'SNECMA Atar 09C-3',
  span: 8.22, length: 15.5, height: 4.5, wingArea: 34.85,                        // pub; the model measures 8.22 / 15.58 with the pitot tube
  mass: { empty: 6600, max: 13700, fuel: 2550 }, use: 9000,                      // kg; empty, max: pub (Mirage IIIR); fuel: est; use: game
  thrust: { dry: 41970, max: 58840, idle: 0.05 },                                // N, dry and with afterburner: pub / game
  limits: { g: [-3, 7.5], mmo: 2.0, ceiling: 17000, vGear: 125 },                // g: game; Mach 2: pub; the rest est
  deflection: { elevon: 25, elevator: 24, aileron: 20, rudder: 25, airbrake: 48, rate: 90 },     // degrees, degrees per second: game
  aero: { cd0: 0.024, k: 0.33, cla: 3.0, clMax: 1.26, aStall: 0.42, cdGear: 0.025, cdBrake: 0.030, cdWave: 0.02, waveMach: [0.92, 1.12], rollRate: 3.6 * D, pitchRate: 0.5 * D, yawRate: 0.18 * D },   // game; clMax = cla * aStall; cdBrake est
  gearTime: 3.2, sound: { kind: 'afterburning jet', idle: 0.42, dry: 0.95 },
};
