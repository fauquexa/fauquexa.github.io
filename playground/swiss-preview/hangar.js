// Start screen: choose the aircraft, its paint and where to start while the map loads behind it.
// Pictures: data/hangar/<id>_<paint number>.webp, rendered with the map itself (no photographs).
import { START } from './mirage.js?v=c1222m';
import { AIRCRAFT } from './aircraft/index.js?v=c1222m';

const MIRAGE = {
  id: 'mirage', name: 'Mirage IIIRS', year: 1964, kind: 'reconnaissance jet', maker: 'Dassault / F+W Emmen',
  blurb: 'The Swiss Air Force’s Mach 2 camera ship, flown from 1964 to 2003. Take it in the black farewell paint of Fliegerstaffel 10 or in its pearl grey.',
  variants: ['R-2110 farewell black', 'R-2116 pearl grey'], facts: [['Speed', 'Mach 2'], ['Thrust', '59 kN'], ['Span', '8.2 m']],
};
export const PLACES = [
  { id: 'eiger', name: 'Eiger', note: 'over Grindelwald', ...START, sun: 18.3 },
  { id: 'runway', name: 'Meiringen runway', note: 'take off yourself', runway: true, E: 2649950, N: 1177087, agl: 300, to: [2652300, 1176695], kmh: 400, sun: 9.4 },
  { id: 'lauter', name: 'Lauterbrunnen', note: 'between the cliffs', E: 2635450, N: 1164600, agl: 330, to: [2635650, 1161900], kmh: 520, sun: 11.2 },
  { id: 'oeschinen', name: 'Oeschinensee', note: 'Bernese Alps', E: 2618600, N: 1150900, h: 2300, agl: 900, to: [2621900, 1149700], kmh: 560, sun: 11.2 },
  { id: 'matterhorn', name: 'Matterhorn', note: 'Zermatt', E: 2623600, N: 1096800, h: 3900, agl: 1500, to: [2617100, 1091700], kmh: 600, sun: 8.4 },
  { id: 'bernina', name: 'Piz Bernina', note: 'Engadin', E: 2793500, N: 1145600, h: 4000, agl: 1500, to: [2790000, 1139700], kmh: 600, sun: 17.9 },
  { id: 'saentis', name: 'Säntis', note: 'Alpstein', E: 2746900, N: 1238600, h: 2700, agl: 900, to: [2744000, 1234800], kmh: 580, sun: 18.2 },
  { id: 'creux', name: 'Creux du Van', note: 'Jura', E: 2548700, N: 1201300, h: 1500, agl: 700, to: [2546500, 1198500], kmh: 520, sun: 9.0 },
];
export const HANGAR = [MIRAGE, ...AIRCRAFT.filter((a) => a.published !== false)];

