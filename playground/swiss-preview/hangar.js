// Start screen: choose the aircraft, its paint and where to start while the map loads behind it.
// Pictures: data/hangar/<id>_<paint number>.webp, rendered with the map itself (no photographs).
import { warm } from './aircraft/files.js?v=c1227j';
import { WINCH } from './winch.js?v=c1227j';
import { START } from './mirage.js?v=c1227j';
import { AIRCRAFT } from './aircraft/index.js?v=c1227j';

const MIRAGE = {
  id: 'mirage', name: 'Mirage IIIRS', year: 1964, kind: 'reconnaissance jet', maker: 'Dassault / F+W Emmen',
  blurb: 'The Swiss Air Force’s Mach 2 camera ship, flown from 1964 to 2003. Take it in the black farewell paint of Fliegerstaffel 10 or in its pearl grey.',
  variants: ['R-2110 farewell black', 'R-2116 pearl grey'], facts: [['Speed', 'Mach 2'], ['Thrust', '59 kN'], ['Span', '8.2 m']],
};
export const PLACES = [
  { id: 'eiger', name: 'In the air', note: 'above Grindelwald', ...START, sun: 18.3 },
  { id: 'runway', name: 'Take off', note: 'from Meiringen', runway: true, E: 2649950, N: 1177148, agl: 300, to: [2652219, 1176907], kmh: 400, sun: 9.4 },
  { id: 'zurich', name: 'Zürich', note: 'over the lake', E: 2683600, N: 1243300, h: 740, to: [2683300, 1247300] },
  { id: 'bern', name: 'Bern', note: 'the old town', E: 2603300, N: 1197300, h: 840, to: [2600700, 1199700] },
  { id: 'geneva', name: 'Geneva', note: 'the Jet d’Eau', E: 2503600, N: 1122300, h: 670, to: [2501000, 1118000] },
  { id: 'basel', name: 'Basel', note: 'along the Rhine', E: 2614600, N: 1265300, h: 610, to: [2611400, 1267300] },
  { id: 'lucerne', name: 'Lucerne', note: 'the Chapel Bridge', E: 2669600, N: 1209300, h: 750, to: [2666200, 1211600] },
  { id: 'lugano', name: 'Lugano', note: 'the lake and Monte Brè', E: 2718300, N: 1091800, h: 720, to: [2717300, 1096000] },
  { id: 'matterhorn', name: 'Matterhorn', note: 'from Zermatt', E: 2623200, N: 1096600, h: 3050, to: [2617046, 1091681] },
  { id: 'aletsch', name: 'Aletsch Glacier', note: 'towards the Jungfrau', E: 2645700, N: 1143800, h: 3700, to: [2642200, 1154700] },
  { id: 'lavaux', name: 'Lavaux', note: 'vineyards on Lake Geneva', E: 2552200, N: 1145300, h: 720, to: [2545200, 1148700] },
  { id: 'chillon', name: 'Chillon', note: 'the castle and Montreux', E: 2557300, N: 1143600, h: 670, to: [2560700, 1140700] },
  { id: 'rhinefalls', name: 'Rhine Falls', note: 'near Schaffhausen', E: 2690300, N: 1283300, h: 680, to: [2688200, 1281500] },
  { id: 'saentis', name: 'Säntis', note: 'from Appenzell', E: 2749000, N: 1242500, h: 2280, to: [2744100, 1234900] },
  { id: 'stmoritz', name: 'St. Moritz', note: 'lakes of the Engadin', E: 2779500, N: 1147300, h: 2680, to: [2784400, 1152600] },
  { id: 'davos', name: 'Davos', note: 'the valley and its lake', E: 2785600, N: 1191500, h: 2060, to: [2780900, 1183900] },
  { id: 'andermatt', name: 'Andermatt', note: 'the Gotthard passes', E: 2689300, N: 1168500, h: 2740, to: [2688300, 1165300] },
  { id: 'gruyeres', name: 'Gruyères', note: 'the hilltop town', E: 2575300, N: 1162300, h: 1190, to: [2572700, 1159300] },
  { id: 'creux', name: 'Creux du Van', note: 'the rock arena', E: 2549700, N: 1201600, h: 1560, to: [2546300, 1198400] },
  { id: 'rapperswil', name: 'Rapperswil', note: 'castle and causeway', E: 2708000, N: 1229800, h: 710, to: [2704400, 1231400] },
  { id: 'lake', name: 'On the water', note: 'of Lake Brienz', lake: true, E: 2643000, N: 1175850, agl: 4, water: 563.7, to: [2641000, 1174650], kmh: 0, sun: 17.2 },
];
for (const q of PLACES) if (q.h) Object.assign(q, { agl: 0, kmh: 420, sun: 17 });
const ANY = { id: 'random', name: 'Random', note: 'anywhere in Switzerland', any: true, sun: 16 }, ANYFIELD = { id: 'randomfield', name: 'Random', note: 'airfield', anyField: true };
// landing places on snow and ice, reached in the air: they have no runway
const ICE = [['LSYZ', 'Tsanfleuron Glacier', 2584018, 1129980, 2684], ['LSYX', 'Trient Glacier', 2567762, 1093345, 3150], ['LSYK', 'Kanderfirn', 2629752, 1148289, 2846], ['LSVP', 'Petersgrat', 2629772, 1146272, 3119], ['LSVV', 'Vorab Glacier', 2730595, 1193349, 2966], ['LSYI', 'Limmerenfirn', 2716722, 1185541, 2932]]
  .map(([id, name, E, N, y]) => ({ id: 'af:' + id, code: id, name, note: 'glacier landing place', E: E - 1500, N: N + 900, h: y + 450, agl: 0, kmh: 300, to: [E, N], sun: 14 }));
