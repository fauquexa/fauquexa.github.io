// McDonnell Douglas MD-11 HB-IWA of Swissair. Geometry and paint: tools/aircraft/md11.py, md11_air.py, md11_livery.py; sources and guesses: md11.md.
import { loadAirliner, efis } from './airliner.js?v=c1227d';
import { MD11_FLIGHT } from './md11_flight.js?v=c1227d';
export const LIVERIES = { 'Swissair HB-IWA, 1995': 'swissair' }, VARIANTS = Object.keys(LIVERIES);
export const load = (o) => loadAirliner({
  id: 'md11', v: '6', sheets: 2, pane: [.028, .034, .040, .74], flight: MD11_FLIGHT, liveries: LIVERIES, pages: efis, radius: 37, centre: [0, 1.5, 0], lod: { mid: 190, far: 1100, inside: 60 },
  gear: { legs: [['gearL', .10, .88], ['gearR', .14, .92], ['legDoorL', .10, .88], ['legDoorR', .14, .92], ['gearC', .12, .9], ['noseGear', .08, .84]], doors: ['mainDoorL', 'mainDoorR', 'noseDoorFL', 'noseDoorFR'], stay: ['noseDoorRL', 'noseDoorRR', 'midDoorL', 'midDoorR'] },
}, o);
