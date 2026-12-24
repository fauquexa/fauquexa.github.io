// Voices. Order of preference: a recording one of you made, then the phone's own voice.
// No phone speaks Swiss German, so until it is recorded you hear a Standard German voice reading it.
import { load as state, LANG } from "./store.js";
let db = null, voices = [], current = null;
const clips = new Map();
export const keyOf = (l, text) => `${l}|${text}`;
const open = () => new Promise((res) => { try { const r = indexedDB.open("miau-voices", 1); r.onupgradeneeded = () => r.result.createObjectStore("clips"); r.onsuccess = () => res(r.result); r.onerror = () => res(null); } catch { res(null); } });
export async function initAudio() {
  const grab = () => { try { voices = speechSynthesis.getVoices(); } catch { voices = []; } }; grab();
  try { speechSynthesis.addEventListener("voiceschanged", grab); } catch { /* no speech here */ }
  db = await open(); if (!db) return;
  await new Promise((res) => { const c = db.transaction("clips").objectStore("clips").openCursor(); c.onsuccess = () => { const k = c.result; if (!k) return res(); clips.set(k.key, k.value); k.continue(); }; c.onerror = () => res(); });
}
const put = (k, v) => new Promise((res) => { if (!db) return res(false); const t = db.transaction("clips", "readwrite"); v ? t.objectStore("clips").put(v, k) : t.objectStore("clips").delete(k); t.oncomplete = () => res(true); t.onerror = () => res(false); });
export const hasClip = (l, text) => clips.has(keyOf(l, text));
export async function setClip(l, text, blob) { clips.set(keyOf(l, text), blob); return put(keyOf(l, text), blob); }
export async function dropClip(l, text) { clips.delete(keyOf(l, text)); return put(keyOf(l, text), null); }
export const clipCount = (l) => [...clips.keys()].filter((k) => k.startsWith(l + "|")).length;

const voiceFor = (l) => { const v = voices.filter((x) => (l === "es" ? /^es/i : /^de/i).test(x.lang)); const rank = l === "es" ? [/^es[-_]ES/i, /^es[-_](MX|US|419)/i] : [/^de[-_]CH/i, /^de[-_]AT/i, /^de/i]; for (const r of rank) { const m = v.filter((x) => r.test(x.lang)); if (m.length) return m.find((x) => /natural|premium|enhanced|google/i.test(x.name)) || m[0]; } return v[0]; };
export const canHear = (l, text) => hasClip(l, text) || !!voiceFor(l);
export const secs = (text) => 0.6 + text.length * 0.065;
export function hush() { try { speechSynthesis.cancel(); } catch { /* fine */ } if (current) { current.pause(); current = null; } }
let talk = 0;
export function say(text, l, o) { const id = ++talk; duck(true); return sayNow(text, l, o).finally(() => id === talk && duck(false)); }   // the music steps back while someone speaks
function sayNow(text, l, { slow = false, who = null } = {}) {   // resolves when finished
  hush(); text = text.replace(/…/g, "");
  return new Promise((res) => {
    const clip = clips.get(keyOf(l, text));
    if (clip) { const url = URL.createObjectURL(clip), a = new Audio(url); current = a; a.playbackRate = slow ? 0.7 : 1; a.onended = a.onerror = a.onpause = () => { URL.revokeObjectURL(url); res(true); }; a.play().catch(() => res(false)); return; }
    const v = voiceFor(l); if (!v) return res(false);
    const u = new SpeechSynthesisUtterance(text); u.voice = v; u.lang = v.lang; u.rate = slow ? 0.55 : 0.92; u.pitch = who === "dolly" ? 1.3 : who === "frank" ? 0.8 : 1;
    const t = setTimeout(() => res(true), 1500 + text.length * (slow ? 200 : 120)); u.onend = u.onerror = () => { clearTimeout(t); res(true); };
    try { speechSynthesis.speak(u); } catch { res(false); }
  });
}