const CSS = `
#hangar{position:fixed;inset:0;z-index:60;background:#0d1114;color:#fff;font-family:"Public Sans",system-ui,sans-serif;overflow:hidden;transition:opacity .7s;user-select:none}
#hangar.gone{opacity:0;pointer-events:none}
#hangar .pic{position:absolute;inset:0;background-size:cover;background-position:50% 45%;opacity:0;transition:opacity .6s}#hangar .pic.on{opacity:1}
#hangar .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,12,15,.5) 0,rgba(8,12,15,0) 22%,rgba(8,12,15,0) 42%,rgba(8,12,15,.86) 100%)}
#hangar header{position:absolute;left:clamp(16px,4vw,56px);right:clamp(16px,4vw,56px);top:clamp(14px,3vh,30px);display:flex;justify-content:space-between;align-items:center;gap:16px;font-size:14px}
#hangar header b{font:600 20px Newsreader,Georgia,serif}
#hangar button{font:inherit;color:inherit;background:none;border:0;cursor:pointer;border-radius:6px;padding:0}#hangar button:focus-visible{outline:2px solid #fff;outline-offset:3px}
#hangar nav{display:flex;gap:20px;align-items:center}#hangar nav a{color:inherit}#hangar .map{padding:8px 0;text-decoration:underline;text-underline-offset:3px;text-decoration-thickness:1px}
#hangar main{position:absolute;left:clamp(16px,4vw,56px);right:clamp(16px,4vw,56px);bottom:clamp(12px,2.6vh,28px)}
#hangar .row{display:flex;align-items:flex-end;justify-content:space-between;gap:28px;flex-wrap:wrap}
#hangar h1{font:600 clamp(34px,5.6vw,76px)/1 Newsreader,Georgia,serif;margin:0 0 8px;letter-spacing:-.01em;color:#fff}
#hangar .kind{font-size:15px;margin:0 0 8px;color:#dfe5e6}#hangar .blurb{max-width:58ch;margin:0;font-size:15px;line-height:1.5;color:#dfe5e6}
#hangar .facts{display:flex;gap:26px;margin:12px 0 0;padding:0}#hangar .facts div{font-size:13px;color:#c3cccd}#hangar .facts b{display:block;font-size:19px;font-weight:600;color:#fff;font-variant-numeric:tabular-nums}
#hangar .set{display:grid;gap:12px;min-width:min(340px,100%)}#hangar .set span{display:block;font-size:13px;color:#c3cccd;margin-bottom:5px}
#hangar .opts{display:flex;flex-wrap:wrap;gap:6px}#hangar .opts button{padding:7px 11px;font-size:13.5px;background:rgba(255,255,255,.13);min-height:34px}#hangar .opts button[aria-pressed=true]{background:#fff;color:#12181b}
#hangar select{font:inherit;font-size:14px;color:#fff;background:#1d2529;border:1px solid rgba(255,255,255,.35);border-radius:6px;padding:8px 10px;width:100%;min-height:38px}
#hangar .fly{background:#d52b1e;color:#fff;font-size:18px;font-weight:600;padding:13px 26px;min-height:50px;width:100%}#hangar .fly:hover{background:#e23a2c}#hangar .fly[disabled]{opacity:.75;cursor:wait}
#hangar .strip{display:flex;gap:8px;margin-top:20px;overflow-x:auto;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.35) transparent;padding:3px 3px 8px}
#hangar .strip button{flex:0 0 136px;height:78px;border-radius:7px;background-size:cover;background-position:50% 45%;background-color:#2a3439;position:relative;overflow:hidden;opacity:.72;transition:opacity .2s;text-align:left}
#hangar .strip button::after{content:attr(data-n);position:absolute;inset:auto 0 0 0;padding:14px 8px 6px;font-size:12.5px;font-weight:600;background:linear-gradient(0deg,rgba(8,12,15,.85),rgba(8,12,15,0))}
#hangar .strip button:hover{opacity:1}#hangar .strip button[aria-pressed=true]{opacity:1;box-shadow:0 0 0 2px #fff}
#hangar .bar{position:absolute;left:0;bottom:0;height:3px;width:100%;background:#fff;transform-origin:0 50%;transform:scaleX(0);transition:transform .4s,opacity .6s}
@media (max-width:760px),(max-height:560px){#hangar .blurb,#hangar .facts{display:none}#hangar .strip button{flex-basis:104px;height:58px}#hangar .strip{margin-top:12px}#hangar .row{gap:12px}#hangar .set{width:100%;gap:8px}}
@media (prefers-reduced-motion:reduce){#hangar,#hangar .pic{transition:none}}`;

const pic = (a, i) => new URL(`./data/hangar/${a.id}_${i}.webp?v=1`, import.meta.url).href;
function facts(a) {
  if (a.facts) return a.facts; const f = a.flight; if (!f) return [];
  const r = [], v = f.speeds?.cruiseMax || f.speeds?.levelSeaLevel || f.limits?.vmo || f.limits?.vne; if (v) r.push(['Speed', `${Math.round(v * 3.6 / 5) * 5} km/h`]);
  if (f.power?.max) r.push(['Power', `${Math.round(f.power.max / 735.5).toLocaleString('en')} hp`]); else if (f.thrust?.max) r.push(['Thrust', `${Math.round(f.thrust.max / 1000)} kN`]); if (f.span) r.push(['Span', `${f.span.toFixed(1)} m`]); return r;
}