// what else people type: international three-letter codes and other names
const ALSO = { LSZH: 'ZRH Zuerich Kloten', LSGG: 'GVA Genf Genève Cointrin', LFSB: 'BSL MLH EAP Basle Bâle Mulhouse EuroAirport', LSZB: 'BRN Belp', LSZA: 'LUG Agno', LSGS: 'SIR Sitten', LSZR: 'ACH St. Gallen Sankt Gallen', LSZS: 'SMV St. Moritz Engadin', LSZL: 'ZJI Magadino', LSGL: 'QLS Blécherette', LSGC: 'ZHV La Chaux-de-Fonds', LSZG: 'ZHI', LSZC: 'BXO Stans Pilatus', LSGN: 'QNC', LSME: 'EML Luzern Lucerne', LSGK: 'Gstaad', LSGE: 'Fribourg', LSGT: 'Epagny Gruyere', LSPH: 'Winterthur', LSMM: 'Brienz Unterbach', LSMD: 'Zürich', LSZF: 'Baden', LSPM: 'Ambri', LSZK: 'Pfäffikon', LSPV: 'Lachen', LSGY: 'Yverdon', VITT: 'closed 2023', LSPR: 'Riviera' };
const plain = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
let FIELDS = null;   // every airfield as a start place
export async function fields() {
  for (let i = 0; i < 300 && !window.__fields; i++) await new Promise((r) => setTimeout(r, 100)); await window.__fields?.ready; if (FIELDS || !window.__fields?.list.length) return FIELDS || [];
  FIELDS = [...window.__fields.list.map((f) => (f.id === 'LSMM' ? { ...PLACES.find((q) => q.id === 'runway'), id: 'af:LSMM', code: 'LSMM', name: 'Meiringen', note: `${Math.round(f.L / 10) * 10} m` } : { id: 'af:' + f.id, code: f.id === 'VITT' ? '' : f.id, name: f.name, note: `${Math.round(f.L / 10) * 10} m${f.grass ? ' grass' : ''}`, field: f.id, runway: true, L: f.L, grass: f.grass, sun: 10 })), ...ICE];
  for (const q of FIELDS) { const k = q.id.slice(3); q.words = plain(`${q.name} ${ALSO[k] || ''}`).split(' '); q.full = plain(q.name); q.keys = [k.toLowerCase(), k.slice(2).toLowerCase()]; q.rank = (q.L || 0) + (ALSO[k] ? 500 : 0); }
  return FIELDS.sort((a, b) => b.rank - a.rank);
}
/** airfields for what has been typed so far, the best first */
function search(text) {
  const t = plain(text); if (!FIELDS) return []; if (!t) return FIELDS.slice(0, 6); const T = t.split(' ');
  return FIELDS.map((q) => [q, q.keys.includes(t) || q.words.includes(t) && t.length === 3 ? 0 : q.full.startsWith(t) ? 1 : T.every((a) => q.words.some((w) => w.startsWith(a))) ? 2 : q.keys.some((k) => k.startsWith(t)) ? 3 : t.length > 2 && q.words.some((w) => w.includes(t)) ? 4 : 9]).filter((e) => e[1] < 9).sort((a, b) => a[1] - b[1] || b[0].rank - a[0].rank).slice(0, 6).map((e) => e[0]);
}
/** metres of runway an aircraft wants; on a shorter one it starts in the air above */
const glides = (a) => /glider/.test(a.kind);   // no engine: started by the winch where there is one, else already in the air
const wants = (a) => ({ md11: 2400, b747: 2400, b17: 1100, n2002: 1100, do328: 1000, dc3: 700, ju52: 500, c3605: 500, si2: 700, pc24: 750, morane: 500 })[a.id] || (/jet|fighter|bomber/i.test(a.kind) ? 900 : 0);
// manufacturers, the filter of the start screen; everything not listed here is from Pilatus (also the boat)
const MAKER = { a220: 'Airbus', hawk: 'BAe', d27: 'Dewoitine', connie: 'Lockheed', bf109: 'Messerschmitt', storch: 'Fieseler', p51: 'North American', venom: 'de Havilland', bu131: 'Bücker', alouette: 'Sud Aviation', mirage: 'Dassault', p16: 'FFA', n20: 'EFW Emmen', risen: 'Swiss Excellence', saac23: 'Swiss American Aviation', piranha: 'ALR Bern', sfx1: 'Smartflyer', dox: 'Dornier', diamant: 'FFA', solds5: 'Soldenhoff', soldlf: 'Soldenhoff', n2002: 'EFW Emmen', n11: 'EFW Emmen', p25: 'Dornier Altenrhein', p23: 'Dornier Altenrhein', c3605: 'F+W Emmen', sh09: 'Kopter', ju52: 'Junkers', rega: 'AgustaWestland', bider: 'Blériot', hunter: 'Hawker', vampire: 'de Havilland', morane: 'Morane-Saulnier', ranger: 'Oerlikon-Contraves', tiger: 'Northrop', hornet: 'McDonnell Douglas', b17: 'Boeing', sb1: 'ETH Zürich', si2: 'Solar Impulse', dc3: 'Douglas', do328: 'Dornier', md11: 'McDonnell Douglas', b747: 'Boeing' }, maker = (a) => MAKER[a.id] || 'Pilatus';
const DONE = new Set(['a220', 'hawk', 'd27', 'connie', 'bf109', 'storch', 'p51', 'venom', 'bu131', 'alouette', 'pc21', 'pc12', 'pc9', 'b4', 'p5', 'p1', 'sb1', 'zisch74', 'hunter', 'vampire', 'morane', 'ranger', 'tiger', 'hornet', 'b17', 'pc8d', 'pc6s', 'si2', 'dc3', 'do328', 'md11', 'b747', 'bider', 'rega', 'ju52', 'p16', 'n20', 'sh09', 'c3605', 'n2002', 'n11', 'p25', 'p23', 'pc7mk2', 'risen', 'diamant', 'solds5', 'soldlf', 'dox', 'saac23', 'piranha', 'sfx1']);   // finished models
export const HANGAR = [MIRAGE, ...AIRCRAFT.filter((a) => a.published !== false && a.id !== 'mirage' && a.id !== 'mirage3rs')].sort((a, b) => b.year - a.year);   // newest first
const GROUPS = [['all', 'All'], ['Pilatus', 'Pilatus'], ...[...new Set(HANGAR.map(maker))].filter((m) => m !== 'Pilatus').sort((a, b) => a.localeCompare(b, 'en')).map((m) => [m, m])], inGroup = (a, g) => g === 'all' || maker(a) === g;