// ---- little sounds, made on the fly
let ac = null;
const ctx = () => { try { ac ??= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === "suspended") ac.resume(); return ac; } catch { return null; } };
function tone(f, at, len, type = "sine", vol = 0.12, to = null) { const c = ctx(); if (!c || !state().set.sound) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(c.destination); o.start(t); o.stop(t + len + 0.02); }
export const sfx = {
  tap() { tone(520, 0, 0.05, "sine", 0.05); },
  good() { tone(659, 0, 0.14); tone(988, 0.09, 0.24); },
  bad() { tone(233, 0, 0.2, "triangle", 0.12, 175); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.32)); },
  meow(who = "dolly") {
    const c = ctx(); if (!c || !state().set.sound) return; const p = who === "frank" ? 0.62 : 1, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime;
    o.type = "sawtooth"; o.frequency.setValueAtTime(520 * p, t); o.frequency.linearRampToValueAtTime(820 * p, t + 0.16); o.frequency.linearRampToValueAtTime(480 * p, t + 0.5);
    f.type = "bandpass"; f.Q.value = 3; f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(2100, t + 0.18); f.frequency.linearRampToValueAtTime(800, t + 0.5);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16, t + 0.07); g.gain.linearRampToValueAtTime(0.0001, t + 0.52); o.connect(f).connect(g).connect(c.destination); o.start(t); o.stop(t + 0.55);
  },
};

// ---- background music: a soft music box, composed as it goes, so there is no file to load and no loop to get tired of
const BARS = [[48, 55, 64], [47, 55, 62], [45, 52, 60], [43, 52, 59], [41, 48, 57], [48, 55, 64], [41, 50, 57], [43, 50, 59]], SCALE = [67, 69, 72, 74, 76, 79, 81, 84], RHYTHM = [[0, 2, 3, 4, 6], [0, 3, 4], [0, 2, 4, 5, 6], [0, 4]];
const BEAT = 60 / 88, BAR = BEAT * 4, hz = (m) => 440 * 2 ** ((m - 69) / 12);
let band = null, playing = false, muted = 0, nextBar = 0, barNo = 0, motif = [], ticker = 0;
function pluck(c, out, m, t, len, vol) {
  for (const [mult, v, type] of [[1, vol, "sine"], [2, vol * 0.22, "triangle"]]) { const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = hz(m) * mult; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(out); o.start(t); o.stop(t + len + 0.05); }
}
function pad(c, out, m, t) { const o = c.createOscillator(), g = c.createGain(); o.type = "sine"; o.frequency.value = hz(m); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + 0.9); g.gain.linearRampToValueAtTime(0, t + BAR + 0.5); o.connect(g).connect(out); o.start(t); o.stop(t + BAR + 0.6); }
export function composeBar(c, out, n, t) {   // bars come in pairs: the first two of every four are repeated, so there's a tune to hum
  const ch = BARS[n % 8]; ch.forEach((m) => pad(c, out, m, t)); [0, 2, 1, 2].forEach((k, i) => pluck(c, out, ch[k] + 12, t + i * BEAT, 1.1, 0.075));
  if (n % 4 < 2 && n % 8 < 4) { let p = 2 + Math.floor(Math.random() * 3); motif[n % 4] = RHYTHM[Math.floor(Math.random() * 3)].map((at) => { p = Math.max(0, Math.min(7, p + [-2, -1, -1, 1, 1, 2][Math.floor(Math.random() * 6)])); return [at, p]; }); }
  const tune = n % 4 < 2 ? motif[n % 4] : n % 8 === 7 ? [[0, 3], [4, 2]] : (motif[n % 2] || []).map(([at, p], i, a) => [at, i === a.length - 1 ? 2 : Math.max(0, p - 1)]);
  for (const [at, p] of tune || []) pluck(c, out, SCALE[p], t + at * BEAT / 2 + Math.random() * 0.012, 1.5, 0.14);
}
export function makeBand(c) {   // a warm filter and a little echo
  const inp = c.createGain(), low = c.createBiquadFilter(), vol = c.createGain(), echo = c.createDelay(1), back = c.createGain(); low.type = "lowpass"; low.frequency.value = 2400; echo.delayTime.value = BEAT * 0.75; back.gain.value = 0.26;
  inp.connect(low); low.connect(vol); low.connect(echo); echo.connect(back); back.connect(echo); back.connect(vol); vol.connect(c.destination); return { inp, vol };
}
const LOUD = 0.32; let ducked = false;
const level = () => band?.vol.gain.setTargetAtTime(!playing || muted ? 0 : ducked ? LOUD * 0.22 : LOUD, ac.currentTime, ducked || muted ? 0.08 : 0.5);
function duck(on) { ducked = on; level(); }
function mute(on) { muted = Math.max(0, muted + (on ? 1 : -1)); level(); }   // silent while the microphone is open
export function startMusic() {   // phones only allow sound after a first tap, so this is called on taps
  if (playing || !state().set.music || document.hidden) return; const c = ctx(); if (!c) return;
  band ??= Object.assign(makeBand(c), {}); if (!nextBar) band.vol.gain.value = 0; playing = true; nextBar = Math.max(nextBar, c.currentTime + 0.1); level(); clearInterval(ticker);
  const fill = () => { while (nextBar < c.currentTime + 2.5) composeBar(c, band.inp, barNo++, nextBar), (nextBar += BAR); }; fill(); ticker = setInterval(fill, 500);
}
export function stopMusic() { if (!playing) return; playing = false; clearInterval(ticker); level(); }
export const musicState = () => ({ playing, ducked, muted, barNo, state: ac?.state });
document.addEventListener("visibilitychange", () => { if (document.hidden) { stopMusic(); setTimeout(() => document.hidden && ac?.suspend(), 400); } else if (ac) { ctx(); startMusic(); } });

