// The player's appearance: the options, a random "plausible" look, localStorage persistence, the translation of a look into
// body.js's buildBody() arguments (colours + opts), and the small "Your look" panel (swatches and tiles, a live preview in
// the scene: player.js frames the real player in a 3/4 front view while the panel is open).
//
// A look is a flat object of small integers (indices into the palettes below), saved as JSON in localStorage 'berkeley-avatar'.
// Nothing is gendered: "Look A / Look B" only set a starting silhouette (hair length, trousers or skirt); every option
// stays freely mixable afterwards.

export const KEY = 'berkeley-avatar';

// ---- palettes (the crowd's: life/people_toon.js SKINS and hair table, plus a few more)
export const SKINS = [0xffd6b8, 0xf2b48c, 0xd8946a, 0xa96f4c, 0x7a4a30, 0x55331f];
export const SKIN_NAMES = ['Fair', 'Light', 'Medium', 'Tan', 'Brown', 'Deep'];
export const HAIR_C = [0x2a2230, 0x5a3418, 0xa35a24, 0xd94a2b, 0xf2c84b, 0xb8b8c8, 0x4a7fe0, 0xe870b0];
export const HAIR_C_NAMES = ['Black', 'Brown', 'Chestnut', 'Ginger', 'Blond', 'Grey', 'Blue', 'Pink'];
export const TOP_C = [0xf2f2ee, 0x24242a, 0xd94a4a, 0xf08a3c, 0xfdb515, 0x4caf6e, 0x3fb5b0, 0x3f7fe0, 0x8a5bd0, 0xf08bb0];
export const TOP_C_NAMES = ['White', 'Black', 'Red', 'Orange', 'Gold', 'Green', 'Teal', 'Blue', 'Purple', 'Pink'];
export const BOT_C = [0x003262, 0x1b1b20, 0x4a545a, 0xc2a77a, 0x3d5f8f, 0xe8e6df, 0x5a6b3a, 0xa33b3b];
export const BOT_C_NAMES = ['Cal blue', 'Black', 'Charcoal', 'Khaki', 'Denim', 'White', 'Olive', 'Brick'];
export const SHOE_C = [0xffffff, 0x1b1b20, 0xd03a3a, 0x3f7fe0, 0xfdb515, 0x6b4a32];
export const SHOE_C_NAMES = ['White', 'Black', 'Red', 'Blue', 'Yellow', 'Brown'];
export const GEAR_C = [0x1c5fb8, 0xd03a3a, 0x22222a, 0xfdb515, 0x2f8f5b, 0xe870b0];
export const GEAR_C_NAMES = ['Blue', 'Red', 'Black', 'Gold', 'Green', 'Pink'];

export const HAIR_STYLES = [
  { id: 'short', name: 'Short', hs: 0 }, { id: 'buzz', name: 'Buzz', hs: 4 }, { id: 'swept', name: 'Swept', hs: 0 },
  { id: 'curly', name: 'Curly', hs: 3 }, { id: 'pony', name: 'Ponytail', hs: 0 }, { id: 'long', name: 'Long', hs: 1 },
  { id: 'wavy', name: 'Wavy', hs: 1 }, { id: 'bun', name: 'Bun', hs: 2 }, { id: 'bald', name: 'Bald', hs: 4 },
];
export const TOP_TYPES = ['T-shirt', 'Long sleeve', 'Hoodie'];
export const BOT_TYPES = ['Trousers', 'Shorts', 'Skirt'];
export const GLASSES = ['None', 'Thin', 'Thick'];
export const BEARDS = ['None', 'Stubble', 'Short'];

// field -> number of options (for validation)
const RANGE = { hair: HAIR_STYLES.length, hairC: HAIR_C.length, skin: SKINS.length, top: 3, topC: TOP_C.length, bot: 3, botC: BOT_C.length,
  shoes: SHOE_C.length, cap: 2, capC: GEAR_C.length, glasses: 3, pack: 2, packC: GEAR_C.length, beard: 3 };