/** go({ entry, paint, place }) starts the flight and resolves when the aircraft is there; map() closes the screen for looking around */
export function openHangar({ go, map, ready }) {
  let st = {}; try { st = JSON.parse(localStorage.getItem('swiss.hangar') || '{}'); } catch {}
  let k = Math.max(0, HANGAR.findIndex((a) => a.id === st.id)), p = st.paint || 0, place = PLACES.find((q) => q.id === st.place) || PLACES[0], busy = false, cur = 0;
  let root = document.getElementById('hangar'), el;
  if (!root) {
    const css = document.createElement('style'); css.textContent = CSS; document.head.append(css); root = document.createElement('div'); root.id = 'hangar'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Choose an aircraft');
    root.innerHTML = `<div class="pic"></div><div class="pic"></div><div class="shade"></div><header><b>Switzerland in 3D</b><nav><a href="./swiss-preview/aircraft/credits.html" target="_blank" rel="noopener">Sounds and sources</a><button class="map">Look at the map without flying</button></nav></header>
<main><div class="row"><div><h1></h1><p class="kind"></p><p class="blurb"></p><div class="facts"></div></div><div class="set"><div class="paint"><span>Paint</span><div class="opts"></div></div><label><span>Start</span><select></select></label><button class="fly">Fly</button></div></div><div class="strip"></div></main><div class="bar"></div>`; document.body.append(root);
  }
  root.classList.remove('gone'); root.hidden = false; const $ = (s) => root.querySelector(s), pics = root.querySelectorAll('.pic');
  el = { sel: $('select'), strip: $('.strip'), fly: $('.fly') };
  el.sel.innerHTML = PLACES.map((q) => `<option value="${q.id}">${q.name}, ${q.note}</option>`).join(''); el.sel.value = place.id; el.sel.onchange = () => { place = PLACES.find((q) => q.id === el.sel.value); };
  el.strip.innerHTML = ''; HANGAR.forEach((a, i) => { const b = document.createElement('button'); b.dataset.n = a.name.replace(/^Pilatus /, ''); b.setAttribute('aria-label', a.name); b.style.backgroundImage = `url("${pic(a, 't')}")`; b.onclick = () => { k = i; p = 0; show(); }; el.strip.append(b); });
  function show() {
    const a = HANGAR[k]; p = Math.min(p, Math.max(0, (a.variants?.length || 1) - 1));
    $('h1').textContent = a.name; $('.kind').textContent = `${a.kind[0].toUpperCase()}${a.kind.slice(1)}, ${a.year}${a.maker ? '' : ' · provisional model'}`; $('.blurb').textContent = a.blurb;
    $('.facts').innerHTML = ''; for (const [n, v] of facts(a)) { const d = document.createElement('div'), b = document.createElement('b'); b.textContent = v; d.append(b, n); $('.facts').append(d); }
    const o = $('.opts'); o.innerHTML = ''; (a.variants || []).forEach((v, i) => { const b = document.createElement('button'); b.textContent = v; b.setAttribute('aria-pressed', i === p); b.onclick = () => { p = i; show(); }; o.append(b); }); $('.paint').hidden = (a.variants?.length || 0) < 2;
    [...el.strip.children].forEach((b, i) => { b.setAttribute('aria-pressed', i === k); if (i === k) b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
    const u = pic(a, p), im = new Image(), want = `${k}/${p}`; root.dataset.want = want; im.onload = () => { if (root.dataset.want !== want) return; cur = 1 - cur; pics[cur].style.backgroundImage = `url("${u}")`; pics[cur].classList.add('on'); pics[1 - cur].classList.remove('on'); }; im.src = u;
  }
  const close = () => { removeEventListener('keydown', keys, true); clearInterval(tick); root.classList.add('gone'); setTimeout(() => { root.hidden = true; }, 750); document.body.classList.remove('hangar-on'); };
  async function fly() {
    if (busy) return; busy = true; el.fly.disabled = true; el.fly.textContent = 'Getting it ready…';
    try { localStorage.setItem('swiss.hangar', JSON.stringify({ id: HANGAR[k].id, paint: p, place: place.id })); } catch {}
    try { await go({ entry: HANGAR[k], paint: p, place }); close(); } catch (e) { console.warn('hangar', e?.stack || e); el.fly.textContent = 'Did not load. Try again'; el.fly.disabled = false; busy = false; return; }
    el.fly.textContent = 'Fly'; el.fly.disabled = false; busy = false;
  }
  const keys = (e) => { if (e.target === el.sel) return; const n = HANGAR.length;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { k = (k + (e.key === 'ArrowRight' ? 1 : n - 1)) % n; p = 0; show(); } else if (e.key === 'Enter' && e.target.tagName !== 'BUTTON') fly(); else if (e.key === 'Escape') { close(); map(); } else if (e.key === 'Tab' || e.key === 'Enter' || e.key === ' ') return void e.stopPropagation(); else return void e.stopPropagation();
    e.preventDefault(); e.stopPropagation(); };
  addEventListener('keydown', keys, true); el.fly.onclick = fly; $('.map').onclick = () => { close(); map(); };
  const tick = setInterval(() => { const r = ready(), b = $('.bar'); b.style.transform = `scaleX(${r})`; b.style.opacity = r >= 1 ? 0 : 1; }, 200);
  document.body.classList.add('hangar-on'); show();
}