// ---- microphone. Recordings are stored as WAV because it plays on both iPhone and Android.
export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
export async function record() {   // returns { stop(): Promise<Blob> }
  mute(true); let stream, r; const parts = []; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); r = new MediaRecorder(stream); } catch (e) { mute(false); throw e; }
  r.ondataavailable = (e) => parts.push(e.data); r.start();
  return { stop: () => new Promise((res, rej) => { r.onstop = async () => { mute(false); stream.getTracks().forEach((t) => t.stop()); try { res(await toWav(new Blob(parts, { type: r.mimeType }))); } catch (e) { rej(e); } }; r.stop(); }) };
}
async function toWav(blob) {
  const raw = await ctx().decodeAudioData(await blob.arrayBuffer()), rate = 16000, off = new OfflineAudioContext(1, Math.max(1, Math.ceil(raw.duration * rate)), rate), s = off.createBufferSource();
  s.buffer = raw; s.connect(off.destination); s.start(); const d = (await off.startRendering()).getChannelData(0);
  let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v)); const gate = peak * 0.06; let a = 0, b = d.length - 1;
  while (a < b && Math.abs(d[a]) < gate) a++; while (b > a && Math.abs(d[b]) < gate) b--;   // trim the silence at both ends
  a = Math.max(0, a - 1600); b = Math.min(d.length, b + 2400); const n = b - a, k = peak > 0.01 ? 0.9 / peak : 1, v = new DataView(new ArrayBuffer(44 + n * 2)), str = (o, t) => [...t].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); str(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[a + i] * k)) * 32767, true);
  return new Blob([v], { type: "audio/wav" });
}
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
export const canRecognise = (l) => l === "es" && !!SR;   // recognisers turn Swiss German into Standard German, so they can't judge it
export function recognise(l) {
  const r = new SR(); r.lang = LANG[l].bcp; r.maxAlternatives = 4; r.interimResults = false;
  const done = new Promise((res) => { let got = null; r.onresult = (e) => { got = [...e.results[0]].map((a) => a.transcript); }; r.onerror = (e) => { if (!got) got = { error: e.error }; }; r.onend = () => res(got || { error: "no-speech" }); });
  r.start(); mute(true); done.then(() => mute(false)); return { done, stop: () => r.stop() };
}
export function playBlob(b) { hush(); const u = URL.createObjectURL(b), a = new Audio(u); current = a; const id = ++talk, end = () => id === talk && duck(false); duck(true); a.onpause = end; a.onended = () => { URL.revokeObjectURL(u); end(); }; a.play().catch(end); }

// ---- voice packs: one file with every recording, to send to the other phone
const b64 = (blob) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result.split(",")[1]); r.readAsDataURL(blob); });
export async function packVoices(l) { const out = {}; for (const [k, v] of clips) if (k.startsWith(l + "|")) out[k.slice(l.length + 1)] = await b64(v); return new Blob([JSON.stringify({ miauVoices: 1, lang: l, clips: out })], { type: "application/json" }); }
export async function unpackVoices(text) {
  const p = JSON.parse(text); if (p.miauVoices !== 1 || !["es", "gsw"].includes(p.lang)) throw new Error("not a voice pack"); let n = 0;
  for (const [t, d] of Object.entries(p.clips)) { const bin = atob(d); await setClip(p.lang, t, new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))], { type: "audio/wav" })); n++; }
  return n;
}
