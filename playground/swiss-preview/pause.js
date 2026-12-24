// The small menu on Esc while flying: the controls, and either go on or go back to the start screen.
const CSS = `
#pauseMenu{position:fixed;inset:0;z-index:58;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(8,12,15,.55);color:#fff;font-family:"Public Sans",system-ui,sans-serif}
#pauseMenu[hidden]{display:none}#pauseMenu .box{width:min(620px,100%);max-height:100%;overflow:auto;background:#12191d;border-radius:12px;padding:clamp(18px,3vw,30px)}
#pauseMenu h2{font:600 32px/1.1 Newsreader,Georgia,serif;margin:0 0 16px;color:#fff}
#pauseMenu dl{display:grid;grid-template-columns:auto 1fr auto 1fr;gap:9px 14px;margin:0 0 22px;font-size:14.5px;align-items:baseline}#pauseMenu dt{font-weight:600;white-space:nowrap}#pauseMenu dd{margin:0;color:#c9d2d3}
#pauseMenu .act{display:flex;gap:10px;flex-wrap:wrap}#pauseMenu button{font:600 16px "Public Sans",system-ui,sans-serif;border:0;border-radius:7px;padding:13px 22px;min-height:48px;cursor:pointer;color:#fff;background:rgba(255,255,255,.15);flex:1 1 180px}
#pauseMenu button.go{background:#d52b1e}#pauseMenu button:hover{filter:brightness(1.15)}#pauseMenu button:focus-visible{outline:2px solid #fff;outline-offset:3px}
@media (max-width:560px){#pauseMenu dl{grid-template-columns:auto 1fr}}`;
let root = null;
/** m: the aircraft being flown; back(): to the start screen */
export function openPause(m, back) {
  if (root && !root.hidden) return;
  if (!root) { const st = document.createElement('style'); st.textContent = CSS; root = document.createElement('div'); root.id = 'pauseMenu'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Paused'); document.head.append(st); document.body.append(root); }
  const was = m.paused; m.paused = true; m.menu = true; m.keys.clear(); const touch = matchMedia('(pointer: coarse)').matches;
  const boat = m.entry?.kind === 'boat', L = boat && !touch ? [['W / S', 'faster / slower, then backwards'], ['A / D', 'steer'], ['X', 'brake'], ['V', 'outside or at the wheel'], ['Drag', 'look around'], ['Wheel', 'zoom'], ['C', 'back behind the boat'], ['M', 'sound on or off'], ['P', 'pause']] : touch ? [['Round stick', m.heli ? 'forwards, backwards, sideways' : 'pitch and roll'], ['Right slider', m.heli ? 'climb and descend, middle = hover' : 'throttle'], ...(m.gearFix ? [] : [['GEAR', 'landing gear']]), ['VIEW', 'outside or cockpit'], ['One finger', 'look around'], ['Two fingers', 'zoom']]
    : m.heli ? [['R / F', 'climb / descend (hold; let go to hover)'], ['W / S', 'fly forwards / slow down, backwards'], ['A / D', 'left / right'], ['Q / E', 'turn on the spot'], ...(m.gearFix ? [] : [['G', 'landing gear']]), ['V', 'outside or cockpit'], ['Drag', 'look around'], ['Wheel', 'zoom'], ['C', 'back behind the helicopter'], ['M', 'sound on or off'], ['P', 'pause']]
    : [...(m.soar ? [] : [['R / F', 'faster / slower (hold)']]), ['W / S', 'nose down / up'], ['A / D', 'roll left / right'], ['Q / E', 'rudder left / right'], ...(m.AC.Tab ? [['B', 'afterburner']] : []), ...(m.gearFix ? [] : [['G', 'landing gear']]), ['T', 'flaps'], ...(m.AC.noBrakes ? [] : [['X', 'brakes']]), ['V', 'outside or cockpit'], ['Drag', 'look around'], ['Wheel', 'zoom'], ['C', 'back behind the aircraft'], ['N', 'next paint'], ['M', 'sound on or off'], ['P', 'pause']];
  root.innerHTML = '<div class="box"><h2>Paused</h2><dl></dl><div class="act"><button class="go">Continue</button><button class="back">Back to the menu</button></div></div>';
  const dl = root.querySelector('dl'); for (const [a, b] of L) { const t = document.createElement('dt'), d = document.createElement('dd'); t.textContent = a; d.textContent = b; dl.append(t, d); }
  root.hidden = false; const go = root.querySelector('.go'); go.focus();
  const close = () => { removeEventListener('keydown', keys, true); root.hidden = true; m.menu = false; m.paused = was; };
  const keys = (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); } };
  addEventListener('keydown', keys, true); go.onclick = close; root.querySelector('.back').onclick = () => { close(); back(); };
}
