// Dornier Altenrhein P-25.11, never built. Everything is in dorntwin.js; sources and guesses: p25.md. Interface: see index.js.
import { loadTwin, LIVERIES, VARIANTS } from './dorntwin.js?v=c1227c';
import { P25_FLIGHT } from './p25_flight.js?v=c1227c';
export { LIVERIES, VARIANTS };
export const load = (o) => loadTwin('p25', P25_FLIGHT, '1', o);