const CSS = `
#hangar{position:fixed;inset:0;z-index:60;color:#fff;pointer-events:none;font-family:"Public Sans",system-ui,sans-serif;overflow:hidden;transition:opacity .7s;user-select:none}
#hangar.gone{opacity:0;pointer-events:none}
#hangar button,#hangar a,#hangar .strip,#hangar .load{pointer-events:auto}body.hangar-on>*:not(#gl):not(#hangar){visibility:hidden;opacity:0!important}
#hangar .pic{position:absolute;inset:0;background-size:cover;background-position:50% 45%;opacity:0;transition:opacity .6s}#hangar .pic.on{opacity:1}
#hangar .wait{position:absolute;left:0;right:0;top:46%;margin:0;text-align:center;font-size:22px;font-weight:600;text-shadow:0 1px 10px rgba(8,12,15,.7);opacity:0;transition:opacity .15s}#hangar.changing .wait{opacity:1;transition:opacity .2s .12s}#hangar.changing .row>div:first-child,#hangar.changing .paint{visibility:hidden}
#hangar .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,12,15,.5) 0,rgba(8,12,15,0) 22%,rgba(8,12,15,0) 42%,rgba(8,12,15,.62) 66%,rgba(8,12,15,.88) 100%)}
#hangar header{position:absolute;left:clamp(16px,4vw,56px);right:clamp(16px,4vw,56px);top:clamp(14px,3vh,30px);display:flex;justify-content:space-between;align-items:center;gap:16px;font-size:14px}
#hangar .who{flex:1 1 0;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#dfe5e6}#hangar header b{font:600 20px Newsreader,Georgia,serif}
#hangar button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;border-radius:6px;padding:0}#hangar button:focus-visible{outline:2px solid #fff;outline-offset:3px}
#hangar nav{display:flex;gap:20px;align-items:center}#hangar nav a{color:inherit}#hangar .map{display:flex;align-items:center;gap:9px;padding:9px 17px 9px 14px;min-height:42px;border-radius:999px;font-weight:600;font-size:15px;background:rgba(255,255,255,.94);color:#12181b;box-shadow:0 2px 18px rgba(8,12,15,.28);transition:background .2s}#hangar .map:hover{background:#fff}#hangar .map i{width:0;height:0;border:6px solid transparent;border-left:10px solid #d52b1e;border-right:0}
#hangar main{position:absolute;left:clamp(16px,4vw,56px);right:clamp(16px,4vw,56px);top:clamp(58px,9vh,84px);bottom:clamp(12px,2.6vh,28px);display:flex;flex-direction:column}
#hangar .row{display:flex;align-items:flex-end;justify-content:space-between;gap:28px}#hangar .row>div:first-child{flex:1 1 0;min-width:0}
#hangar h1{font:600 clamp(34px,5.6vw,76px)/1 Newsreader,Georgia,serif;margin:0 0 8px;letter-spacing:-.01em;color:#fff}
#hangar .kind{font-size:15px;margin:0 0 8px;color:#dfe5e6}#hangar .blurb{max-width:58ch;margin:0;font-size:15px;line-height:1.5;color:#dfe5e6}
#hangar .facts{display:flex;gap:26px;margin:12px 0 0;padding:0}#hangar .facts div{font-size:13px;color:#c3cccd}#hangar .facts b{display:block;font-size:19px;font-weight:600;color:#fff;font-variant-numeric:tabular-nums}
#hangar .set{display:grid;gap:12px;flex:0 0 clamp(300px,38%,430px)}#hangar .set span{display:block;font-size:13px;color:#c3cccd;margin-bottom:5px}
#hangar .opts{display:flex;flex-wrap:wrap;gap:6px}#hangar .opts button{padding:7px 11px;font-size:13.5px;background:rgba(255,255,255,.13);min-height:34px}#hangar .opts button[aria-pressed=true]{background:#fff;color:#12181b}
#hangar .from{position:relative;display:grid;grid-template-columns:1fr 1fr;gap:6px}#hangar .from select,#hangar .from input{pointer-events:auto;font:inherit;font-size:14px;color:#fff;background:rgba(255,255,255,.13);border:0;border-radius:6px;min-height:38px;padding:7px 10px;width:100%;min-width:0;box-sizing:border-box}#hangar .from select{cursor:pointer;text-overflow:ellipsis}#hangar .from select option{color:#12181b;background:#fff}#hangar .from input{user-select:text}#hangar .from input::placeholder{color:#cfd7d8;opacity:1}#hangar .from :is(select,input):focus-visible{outline:2px solid #fff;outline-offset:1px}#hangar .from.one{grid-template-columns:1fr}#hangar .from.one .find{display:none}
#hangar .find{position:relative;min-width:0}#hangar .find ul{pointer-events:auto;position:absolute;z-index:5;right:0;top:calc(100% + 4px);width:max(100%,290px);margin:0;padding:4px;list-style:none;background:#fff;color:#12181b;border-radius:8px;box-shadow:0 8px 30px rgba(8,12,15,.45);max-height:min(262px,46vh);overflow-y:auto}#hangar .find ul.up{top:auto;bottom:calc(100% + 4px)}#hangar .find ul[hidden]{display:none}#hangar .find li{display:grid;grid-template-columns:3.4em 1fr auto;gap:8px;align-items:baseline;padding:8px 9px;border-radius:5px;font-size:14px;cursor:pointer}#hangar .find li[aria-selected=true]{background:#e6eaeb}#hangar .find li b{font-weight:600}#hangar .find li span{display:inline;margin:0;color:#56636a;font-size:12.5px}#hangar .find li.none{display:block;cursor:default;color:#56636a}
#hangar .fly{background:#d52b1e;color:#fff;font-size:18px;font-weight:600;padding:13px 26px;min-height:50px;width:100%}#hangar .fly:hover{background:#e23a2c}#hangar .fly[disabled]{opacity:.75;cursor:wait}
#hangar .strip{display:flex;gap:8px;margin-top:10px;overflow-x:auto;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.35) transparent;padding:3px 3px 8px}
#hangar .strip button{flex:0 0 136px;height:78px;border-radius:7px;background-size:cover;background-position:50% 45%;background-color:#2a3439;position:relative;overflow:hidden;opacity:.72;transition:opacity .2s;text-align:left}
#hangar .strip button::after{content:attr(data-n);position:absolute;inset:auto 0 0 0;padding:14px 8px 6px;font-size:12.5px;font-weight:600;background:linear-gradient(0deg,rgba(8,12,15,.85),rgba(8,12,15,0))}
#hangar .strip button:hover{opacity:1}#hangar .strip button[aria-pressed=true]{opacity:1;box-shadow:0 0 0 2px #fff}
#hangar .groups{pointer-events:auto;display:flex;flex-direction:column;align-items:stretch;gap:4px;align-self:flex-start;flex:0 1 auto;min-height:72px;margin:0 0 auto;padding:3px;overflow-y:auto;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.35) transparent}#hangar .groups button{flex:none;padding:5px 12px;font-size:14px;min-height:31px;text-align:left;background:rgba(8,12,15,.46)}#hangar .groups button:hover{background:rgba(8,12,15,.72)}#hangar .groups button[aria-pressed=true]{background:#fff;color:#12181b}
#hangar .row{margin-top:16px}#hangar .strip,#hangar .row,#hangar .hint{flex:none}
#hangar .hint{margin:12px 0 0;text-align:right;font-size:13px;color:#dfe5e6}
#hangar .load{position:absolute;inset:0;display:flex;align-items:flex-end;background:#0d1114;opacity:0;visibility:hidden;transition:opacity .6s,visibility 0s .6s}#hangar .load.on{opacity:1;visibility:visible;transition:none}
#hangar .load i{position:absolute;inset:0;background-size:cover;background-position:50% 45%}#hangar .load i::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,12,15,.1) 30%,rgba(8,12,15,.9) 100%)}
#hangar .load div{position:relative;width:min(640px,100%);padding:clamp(18px,5vw,64px)}#hangar .load h2{font:600 clamp(32px,5vw,60px)/1.05 Newsreader,Georgia,serif;margin:0 0 12px;color:#fff}#hangar .load p{margin:0 0 20px;font-size:16px;line-height:1.5;color:#e3e8e9}
#hangar .load .track{height:6px;border-radius:3px;background:rgba(255,255,255,.22);padding:0;width:100%;overflow:hidden}#hangar .load .track b{display:block;height:100%;width:100%;background:#fff;transform-origin:0 50%;transform:scaleX(0);transition:transform .4s}
#hangar .load small{display:flex;justify-content:space-between;gap:16px;margin-top:9px;font-size:13.5px;color:#d3dadb;font-variant-numeric:tabular-nums}
@media (max-width:760px),(max-height:560px){#hangar .blurb,#hangar .facts{display:none}#hangar .strip button{flex-basis:104px;height:58px}#hangar .strip{margin-top:12px}#hangar .row{gap:12px}#hangar .set{gap:8px}#hangar .hint{display:none}#hangar .groups button{padding:5px 10px;font-size:13px;min-height:30px}}
@media (min-width:761px),(max-height:560px) and (min-width:561px){#hangar main{display:grid;grid-template:minmax(0,1fr) auto auto/auto minmax(0,1fr);column-gap:clamp(18px,3vw,44px)}#hangar .groups{align-self:stretch;min-height:0;margin:0}#hangar .row{margin:0;align-self:end}#hangar .hint{grid-column:1/-1;margin-top:8px}#hangar .strip{grid-column:1/-1}}
@media (max-height:560px){#hangar main{top:50px}#hangar h1{font-size:clamp(26px,4vw,40px)}#hangar .row{flex-wrap:nowrap!important}}
@media (max-width:760px){#hangar .who{display:none}#hangar .wait{left:36%}#hangar .row{flex-wrap:wrap}#hangar .row>div:first-child,#hangar .set{flex:1 1 100%}}
@media (prefers-reduced-motion:reduce){#hangar,#hangar .pic{transition:none}}`;

