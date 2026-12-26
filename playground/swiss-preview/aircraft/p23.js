// Dornier Altenrhein P-23, never built. Everything is in dorntwin.js; sources and guesses: p23.md. Interface: see index.js.
import { loadTwin, LIVERIES, VARIANTS } from './dorntwin.js?v=c1227f';
import { P23_FLIGHT } from './p23_flight.js?v=c1227f';
export { LIVERIES, VARIANTS };
export const load = (o) => loadTwin('p23', P23_FLIGHT, '1', o);
