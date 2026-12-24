// Bugbug's Christmas card: a present to unwrap, then a letter whose words make the cats do things.
import { createStage } from "./js/cats3d.js";
import { THEMES, places } from "./js/themes.js";
import { sfx } from "./js/audio.js";
import { sprinkles } from "./js/ui.js";
/* global THREE */
const $ = (q) => document.querySelector(q), box = $(".stage"), bub = $(".bub"), stage = createStage();
$(".flakes").innerHTML = Array.from({ length: 26 }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-duration:${7 + (i * 13) % 8}s;animation-delay:-${(i * 29) % 14}s"></i>`).join("");
const xmas = () => { stage.dress("dolly", ["cone", "bow"]); stage.dress("frank", ["santa"]); stage.dress("rigby", ["santa", "bow"]); };

// ---- the present: four walls, a lid and a ribbon. When it opens, the walls fall flat.
const W = 0.8, H = 0.68, D = 0.72, gift = new THREE.Group(), paper = new THREE.MeshStandardMaterial({ color: 0xe4475f, roughness: 0.7, flatShading: true }), inner = new THREE.MeshStandardMaterial({ color: 0xffd9df, roughness: 0.9 }), rib = new THREE.MeshStandardMaterial({ color: 0xf7c23f, roughness: 0.45, flatShading: true });
const put = (g, m, x, y, z, p) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); p.add(o); return o; };
const walls = [[0, D / 2, W], [Math.PI, D / 2, W], [Math.PI / 2, W / 2, D], [-Math.PI / 2, W / 2, D]].map(([turn, off, w]) => {
  const side = new THREE.Group(), hinge = new THREE.Group(); side.rotation.y = turn; gift.add(side); hinge.position.set(0, 0.004, off); side.add(hinge);
  put(new THREE.BoxGeometry(w, H, 0.012), [paper, paper, paper, paper, paper, inner], 0, H / 2, 0, hinge); put(new THREE.BoxGeometry(0.09, H, 0.004), rib, 0, H / 2, 0.008, hinge);
  for (let i = 0; i < 8; i++) put(new THREE.CircleGeometry(0.022, 10), new THREE.MeshBasicMaterial({ color: 0xffd9df }), (i % 4 - 1.5) * 0.21 + (i > 3 ? 0.02 : -0.02) * (i % 2 ? 1 : -1), i > 3 ? 0.46 : 0.2, 0.0075, hinge); return hinge;
});
const lid = new THREE.Group(); lid.position.y = H; gift.add(lid); put(new THREE.BoxGeometry(W + 0.05, 0.09, D + 0.05), new THREE.MeshStandardMaterial({ color: 0xc92f49, roughness: 0.7 }), 0, 0.04, 0, lid);
put(new THREE.BoxGeometry(0.09, 0.096, D + 0.058), rib, 0, 0.04, 0, lid); put(new THREE.BoxGeometry(W + 0.058, 0.096, 0.09), rib, 0, 0.04, 0, lid);
const bow = new THREE.Group(); bow.position.y = 0.09; lid.add(bow);   // the big Schleife: two loops, two tails, a knot
for (const s of [-1, 1]) {
  const l = put(new THREE.TorusGeometry(0.115, 0.034, 7, 20), rib, s * 0.15, 0.125, 0, bow); l.scale.set(1.3, 0.85, 1.5); l.rotation.set(0, -s * 0.25, s * 0.42);
  const t = put(new THREE.BoxGeometry(0.085, 0.24, 0.016), rib, s * 0.13, 0.03, 0.13, bow); t.rotation.set(-1.15, 0, s * 0.75);
}
put(new THREE.IcosahedronGeometry(0.066, 1), rib, 0, 0.07, 0.01, bow).scale.set(1, 0.95, 1.1);
stage.scene.add(gift);
let taps = 0, shake = 0, openT = -1;
const bounce = (x) => { const n = 7.5625, d = 2.75; return x < 1 / d ? n * x * x : x < 2 / d ? n * (x -= 1.5 / d) * x + 0.75 : x < 2.5 / d ? n * (x -= 2.25 / d) * x + 0.9375 : n * (x -= 2.625 / d) * x + 0.984375; };
stage.onframe = (dt) => {
  gift.visible = !stage.rigbyOn; shake = Math.max(0, shake - dt);
  if (openT < 0) { const t = performance.now() / 1000, idle = Math.max(0, Math.sin(t * 1.4) - 0.86) * 0.5; gift.rotation.set(0, 0.32 + Math.sin(t * 26) * shake * 0.12, Math.sin(t * 31) * (shake * 0.1 + idle * 0.25)); lid.position.y = H + Math.abs(Math.sin(t * 17)) * (shake * 0.12 + idle * 0.2); return; }
  openT += dt; const f = bounce(Math.min(1, Math.max(0, openT - 0.25) / 0.95)); gift.rotation.set(0, 0.32 * Math.max(0, 1 - openT * 4), 0); for (const w of walls) w.rotation.x = f * Math.PI / 2;
  lid.position.set(openT * 0.5, H + openT * 3.4 - openT * openT * 1.2, -openT * 0.6); lid.rotation.set(openT * 3, openT * 2, openT * 2.4); lid.visible = openT < 1.6;
};
xmas(); stage.mount(box, ["dolly", "frank"], {}, 0.58);