const pic = (a, i) => new URL(`./data/hangar/${a.id}_${i}.webp?v=${a.id === 'dc3' ? 4 : 3}`, import.meta.url).href;
function facts(a) {
  if (a.facts) return a.facts; const f = a.flight; if (!f) return [];
  const r = [], v = f.speeds?.cruiseMax || f.speeds?.levelSeaLevel || f.limits?.vmo || f.limits?.vne; if (v) r.push(['Speed', `${Math.round(v * 3.6 / 5) * 5} km/h`]);
  if (f.power?.max) r.push(['Power', `${Math.round(f.power.max / 735.5).toLocaleString('en')} hp`]); else if (f.thrust?.max) r.push(['Thrust', `${Math.round(f.thrust.max / 1000)} kN`]); if (f.span) r.push(['Span', `${f.span.toFixed(1)} m`]); return r;
}

/** go({ entry, paint, place }) starts the flight; show(entry, paint) puts the aircraft into the air behind this screen (true = it is there);
 *  map() closes the screen for looking around; prepare(say) loads the surroundings before the screen appears (null = done), first: first visit */
export function openHangar({ go, show: put, map, cinema, prepare, first, still, join }) {
  let st = {}; try { st = JSON.parse(localStorage.getItem('swiss.hangar') || '{}'); } catch {}
  let cur = HANGAR.find((a) => a.id === st.id) || HANGAR.find((a) => a.id === 'mirage'), p = st.paint || 0, place = PLACES.find((q) => q.id === st.place) || PLACES[0], group = GROUPS.some(([g]) => g === st.group) && inGroup(cur, st.group) ? st.group : 'all', busy = false, open = true;
  let root = document.getElementById('hangar');
  if (!root) {
    const css = document.createElement('style'); css.textContent = CSS; document.head.append(css); root = document.createElement('div'); root.id = 'hangar'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Choose an aircraft');
    root.innerHTML = `<div class="pic"></div><div class="shade"></div><p class="wait" role="status"></p><header><b>Swiss Flight Simulator</b><span class="who"></span><nav><a href="./swiss-preview/aircraft/credits.html" target="_blank" rel="noopener">Sounds and sources</a><button class="map"><i></i>Cinema mode</button></nav></header>
<main><div class="groups" role="group" aria-label="Manufacturer"></div><div class="row"><div><h1></h1><p class="kind"></p><p class="blurb"></p><div class="facts"></div></div><div class="set"><div class="paint"><span>Paint</span><div class="opts"></div></div><div class="place"><span>Start from</span><div class="from"><select aria-label="Start place"></select><div class="find"><input type="text" placeholder="Airfield, e.g. ZRH" aria-label="Airfield, name or code" role="combobox" aria-expanded="false" aria-autocomplete="list" autocomplete="off" spellcheck="false"><ul role="listbox" hidden></ul></div></div></div><button class="fly">Fly</button></div></div><p class="hint">Drag to turn the aircraft, scroll to zoom</p><div class="strip"></div></main>
<div class="load" role="status"><i></i><div><h2></h2><p></p><div class="track"><b></b></div><small><span></span><span></span></small></div></div>`; document.body.append(root);
  }
  root.classList.remove('gone'); root.hidden = false; const $ = (s) => root.querySelector(s), img = $('.pic'), strip = $('.strip'), flyB = $('.fly'), load = $('.load');
  const button = (text, on, f) => { const b = document.createElement('button'); b.textContent = text; b.setAttribute('aria-pressed', on); b.onclick = f; return b; }, list = () => HANGAR.filter((a) => inGroup(a, group));
  // loading screen: say(share, text)
  const cover = (title, text) => { load.querySelector('i').style.backgroundImage = `url("${pic(cur, p)}")`; load.querySelector('h2').textContent = title; load.querySelector('p').textContent = text; say(0, ''); load.classList.add('on'); };
  const say = (f, t) => { load.querySelector('.track b').style.transform = `scaleX(${f})`; const [a, b] = load.querySelectorAll('small span'); a.textContent = t; b.textContent = `${Math.round(f * 100)} %`; };
  function groups() {
    const g = $('.groups'); g.replaceChildren(...GROUPS.map(([id, n]) => button(n, id === group, () => { group = id; groups(); if (!inGroup(cur, id)) pick(list()[0]); else mark(); })));
    strip.replaceChildren(...list().map((a) => { const b = document.createElement('button'); b.dataset.id = a.id; b.dataset.n = `${a.name.replace(/^Pilatus /, '')} · ${a.year}`; b.setAttribute('aria-label', `${a.name}, ${a.year}`); b.style.backgroundImage = `url("${pic(a, 't')}")`; b.onclick = () => pick(a); b.onpointerenter = () => { if (!busy) warm(a.id); }; return b; }));
  }
  const mark = () => { for (const b of strip.children) { const on = b.dataset.id === cur.id; b.setAttribute('aria-pressed', on); if (on) strip.scrollTo({ left: strip.scrollLeft + b.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); } };
  strip.onwheel = (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { strip.scrollLeft += e.deltaY; e.preventDefault(); } };   // the mouse wheel moves the row
  const fits = () => PLACES.filter((q) => !!q.lake === boat());
  // where to start: a list of places, and a field in which any airfield can be found by name or code
  const sel = $('.from select'), inp = $('.find input'), ul = $('.find ul'), boat = () => cur.kind === 'boat' || /flying boat/.test(cur.kind) || / on floats /.test(cur.variants?.[p] || ''); let hits = [], hi = 0;
  const places = () => {
    if (boat() ? !place.lake : place.lake) place = fits()[0]; const l = boat() ? fits() : [...fits(), ANY, ANYFIELD], af = place.code !== undefined; $('.from').classList.toggle('one', boat());
    const opt = (q, t) => { const o = document.createElement('option'); o.value = q.id; o.textContent = t; return o; };
    sel.replaceChildren(...(af ? [opt(place, `${place.name}${place.code ? ` (${place.code})` : ''}`)] : []), ...l.map((q) => opt(q, `${q.name}${q.id === 'eiger' || q.id === 'runway' || q.id === 'lake' || q.any || q.anyField ? ' ' : ', '}${q.note}`))); sel.value = place.id;
    if (document.activeElement !== inp) inp.value = af ? place.name : '';
  };
  sel.onchange = () => { place = [...PLACES, ANY, ANYFIELD].find((q) => q.id === sel.value) || place; places(); };
  const shut = () => { ul.hidden = true; inp.setAttribute('aria-expanded', 'false'); };
  const take = (q) => { place = q; shut(); inp.blur(); places(); };
  const mk = () => { [...ul.children].forEach((li, i) => { li.setAttribute('aria-selected', i === hi); if (i === hi) li.scrollIntoView({ block: 'nearest' }); }); };
  const offer = async () => {
    await fields(); if (document.activeElement !== inp) return; hits = search(inp.value); hi = 0; if (glides(cur) && !inp.value.trim()) hits = FIELDS.filter((q) => WINCH.has(q.field)).slice(0, 7);
    ul.replaceChildren(...hits.map((q, i) => { const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('b'), c = document.createElement('span'); a.textContent = q.code; b.textContent = q.name; c.textContent = glides(cur) && WINCH.has(q.field) ? `winch · ${q.note}` : q.note; li.append(a, b, c); li.setAttribute('role', 'option'); li.onpointerdown = (e) => { e.preventDefault(); take(q); }; li.onpointermove = () => { if (hi !== i) { hi = i; mk(); } }; return li; }));
    if (!hits.length) { const li = document.createElement('li'); li.className = 'none'; li.textContent = 'No airfield with this name or code'; ul.append(li); }
    ul.hidden = false; inp.setAttribute('aria-expanded', 'true'); const r = inp.getBoundingClientRect(); const down = innerHeight - r.bottom - 14, up = down < 140 && r.top > down; ul.classList.toggle('up', up); ul.style.maxHeight = `${Math.min(262, up ? r.top - 14 : down)}px`; mk();
  };
  inp.oninput = offer; inp.onfocus = () => { inp.select(); offer(); }; inp.onblur = () => { shut(); places(); };
  if (/^af:|^random/.test(st.place || '')) fields().then((l) => { const q = [ANY, ANYFIELD, ...l].find((e) => e.id === st.place); if (q && open && !busy && place === PLACES[0]) { place = q; places(); } });
  const pick = (a) => { if (busy || a === cur) return; cur = a; p = 0; warm(a.id, true); show(); };
  // the aircraft next to the chosen one are fetched while nothing else is going on, two to the right first
  const ahead = async () => { const l = list(), i = l.indexOf(cur), my = n; for (const d of [1, -1, 2, -2, 3, 4]) { const a = l[(i + d + l.length) % l.length]; if (!open || busy || my !== n) return; await warm(a.id); } };
  for (const k of ['lake', 'air']) new Image().src = new URL(`./data/hangar/_${k}.webp?v=1`, import.meta.url).href;   /* at hand when the view changes to the lake or back */
  let n = 0, lake = false, seen = null;   /* seen: the aircraft on the screen */
  async function show() {
    const a = cur, my = ++n; p = Math.min(p, Math.max(0, (a.variants?.length || 1) - 1));
    $('h1').textContent = a.name; $('.kind').textContent = `${a.kind[0].toUpperCase()}${a.kind.slice(1)}, ${a.year}${a.maker || DONE.has(a.id) ? '' : ' · provisional model'}`; $('.blurb').textContent = a.blurb;
    $('.facts').replaceChildren(...facts(a).map(([k, v]) => { const d = document.createElement('div'), b = document.createElement('b'); b.textContent = v; d.append(b, k); return d; }));
    $('.paint .opts').replaceChildren(...(a.variants || []).map((v, i) => button(v, i === p, () => { if (busy || i === p) return; p = i; show(); }))); $('.paint').hidden = (a.variants?.length || 0) < 2; mark(); places();
    const other = seen !== a.id; root.classList.toggle('changing', other); $('.wait').textContent = other ? 'Loading…' : ''; if (other) seen = null;   /* nothing but this word until the new aircraft is there */
    const slow = other ? 0 : setTimeout(() => { if (my === n) $('.kind').textContent += ' · loading…'; }, 350);
    if ((a.kind === 'boat') !== lake) { lake = !lake; img.style.backgroundImage = `url("${new URL(`./data/hangar/_${lake ? 'lake' : 'air'}.webp?v=1`, import.meta.url).href}")`; img.classList.add('on'); }   // the view moves to the lake or back: a picture of the empty landscape there until it is drawn
    let ok = false; try { ok = await put(a, p); } catch (e) { console.warn('hangar', e?.stack || e); }
    clearTimeout(slow); if (my !== n || !open) return; $('.kind').textContent = $('.kind').textContent.replace(' · loading…', ''); root.classList.remove('changing'); $('.wait').textContent = ''; if (ok) { seen = a.id; if (!navigator.connection?.saveData) setTimeout(ahead, 400); }
    if (!ok) img.style.backgroundImage = `url("${pic(a, p)}")`; img.classList.toggle('on', !ok);   // only when the aircraft itself did not load
  }
  const close = () => { open = false; removeEventListener('keydown', keys, true); root.classList.add('gone'); load.classList.remove('on'); setTimeout(() => { if (root.classList.contains('gone')) root.hidden = true; }, 750); document.body.classList.remove('hangar-on'); };
  async function fly() {
    if (busy) return; busy = true; n++; flyB.disabled = true; try { localStorage.setItem('swiss.hangar', JSON.stringify({ id: cur.id, paint: p, place: place.id, group })); } catch {}
    let to = place; if (to.anyField) { const l = (await fields()).filter((q) => q.field && q.L >= wants(cur) && (!glides(cur) || WINCH.has(q.field))); to = l[Math.floor(Math.random() * l.length)] || PLACES[1]; }
    if (to.field) to = { ...to, fly: to.L < wants(cur) };
    const me = cur.name.replace(/^Pilatus /, ''), far = to.runway || !/^(eiger|lake)$/.test(to.id); let t = 0; const bar = far ? setInterval(() => { t += 0.2; say(1 - Math.exp(-t / 5), to.runway ? 'Getting the airfield ready' : 'Loading the landscape'); }, 200) : 0;
    if (far) cover(to.id === 'runway' ? 'Meiringen' : to.any ? 'Somewhere in Switzerland' : to.name, to.fly ? `The runway is too short for your ${me}, so you start in the air above it.` : to.runway ? `Your ${me} ${cur.id === 'ranger' ? 'is being set on its catapult' : glides(cur) ? (WINCH.has(to.field) ? 'is being hooked to the winch' : 'starts in the air, this airfield has no winch') : 'is being rolled out to the runway'}.` : `Your ${me} is on its way there.`); else flyB.textContent = 'Getting it ready…';
    try { await go({ entry: cur, paint: p, place: to }); close(); } catch (e) { console.warn('hangar', e?.stack || e); load.classList.remove('on'); flyB.textContent = 'Did not load. Try again'; flyB.disabled = false; busy = false; return; } finally { clearInterval(bar); }
    flyB.textContent = 'Fly'; flyB.disabled = false; busy = false;
  }
  const keys = (e) => { e.stopPropagation(); if (load.classList.contains('on')) return;
    if (e.target === inp) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (hits.length) { hi = (hi + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; mk(); } e.preventDefault(); } else if (e.key === 'Enter') { if (!ul.hidden && hits[hi]) take(hits[hi]); e.preventDefault(); } else if (e.key === 'Escape') inp.blur(); return; }
    if (e.target === sel) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const l = list(), i = l.indexOf(cur); pick(l[(i + (e.key === 'ArrowRight' ? 1 : l.length - 1)) % l.length]); e.preventDefault(); } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A') { fly(); e.preventDefault(); } };
  addEventListener('keydown', keys, true); flyB.onclick = fly; flyB.textContent = 'Fly'; flyB.disabled = false; $('.map').onclick = () => { n++; close(); cinema(); }; window.__closeHangar = () => { if (open) { n++; close(); } };
  document.body.classList.add('hangar-on'); groups(); places();
  if (prepare) {
    cover('Swiss Flight Simulator', first ? 'Loading the mountains. The first time this takes a few minutes. Everything is then kept in your browser, so next time it opens much faster.' : 'Loading the mountains from your browser’s store.');
    prepare(say).catch((e) => console.warn('prepare', e)).then(() => { load.querySelector('p').textContent = ''; say(1, 'Getting your aircraft ready'); }).then(() => Promise.all([join?.(root), show().then(() => still?.())])).finally(() => load.classList.remove('on'));
  } else show();
}