// ---- random look: a plausible combination, from either starting silhouette
export function randomLook(rnd = Math.random) {
  const pick = (a) => a[Math.floor(rnd() * a.length)], chance = (p) => rnd() < p, int = (n) => Math.floor(rnd() * n);
  const hair = chance(0.5) ? pick(SHORT_HAIR) : pick(LONG_HAIR), bot = chance(0.1) ? 2 : chance(0.78) ? 0 : 1;   // hair length, bottom and beard are drawn independently
  return {
    hair, hairC: chance(0.88) ? int(6) : 6 + int(2), skin: int(SKINS.length),
    top: pick([0, 0, 1, 2]), topC: int(TOP_C.length), bot, botC: bot === 2 ? int(BOT_C.length) : pick([0, 1, 2, 3, 4, 4, 6]),
    shoes: int(SHOE_C.length), cap: chance(0.16) ? 1 : 0, capC: int(GEAR_C.length),
    glasses: chance(0.28) ? 1 + int(2) : 0, pack: chance(0.35) ? 1 : 0, packC: int(GEAR_C.length),
    beard: chance(0.2) ? 1 + int(2) : 0,
  };
}
// quick options: hair length (short = short, buzz, swept, curly, bald; long = long, wavy, ponytail, bun) and trousers / skirt
export const SHORT_HAIR = [0, 1, 2, 3, 8], LONG_HAIR = [4, 5, 6, 7];
export const isLongHair = (h) => LONG_HAIR.includes(h);
export function setHairLength(look, long) {
  if (isLongHair(look.hair) === long) return look;
  const pool = long ? [5, 6, 4, 7] : [0, 1, 2, 3];
  return { ...look, hair: pool[Math.floor(Math.random() * pool.length)] };
}
export function sanitize(l) {
  const base = randomLook(), out = {};
  for (const k of Object.keys(RANGE)) { const v = l && Number(l[k]); out[k] = Number.isInteger(v) && v >= 0 && v < RANGE[k] ? v : base[k]; }
  return out;
}
export function loadLook() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s === 'object') return sanitize(s);
  } catch (e) { /* private mode / corrupt: fall through */ }
  const l = randomLook(); saveLook(l); return l;
}
export function saveLook(l) { try { localStorage.setItem(KEY, JSON.stringify(l)); } catch (e) { /* ignore */ } }