let hush = 0;
function say(big, small = "", ms = 4200) { clearTimeout(hush); bub.replaceChildren(big, ...(small ? [Object.assign(document.createElement("small"), { textContent: small })] : [])); hush = setTimeout(() => bub.replaceChildren(), ms); }
function show(rigby) { if (!!stage.rigbyOn !== rigby) { stage.rigbyOn = rigby; stage.unmount(); stage.mount(box, rigby ? ["rigby"] : ["dolly", "frank"], {}, 0.76); } }
function open() {
  openT = 0; document.body.classList.add("open"); box.setAttribute("aria-label", "Pet the cats"); setTimeout(() => { show(false); sprinkles?.(60); stage.react("both", "joy"); sfx.meow("dolly"); setTimeout(() => sfx.meow("frank"), 350); say("Merry Christmas, Bugbug!", "", 5000); }, 750);
  setTimeout(() => { stage.unmount(); stage.mount(box, ["dolly", "frank"], {}, 0.76); }, 60);
}
box.addEventListener("click", (e) => {
  music(true);
  if (openT < 0) { taps++; shake = 0.7; if (taps < 3) { sfx.meow(taps === 1 ? "dolly" : "frank"); $("#hint").textContent = taps === 1 ? "Did it just meow? Tap again" : "Something really wants out. Once more"; } else open(); return; }
  if (stage.rigbyOn) { stage.talk("rigby", 1.2); return say("Woof."); }
  const r = box.getBoundingClientRect(), n = !e.clientX || e.clientX - r.left < r.width / 2 ? "dolly" : "frank"; stage.react(n, "joy"); sfx.meow(n);
});

// ---- words that do things
let look = 4; const both = (fx) => stage.react("both", fx);
const DO = {
  dolly() { show(false); xmas(); stage.react("dolly", "joy"); sfx.meow("dolly"); say("Hoi, I’m Dolly!", "The small one, with the ice-cream hat"); },
  frank() { show(false); xmas(); stage.react("frank", "joy"); sfx.meow("frank"); say("Hola, I’m Frank!", "The big one, always hungry"); },
  rigby() { xmas(); show(true); stage.talk("rigby", 3); say("Tip: open the app. Then feed me.", "Rigby"); },
  gsw() { show(false); stage.react("dolly", "yes"); stage.talk("dolly", 2.2); sfx.meow("dolly"); say("Schöni Wiehnachte, Bugbug!", "Merry Christmas, Bugbug!"); },
  es() { show(false); stage.react("frank", "yes"); stage.talk("frank", 2.2); sfx.meow("frank"); say("¡Feliz Navidad, Bugbug!", "Merry Christmas, Bugbug!"); },
  win() { show(false); stage.dress("dolly", ["crown"]); stage.react("dolly", "joy"); stage.react("frank", "sad"); sprinkles?.(30); say("Obviously me.", "Dolly"); },
  lose() { show(false); stage.dress("dolly", ["crown"]); stage.dress("frank", ["pupusa"]); stage.react("frank", "sad"); say("Fine. I’m cooking.", "Frank"); },
  duet() { show(false); xmas(); both("joy"); sfx.meow("dolly"); setTimeout(() => sfx.meow("frank"), 260); say("Miau miau!", "In two voices"); },
  dress() { const t = THEMES[look % THEMES.length]; look += 5; for (const n of ["dolly", "frank", "rigby"]) stage.dress(n, t[n]); if (!stage.rigbyOn) both("joy"); sfx.tap(); say(t.name, places(t)); },
};
for (const b of document.querySelectorAll(".w")) b.addEventListener("click", () => { document.querySelector(".w.on")?.classList.remove("on"); b.classList.add("on"); DO[b.dataset.do](); });

