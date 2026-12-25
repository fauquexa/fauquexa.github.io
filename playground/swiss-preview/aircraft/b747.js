// Boeing 747-357 HB-IGE of Swissair. Geometry and paint: tools/aircraft/b747.py, b747_air.py, b747_livery.py; sources and guesses: b747.md.
import { loadAirliner, clocks } from './airliner.js?v=c1226w';
import { B747_FLIGHT } from './b747_flight.js?v=c1226w';
export const LIVERIES = { 'Swissair HB-IGE, 1995': 'swissair' }, VARIANTS = Object.keys(LIVERIES);
export const load = (o) => loadAirliner({
  id: 'b747', v: '3', sheets: 2, bend: [9, .0029], pane: [.028, .034, .040, .74], flight: B747_FLIGHT, liveries: LIVERIES, pages: clocks, radius: 43, centre: [0, 2, 2], lod: { mid: 210, far: 1200, inside: 60 },
  gear: { legs: [['gearBL', .10, .80], ['gearBR', .10, .80], ['gearL', .16, .90], ['gearR', .18, .92], ['legDoorL', .16, .90], ['legDoorR', .18, .92], ['noseGear', .08, .84]], doors: ['mainDoorL', 'mainDoorR', 'noseDoorFL', 'noseDoorFR'], stay: ['noseDoorRL', 'noseDoorRR', 'midDoorL', 'midDoorR'] },
}, o);