// ---- the look -> body.js arguments. Hair styles the crowd builder does not have (buzz, swept, ponytail, wavy, side locks) are
// small geometry extras added before skinning (the same hook the love couple uses); the crowd's own hair gates handle the rest.
function bar(B, a, b, t, fix, ty = t) {          // a thin bar between two points (glasses frames), flat-shaded, slot 6 = fixed colour, no outline
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1;
  let sx = d[2] / l, sz = -d[0] / l; const sl = Math.hypot(sx, sz); if (sl < 0.2) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; } sx *= t / 2; sz *= t / 2;
  const pts = [];
  for (const p of [a, b]) for (const [su, uu] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push([p[0] + sx * su, p[1] + uu * ty / 2, p[2] + sz * su]);
  const tris = []; for (const [i, j, k, m] of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) tris.push([i, j, k], [i, k, m]);
  B.raw(pts, tris, { slot: 6, fix });
}
function glasses(B, fix, t) {
  const z = 0.186, hw = 0.052, hh = 0.04;
  for (const s of [-1, 1]) {
    const cx = 0.07 * s, cy = 1.31, x0 = cx - hw, x1 = cx + hw, y0 = cy - hh, y1 = cy + hh;
    bar(B, [x0, y1, z], [x1, y1, z], t, fix); bar(B, [x0, y0, z], [x1, y0, z], t, fix);
    bar(B, [x0, y0, z], [x0, y1, z], t, fix); bar(B, [x1, y0, z], [x1, y1, z], t, fix);
    bar(B, [cx + hw * s, cy + hh * 0.6, z], [0.168 * s, cy + 0.02, 0.03], t * 0.8, fix);
  }
  bar(B, [-0.018, 1.322, z], [0.018, 1.322, z], t, fix);
}
const mix = (a, b, t) => {
  const ch = (s) => { const x = (a >> s) & 255, y = (b >> s) & 255; return Math.round(x + (y - x) * t); };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
const tr = (y, rx, rz, cz = 0) => ({ y, rx, rz, cz });

export function bodyArgs(L) {
  const hairDef = HAIR_STYLES[L.hair], hid = hairDef.id, cap = !!L.cap, skin = SKINS[L.skin], hairHex = HAIR_C[L.hairC];
  const extra = (B) => {
    const H = { slot: 3 };
    if (hid === 'buzz' && !cap) B.ellipsoid(0.174, 0.165, 0.174, 3, 10, { ...H, tf: { p: [0, 1.37, -0.01] } });
    if (hid === 'swept' && !cap) B.ellipsoid(0.1, 0.03, 0.09, 2, 8, { ...H, tf: { p: [0.02, 1.505, 0.085], rx: -0.3 } });
    if (hid === 'pony') {
      B.tube([tr(1.43, 0.045, 0.045, -0.19), tr(1.29, 0.05, 0.05, -0.245), tr(1.12, 0.045, 0.045, -0.26), tr(1.0, 0.014, 0.014, -0.245)], 6, { ...H, capTop: false, capBot: false });
      B.ellipsoid(0.05, 0.03, 0.05, 2, 6, { slot: 11, fix: 0xd94a2b, tf: { p: [0, 1.4, -0.195] } });                    // hair tie
    }
    if (hid === 'long') for (const s of [-1, 1]) B.ellipsoid(0.034, 0.17, 0.075, 3, 8, { ...H, tf: { p: [0.168 * s, 1.15, -0.015] } });
    if (hid === 'wavy') {
      if (!cap) B.ellipsoid(0.172, 0.08, 0.125, 3, 10, { ...H, tf: { p: [0, 1.44, 0.082], rx: 0.28 } });                  // bangs
      for (const s of [-1, 1]) {
        B.ellipsoid(0.045, 0.1, 0.075, 3, 8, { ...H, tf: { p: [0.158 * s, 1.22, -0.02] } });
        B.ellipsoid(0.048, 0.1, 0.075, 3, 8, { ...H, tf: { p: [0.185 * s, 1.1, -0.03] } });
        B.ellipsoid(0.048, 0.1, 0.075, 3, 8, { ...H, tf: { p: [0.162 * s, 0.98, -0.03] } });
      }
    }
    if (L.top === 2) B.ellipsoid(0.15, 0.07, 0.085, 3, 8, { slot: 0, tf: { p: [0, 1.14, -0.1] } });                          // hoodie: the hood, resting on the shoulders
    if (L.beard === 1) B.ellipsoid(0.124, 0.08, 0.112, 3, 8, { slot: 11, fix: mix(skin, hairHex, 0.5), tf: { p: [0, 1.172, 0.043] } });   // stubble
    if (L.beard === 2) {
      B.ellipsoid(0.128, 0.085, 0.115, 3, 8, { slot: 11, fix: hairHex, tf: { p: [0, 1.17, 0.045] } });                         // short beard + sideburns
      for (const s of [-1, 1]) B.ellipsoid(0.03, 0.07, 0.07, 2, 6, { slot: 11, fix: hairHex, tf: { p: [0.135 * s, 1.22, 0.03] } });
    }
    if (L.glasses === 1) glasses(B, 0x20242a, 0.007);
    if (L.glasses === 2) glasses(B, 0x0b0b0e, 0.014);
  };
  return {
    look: { shirt: TOP_C[L.topC], pants: BOT_C[L.botC], skin, hair: hairHex, shoes: SHOE_C[L.shoes], pack: GEAR_C[L.packC], cap: GEAR_C[L.capC] },
    opts: {
      flags: { 1: L.pack ? 1 : 0, 3: cap ? 1 : 0, 4: L.bot === 2 ? 1 : 0, 6: L.top === 0 ? 0 : 1 },
      hairStyle: hairDef.hs, shortSleeves: L.top === 0, bareLegs: L.bot !== 0, extra,
    },
  };
}

// ---------------------------------------------------------------------------------------------------------------- the panel
const hex = (h) => '#' + h.toString(16).padStart(6, '0');
const CSS = `
.avp { position: fixed; z-index: 18; left: 16px; top: 14px; width: 304px; max-height: calc(100vh - 14px - 166px); overflow-y: auto; scrollbar-width: none;
  background: var(--panel); border: 1px solid var(--rule); border-radius: 10px; box-shadow: 0 12px 32px rgba(0,0,0,.35); padding: 14px 14px 12px;
  -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); font-family: var(--mono); color: var(--ink); line-height: 1.4;
  transition: opacity .2s, transform .2s; }
.avp::-webkit-scrollbar { display: none; }
.avp[hidden] { display: none; }
.avp h2 { font-family: var(--serif); font-weight: 500; font-size: 21px; letter-spacing: -.01em; margin: 0; line-height: 1.15; }
.avp .top { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
.avp .top h2 { flex: 1; }
.avp .top button { height: 30px; padding: 0 10px; font-size: 12px; display: inline-flex; align-items: center; gap: 6px; }
.avp .top .x { width: 30px; padding: 0; justify-content: center; border-radius: 50%; font-size: 14px; }
.avp .top svg { width: 16px; height: 16px; transition: transform .35s; }
.avp .top .dice.roll svg { transform: rotate(360deg) scale(1.15); }
.avp .lab { display: block; color: var(--soft); font-size: 11.5px; font-weight: 500; margin: 11px 0 5px; }
.avp .lab:first-of-type { margin-top: 0; }
.avp .grp { display: flex; flex-wrap: wrap; gap: 6px; }
.avp button { font: inherit; font-size: 12px; }
.avp .pill { padding: 5px 10px; min-height: 28px; border-radius: 999px; }
.avp .pill.sel { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
.avp .pill.dim { opacity: .55; }
.avp .pairs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.avp .pairs .lab { margin-top: 0; }
.avp .seg { display: flex; padding: 3px; gap: 2px; background: rgba(255,255,255,.05); border-radius: 999px; }
.avp .seg button { flex: 1; border: 0; background: transparent; border-radius: 999px; padding: 5px 4px; color: var(--soft); min-height: 28px; }
.avp .seg button:hover { color: var(--ink); background: rgba(255,255,255,.06); }
.avp .seg button.sel { background: var(--accent); color: var(--accent-ink); }
.avp .tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.avp .tile { text-align: left; padding: 7px 10px 8px; border-radius: 8px; line-height: 1.25; }
.avp .tile b { display: block; font-family: var(--serif); font-weight: 500; font-size: 15px; }
.avp .tile small { color: var(--soft); font-size: 10.5px; }
.avp .tile.sel { background: rgba(143,180,236,.18); border-color: var(--accent); }
.avp .tile.sel small { color: var(--ink); }
.avp .sw { width: 26px; height: 26px; padding: 0; border-radius: 50%; border: 2px solid rgba(255,255,255,.2); }
.avp .sw.sel { border-color: #fff; box-shadow: 0 0 0 2px var(--accent); }
.avp .sw:hover { border-color: rgba(255,255,255,.7); }
.avp .tabs { display: flex; gap: 2px; margin: 12px 0 2px; padding: 3px; background: rgba(255,255,255,.05); border-radius: 999px; }
.avp .tabs button { flex: 1; border: 0; background: transparent; border-radius: 999px; padding: 5px 0; color: var(--soft); }
.avp .tabs button:hover { color: var(--ink); background: rgba(255,255,255,.06); }
.avp .tabs button.sel { background: rgba(255,255,255,.14); color: var(--ink); }
.avp .page { min-height: 210px; }
.avp .page[hidden] { display: none; }
.avp .done { width: 100%; margin-top: 12px; padding: 7px; }
.avp button:focus-visible, .avchip:focus-visible, .lookbtn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.avchip { top: calc(max(12px, env(safe-area-inset-top)) + 40px); display: flex; align-items: center; gap: 7px; }
.avchip[hidden] { display: none; }
.panel:not(.hidden) ~ .avchip { display: none; }
.dots { display: inline-flex; }
.dots i { width: 11px; height: 11px; border-radius: 50%; border: 1.5px solid rgba(255,255,255,.35); margin-right: -3px; }
.lookbtn { width: 100%; margin-top: 6px; display: flex; align-items: center; gap: 9px; text-align: left; padding: 6px 10px; font-size: 12px; }
.lookbtn small { margin-left: auto; color: var(--soft); font-size: 11px; }
body.cinema .avchip, body.cinema .avp { display: none !important; }
body.avopen #openPanel, body.avopen #plHint { display: none !important; }
@media (max-width: 640px) {
  .avp { left: 0; right: 0; top: auto; bottom: 0; width: auto; max-height: 56vh; border-radius: 14px 14px 0 0; padding: 12px 14px calc(12px + env(safe-area-inset-bottom)); }
  .avp .sw { width: 30px; height: 30px; }
  .avp .pill { min-height: 32px; }
  .avp .page { min-height: 0; }
  body.avopen .plhud, body.avopen #locTag, body.avopen #walkBadge, body.avopen #toast { display: none !important; }
}
`;
const DICE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><circle cx="8.5" cy="8.5" r="1.1" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.1" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.1" fill="currentColor"/></svg>';

// api: { getLook(), setLook(look), onPreview(on, layout), }   (player.js)
export function createAppearanceUI(api) {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const pills = (k, names, cls = 'pill') => names.map((n, i) => `<button type="button" role="radio" class="${cls}" data-k="${k}" data-v="${i}">${n}</button>`).join('');
  const sws = (k, cols, names) => cols.map((c, i) => `<button type="button" role="radio" class="sw" data-k="${k}" data-v="${i}" style="background:${hex(c)}" title="${names[i]}" aria-label="${names[i]}"></button>`).join('');
  const grp = (label, inner) => `<span class="lab">${label}</span><div class="grp" role="radiogroup" aria-label="${label}">${inner}</div>`;
  const el = document.createElement('div');
  el.className = 'avp'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Your look');
  el.innerHTML = `
    <div class="top"><h2>Your look</h2><button type="button" class="dice" title="Randomise" aria-label="Randomise">${DICE}Randomise</button><button type="button" class="x" title="Close (Esc)" aria-label="Close">✕</button></div>
    <div class="pairs">
      <div><span class="lab">Hair</span><div class="seg" role="radiogroup" aria-label="Hair length"><button type="button" role="radio" data-k="hairLen" data-v="0">Short</button><button type="button" role="radio" data-k="hairLen" data-v="1">Long</button></div></div>
      <div><span class="lab">Bottom</span><div class="seg" role="radiogroup" aria-label="Bottom"><button type="button" role="radio" data-k="botSel" data-v="0">Trousers</button><button type="button" role="radio" data-k="botSel" data-v="2">Skirt</button></div></div>
    </div>
    ${grp('Skin tone', sws('skin', SKINS, SKIN_NAMES))}
    <div class="tabs" role="tablist"><button type="button" role="tab" data-tab="0">Hair</button><button type="button" role="tab" data-tab="1">Clothes</button><button type="button" role="tab" data-tab="2">Extras</button></div>
    <div class="page" data-page="0">${grp('Hair style', pills('hair', HAIR_STYLES.map((h) => h.name)))}${grp('Hair colour', sws('hairC', HAIR_C, HAIR_C_NAMES))}</div>
    <div class="page" data-page="1" hidden>${grp('Top', pills('top', TOP_TYPES))}${grp('Top colour', sws('topC', TOP_C, TOP_C_NAMES))}${grp('Bottom', pills('bot', BOT_TYPES))}${grp('Bottom colour', sws('botC', BOT_C, BOT_C_NAMES))}${grp('Shoes', sws('shoes', SHOE_C, SHOE_C_NAMES))}</div>
    <div class="page" data-page="2" hidden>${grp('Cap', pills('cap', ['None', 'Cap']) + sws('capC', GEAR_C, GEAR_C_NAMES))}${grp('Glasses', pills('glasses', GLASSES))}${grp('Backpack', pills('pack', ['None', 'Backpack']) + sws('packC', GEAR_C, GEAR_C_NAMES))}${grp('Beard', pills('beard', BEARDS))}</div>
    <button type="button" class="done">Done</button>`;
  document.body.appendChild(el);

  const chip = document.createElement('button');
  chip.type = 'button'; chip.className = 'fab avchip'; chip.hidden = true; chip.title = 'Change your look'; chip.innerHTML = '<span class="dots"></span>Your look';
  document.body.appendChild(chip);
  const dotEls = [];
  const dotHosts = [chip.querySelector('.dots')];
  const menuBtn = document.getElementById('btnLook');
  if (menuBtn) { menuBtn.innerHTML = '<span class="dots"></span>Appearance<small>hair, skin, clothes</small>'; dotHosts.push(menuBtn.querySelector('.dots')); }
  for (const h of dotHosts) for (let i = 0; i < 3; i++) { const d = document.createElement('i'); h.appendChild(d); dotEls.push(d); }

  let open = false, tab = 0, look = api.getLook();
  const q = (s) => [...el.querySelectorAll(s)];
  function render() {
    for (const b of q('button[data-k]')) {
      const k = b.dataset.k, v = +b.dataset.v;
      let sel = look[k] === v;
      if (k === 'hairLen') sel = isLongHair(look.hair) === !!v; else if (k === 'botSel') sel = look.bot === v;
      if (k === 'capC') sel = look.cap && look.capC === v; else if (k === 'packC') sel = look.pack && look.packC === v;
      b.classList.toggle('sel', sel); b.setAttribute('aria-checked', sel ? 'true' : 'false');
    }
    // roving tabindex: one stop per group (the selected one; the first when none is)
    for (const g of q('[role=radiogroup]')) {
      const bs = [...g.querySelectorAll('button')]; const cur = bs.find((b) => b.classList.contains('sel')) || bs[0];
      bs.forEach((b) => { b.tabIndex = b === cur ? 0 : -1; });
    }
    const hairless = HAIR_STYLES[look.hair].id === 'bald';
    q('[data-k=hairC]').forEach((b) => b.classList.toggle('dim', hairless));
    q('.tabs button').forEach((b) => { const s = +b.dataset.tab === tab; b.classList.toggle('sel', s); b.setAttribute('aria-selected', s); b.tabIndex = s ? 0 : -1; });
    q('.page').forEach((p) => { p.hidden = +p.dataset.page !== tab; });
    const cols = [hex(SKINS[look.skin]), hex(HAIR_C[look.hairC]), hex(TOP_C[look.topC])];
    dotEls.forEach((d, i) => { d.style.background = cols[i % 3]; });
  }
  function change(next) { look = next; api.setLook(look); render(); }
  function layout() {                            // where the character should appear: the free part of the screen (right of the card, or above the sheet)
    const W = innerWidth, H = innerHeight, r = el.getBoundingClientRect();
    if (W <= 640) { const top = Math.max(120, r.top); return { fx: 0.5, fy: top * 0.52 / H, h: Math.min(0.8, top * 0.84 / H) }; }
    return { fx: (r.right + W) / 2 / W, fy: 0.5, h: 0.64 };
  }
  function relayout() { if (open) api.onPreview(true, layout()); }
  function setOpen(on) {
    if (on === open) return;
    open = on; el.hidden = !on; document.body.classList.toggle('avopen', on);
    chip.hidden = on || !walking;
    if (on) { look = api.getLook(); render(); api.onPreview(true, layout()); setTimeout(() => { relayout(); const f = el.querySelector('.seg .sel') || el.querySelector('button'); if (f) f.focus({ preventScroll: true }); }, 30); }
    else api.onPreview(false);
  }
  let walking = false;

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('x') || b.classList.contains('done')) { setOpen(false); return; }
    if (b.classList.contains('dice')) {
      b.classList.add('roll'); setTimeout(() => b.classList.remove('roll'), 380);
      change(randomLook()); return;
    }
    if (b.dataset.tab) { tab = +b.dataset.tab; render(); relayout(); return; }
    const k = b.dataset.k; if (!k) return;
    const v = +b.dataset.v;
    if (k === 'hairLen') change(setHairLength(look, !!v));
    else if (k === 'botSel') change({ ...look, bot: v });
    else if (k === 'capC') change({ ...look, cap: 1, capC: v });
    else if (k === 'packC') change({ ...look, pack: 1, packC: v });
    else change({ ...look, [k]: v });
  });
  // keys: arrows move within a group (and select), Esc closes; nothing reaches the walk controls
  el.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') { setOpen(false); e.preventDefault(); return; }
    if (!e.key.startsWith('Arrow')) return;
    const g = e.target.closest('[role=radiogroup], [role=tablist]'); if (!g) return;
    const bs = [...g.querySelectorAll('button')], i = bs.indexOf(e.target); if (i < 0) return;
    const n = bs[(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length];
    e.preventDefault(); n.focus(); n.click();
  });
  el.addEventListener('keyup', (e) => e.stopPropagation());
  el.addEventListener('wheel', (e) => e.stopPropagation(), { passive: true });
  chip.addEventListener('click', () => setOpen(true));
  chip.addEventListener('keydown', (e) => e.stopPropagation());
  window.addEventListener('keydown', (e) => { if (open && e.key === 'Escape') { setOpen(false); e.preventDefault(); } }, true);   // Esc closes even when the focus is on the canvas
  addEventListener('resize', relayout);

  return {
    open: () => setOpen(true), close: () => setOpen(false), get isOpen() { return open; },
    setWalking(on) { walking = on; chip.hidden = !on || open; if (!on && open) setOpen(false); },
    refresh() { look = api.getLook(); render(); },
  };
}