// ---- how to get the app, for the phone in hand
const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const steps = ios ? ["Tap <b>Open Miau</b> below.", "In Safari, tap the Share button, then <b>Add to Home Screen</b>.", "Open Miau from your home screen and tap <b>I have a 6-digit code</b>.", "Ask me for the code. I’m probably right next to you."]
  : ["Tap <b>Open Miau</b> below.", "In the browser menu, tap <b>Install app</b> or <b>Add to Home screen</b>.", "Open Miau from your home screen and tap <b>I have a 6-digit code</b>.", "Ask me for the code. I’m probably right next to you."];
$("#steps").innerHTML = steps.map((s) => `<li>${s}</li>`).join("");

// ---- "We Wish You a Merry Christmas" on a music box (traditional, so free to use)
const TUNE = [[62, 1], [67, 1], [67, .5], [69, .5], [67, .5], [66, .5], [64, 1], [64, 1], [64, 1], [69, 1], [69, .5], [71, .5], [69, .5], [67, .5], [66, 1], [62, 1], [62, 1], [71, 1], [71, .5], [72, .5], [71, .5], [69, .5], [67, 1], [64, 1], [62, .5], [62, .5], [64, 1], [69, 1], [66, 1], [67, 2],
  [62, 1], [67, 1], [67, 1], [67, 1], [66, 2], [66, 1], [67, 1], [66, 1], [64, 1], [62, 2], [69, 1], [71, 1], [69, 1], [67, 1], [74, 1], [62, 1], [62, .5], [62, .5], [64, 1], [69, 1], [66, 1], [67, 2]];
const CHORDS = [[43, 59, 62], [48, 60, 64], [45, 61, 64], [50, 57, 66], [47, 63, 66], [52, 59, 67], [50, 60, 66], [43, 59, 62], [43, 59, 62], [50, 57, 66], [45, 61, 64], [50, 57, 66], [43, 59, 62], [43, 59, 62], [50, 60, 66], [43, 59, 62]];
let ac = null, out = null, want = true, timer = 0; const BEAT = 60 / 132;
function note(m, t, len, v) { for (const [k, g] of [[1, 1], [3.01, 0.16]]) { const o = ac.createOscillator(), a = ac.createGain(); o.frequency.value = 440 * 2 ** ((m - 69) / 12) * k; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(v * g, t + 0.012); a.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(a).connect(out); o.start(t); o.stop(t + len + 0.05); } }
function round(t0) { let t = t0; for (const [m, d] of TUNE) { note(m + 12, t, Math.max(0.7, d * BEAT * 1.9), 0.13); t += d * BEAT; } CHORDS.forEach((c, i) => c.forEach((m, k) => note(m, t0 + (1 + i * 3 + k) * BEAT, 0.9, k ? 0.045 : 0.08))); const len = t - t0 + BEAT; timer = setTimeout(() => round(t0 + len), (t0 + len - ac.currentTime - 0.4) * 1000); }
function music(on) {
  if (on && !want) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  if (!ac) { ac = new AC(); out = ac.createGain(); out.gain.value = 0.55; out.connect(ac.destination); round(ac.currentTime + 0.15); } ac.resume(); out.gain.setTargetAtTime(want ? 0.55 : 0, ac.currentTime, 0.1);
}
$(".mute").addEventListener("click", (e) => { want = !want; e.target.textContent = want ? "Music off" : "Music on"; if (want) music(true); else if (ac) out.gain.setTargetAtTime(0, ac.currentTime, 0.1); });
document.addEventListener("visibilitychange", () => { if (ac) document.hidden ? ac.suspend() : ac.resume(); });
window.card = { state: () => ({ taps, openT, ac: ac?.state }) };
