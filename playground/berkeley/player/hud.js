// Minimal HUD in the map's panel style: interaction prompt, speedometer, a small heading-up radar, first-time hints.
// DOM is only touched when a value changes (and the radar at 10 Hz).

const CSS = `
.plhud { position: fixed; z-index: 16; pointer-events: none; font-family: var(--mono); color: var(--ink); }
.plhud[hidden] { display: none !important; }
.plpill { background: var(--panel); border: 1px solid var(--rule); border-radius: 999px; -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px); }
#plPrompt { left: 50%; bottom: 74px; transform: translateX(-50%); padding: 7px 14px 7px 8px; font-size: 13px; display: flex; gap: 9px; align-items: center; transition: opacity .18s; }
#plPrompt kbd { font-size: 12px; padding: 1px 7px; color: var(--accent-ink); background: var(--accent); border: 0; border-radius: 5px; font-weight: 600; }
#plPrompt small { color: var(--soft); font-size: 11.5px; }
#plSpeed { left: 162px; bottom: 18px; width: 128px; padding: 9px 14px 10px; border-radius: 10px; text-align: left; }
#plSpeed .v { font-family: var(--code); font-size: 30px; line-height: 1; font-weight: 500; letter-spacing: -1px; }
#plSpeed .u { font-family: var(--code); font-size: 10.5px; color: var(--soft); margin-left: 4px; }
#plSpeed .g { float: right; font-family: var(--code); font-size: 12px; color: var(--accent); margin-top: 3px; }
#plSpeed .bar { height: 3px; border-radius: 9px; background: rgba(255,255,255,.1); margin-top: 7px; overflow: hidden; }
#plSpeed .bar i { display: block; height: 100%; width: 0; background: var(--accent); }
#plSpeed .n { font-size: 10.5px; color: var(--soft); margin-top: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
#plRadar { left: 18px; bottom: 18px; width: 132px; height: 132px; border-radius: 50%; overflow: hidden; }
#plHint { left: 18px; top: 50%; transform: translateY(-50%); padding: 12px 16px; border-radius: 10px; font-size: 12px; line-height: 1.75; max-width: 250px; transition: opacity .6s; }
#plHint b { font-family: var(--serif); font-size: 15px; font-weight: 500; display: block; margin-bottom: 3px; }
#plHint kbd { color: var(--ink); }
#plHint span { color: var(--soft); }
@media (max-width: 640px) { #plRadar { width: 96px; height: 96px; } #plSpeed { left: 124px; } }
`;

export function createHUD() {
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const mk = (id, cls, html = '') => { const d = document.createElement('div'); d.id = id; d.className = 'plhud ' + cls; d.innerHTML = html; d.hidden = true; document.body.appendChild(d); return d; };
  const prompt = mk('plPrompt', 'plpill', '<kbd>E</kbd><span class="a"></span><small class="b"></small>');
  const speed = mk('plSpeed', 'plpill', '<span class="g">D</span><span class="v">0</span><span class="u">km/h</span><div class="bar"><i></i></div><div class="n"></div>');
  const radarBox = mk('plRadar', 'plpill', '');
  const hint = mk('plHint', 'plpill', '');
  const cv = document.createElement('canvas'); cv.width = cv.height = 264; cv.style.width = cv.style.height = '100%'; radarBox.appendChild(cv);
  const cx = cv.getContext('2d');
  const pa = prompt.querySelector('.a'), pb = prompt.querySelector('.b');
  const sv = speed.querySelector('.v'), sg = speed.querySelector('.g'), sb = speed.querySelector('.bar i'), sn = speed.querySelector('.n');
  let pTxt = '', pSub = '', sKmh = -1, sGear = '', sFrac = -1, sName = '', hintT = 0;

  function setPrompt(text, sub) {
    if (!text) { if (!prompt.hidden) prompt.hidden = true; pTxt = ''; return; }
    if (text !== pTxt) { pa.textContent = text; pTxt = text; }
    if (sub !== pSub) { pb.textContent = sub || ''; pSub = sub; }
    if (prompt.hidden) prompt.hidden = false;
  }
  function setSpeed(on, kmh, gear, frac, name) {
    if (!on) { if (!speed.hidden) speed.hidden = true; return; }
    if (speed.hidden) speed.hidden = false;
    const k = Math.round(kmh);
    if (k !== sKmh) { sv.textContent = String(k); sKmh = k; }
    if (gear !== sGear) { sg.textContent = gear; sGear = gear; }
    const f = Math.round(frac * 50) / 50;
    if (f !== sFrac) { sb.style.width = (f * 100).toFixed(0) + '%'; sFrac = f; }
    if (name !== sName) { sn.textContent = name; sName = name; }
  }
  // radar: heading-up, 60 m radius; dots from a flat array [x, z, kind...] (kind 1 car, 2 cart, 3 scooter, 4 person)
  function radar(on, px, pz, heading, dots, n, ownKind) {
    if (!on) { if (!radarBox.hidden) radarBox.hidden = true; return; }
    if (radarBox.hidden) radarBox.hidden = false;
    const W = 264, R = W / 2, s = R / 60;
    cx.clearRect(0, 0, W, W);
    cx.fillStyle = 'rgba(255,255,255,0.035)'; cx.beginPath(); cx.arc(R, R, R * 0.5, 0, Math.PI * 2); cx.fill();
    cx.strokeStyle = 'rgba(255,255,255,0.09)'; cx.lineWidth = 2; cx.beginPath(); cx.arc(R, R, R * 0.5, 0, Math.PI * 2); cx.stroke();
    const c = Math.cos(heading), sn_ = Math.sin(heading);
    // world (dx, dz) -> screen: forward (sin h, cos h) points up
    for (let i = 0; i < n; i++) {
      const dx = dots[3 * i] - px, dz = dots[3 * i + 1] - pz, k = dots[3 * i + 2];
      const f = dx * sn_ + dz * c, l = dx * c - dz * sn_;      // ahead, left
      const X = R - l * s, Y = R - f * s;
      if ((X - R) ** 2 + (Y - R) ** 2 > (R - 6) ** 2) continue;
      cx.fillStyle = k === 1 ? '#ececea' : k === 2 ? '#8fb4ec' : k === 3 ? '#4fd1c5' : 'rgba(236,236,234,0.45)';
      const r = k === 4 ? 2.2 : k === 3 ? 3 : 4.2;
      cx.beginPath(); cx.arc(X, Y, r, 0, Math.PI * 2); cx.fill();
    }
    // north (world -z): ahead = -cos h, left = sin h
    const fN = -c, lN = sn_, NX = R - lN * (R - 16), NY = R - fN * (R - 16);
    cx.fillStyle = '#e0b35a'; cx.font = '600 22px "Public Sans", sans-serif'; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillText('N', NX, NY);
    // the player
    cx.fillStyle = '#8fb4ec'; cx.beginPath(); cx.moveTo(R, R - 11); cx.lineTo(R + 8, R + 8); cx.lineTo(R, R + 4); cx.lineTo(R - 8, R + 8); cx.closePath(); cx.fill();
    void ownKind;
  }
  function showHint(html, ms) {
    hint.innerHTML = html; hint.hidden = false; hint.style.opacity = '1';
    clearTimeout(hintT);
    hintT = setTimeout(() => { hint.style.opacity = '0'; hintT = setTimeout(() => { hint.hidden = true; }, 700); }, ms);
  }
  function hideAll() { prompt.hidden = speed.hidden = radarBox.hidden = hint.hidden = true; pTxt = ''; }
  return { setPrompt, setSpeed, radar, showHint, hideAll };
}
