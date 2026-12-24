import { SYNC_URL } from "./config.js";
// Everything the two of you have done, kept on this phone. Nothing leaves it unless you share your code.
const KEY = "miau.v1";
let mem = null, canSave = true;
export const other = (l) => (l === "es" ? "gsw" : "es");
export const LANG = { es: { name: "Spanish", cat: "frank", bcp: "es-ES" }, gsw: { name: "Swiss German", cat: "dolly", bcp: "de-CH" } };
export const pad = (n) => String(n).padStart(2, "0");
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
export const addDays = (s, n) => { const [y, m, d] = s.split("-").map(Number); return iso(new Date(y, m - 1, d + n)); };
export const daysBetween = (a, b) => { const f = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); }; return Math.round((f(b) - f(a)) / 864e5); };
const profile = () => ({ name: "", xp: 0, dayXp: {}, lessonDays: {}, done: {}, treats: 0, freezes: 1, srs: {}, missed: [], badges: {}, owned: [], wearing: { dolly: [], frank: [] }, best: 0, quests: {} });
const fresh = () => ({ v: 1, me: null, start: null, profiles: { es: profile(), gsw: profile() }, duets: {}, stake: "Loser does the dishes", stakeAt: 0, room: null, paired: false, set: { sound: true, music: true, holidays: true, base: "en", open: !SYNC_URL, slow: false } });

export function load() {
  if (mem) return mem;
  let raw = null; try { raw = JSON.parse(localStorage.getItem(KEY)); } catch { canSave = false; }
  mem = fresh();
  if (raw && raw.v === 1) {
    Object.assign(mem, raw); mem.set = Object.assign(fresh().set, raw.set);
    for (const l of ["es", "gsw"]) mem.profiles[l] = Object.assign(profile(), raw.profiles?.[l]);
    if (raw.set?.holidays === undefined) for (const l of ["es", "gsw"]) mem.profiles[l].wearing.frank = mem.profiles[l].wearing.frank.filter((x) => x !== "santa");   // the Santa hat now comes and goes with Christmas
  }
  return mem;
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { canSave = false; } }
export const isSaving = () => canSave;
export function reset() { mem = fresh(); save(); }

// ---- points: a duet counts for both of you, so it is stored once and shared
export const me = () => mem.profiles[mem.me];
export const them = () => mem.profiles[other(mem.me)];
const duetXp = (test) => Object.values(mem.duets).reduce((s, d) => s + (test(d) ? d.xp : 0), 0);
export const xpOf = (l) => mem.profiles[l].xp + duetXp(() => true);
export const xpOn = (l, day) => (mem.profiles[l].dayXp[day] || 0) + duetXp((d) => d.date === day);
export function weekDays() { const d = new Date(), back = (d.getDay() + 6) % 7, t = today(); return Array.from({ length: 7 }, (_, i) => addDays(t, i - back)); }
export const xpWeek = (l) => weekDays().reduce((s, d) => s + xpOn(l, d), 0);
export function addXp(n) { const p = me(), t = today(); p.xp += n; p.dayXp[t] = (p.dayXp[t] || 0) + n; }

// ---- streaks: a day counts once a lesson is finished. A frozen day keeps the chain but adds nothing.
export function streak(l) {
  const d = mem.profiles[l].lessonDays; let t = today(), n = 0;
  if (!d[t]) t = addDays(t, -1);
  while (d[t]) { if (d[t] === 1) n++; t = addDays(t, -1); }
  return n;
}
export function togetherStreak() {
  const a = mem.profiles.es.lessonDays, b = mem.profiles.gsw.lessonDays, on = (t) => a[t] && b[t]; let t = today(), n = 0;
  if (!on(t)) t = addDays(t, -1);
  while (on(t)) { if (a[t] === 1 && b[t] === 1) n++; t = addDays(t, -1); }
  return n;
}
export function useFreezes() {   // called on opening the app: covers missed days while there are freezes left
  const p = me(); if (!p) return 0;
  const days = Object.keys(p.lessonDays).sort(), lastDay = days[days.length - 1]; if (!lastDay) return 0;
  const gap = daysBetween(lastDay, today()) - 1;
  if (gap < 1 || gap > p.freezes) return 0;
  for (let i = 1; i <= gap; i++) p.lessonDays[addDays(lastDay, i)] = 2;
  p.freezes -= gap; save(); return gap;
}
export function markDay() { const p = me(); p.lessonDays[today()] = 1; p.best = Math.max(p.best, streak(mem.me)); }

// ---- memory: words move up a box when you know them and drop back when you don't
const GAP = [0, 1, 2, 4, 8, 16, 35];
export function remember(ids, ok) {
  const s = me().srs;
  for (const id of ids) { const c = s[id] || [0, today()]; const b = ok ? (c[1] <= today() || c[0] === 0 ? Math.min(6, c[0] + 1) : c[0]) : Math.max(1, c[0] - 2); s[id] = [b, addDays(today(), GAP[b])]; }
}
export const strength = (id) => (me().srs[id] || [0])[0];

// ---- sharing between the two phones: a short code with points, streaks and duets
const enc = (o) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const dec = (s) => JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/")))));
export function code() {
  const p = me(), since = addDays(today(), -60), cut = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => k >= since));
  return enc({ v: 1, r: mem.room || undefined, l: mem.me, n: p.name, x: p.xp, d: cut(p.dayXp), s: cut(p.lessonDays), k: Object.keys(p.done), u: mem.duets, t: mem.stake, a: mem.start, b: p.best });
}
const num = (v) => (Number.isFinite(+v) ? Math.max(0, Math.round(+v)) : 0), DAY = /^\d{4}-\d\d-\d\d$/;
const nums = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => DAY.test(k)).map(([k, v]) => [k, num(v)]));
export function join(text) {   // returns {ok, why}
  let c; try { c = dec(String(text).trim().replace(/^.*#join=/, "").trim()); } catch { return { ok: false, why: "That code doesn't look right. Copy the whole thing and try again." }; }
  if (c?.v !== 1 || !["es", "gsw"].includes(c.l)) return { ok: false, why: "That code doesn't look right. Copy the whole thing and try again." };
  const isNew = !mem.me;
  if (isNew) mem.me = other(c.l);
  if (c.l === mem.me) return { ok: false, why: "Both phones are learning the same language. Change one of them under Settings, Switch learner." };
  const p = mem.profiles[c.l];
  p.name = String(c.n || "").slice(0, 24); p.xp = Math.max(p.xp, num(c.x)); p.best = Math.max(p.best, num(c.b));
  Object.assign(p.dayXp, nums(c.d)); Object.assign(p.lessonDays, nums(c.s));
  for (const k of (c.k || []).slice(0, 5000)) if (/^[\w:-]{1,40}$/.test(k)) p.done[k] = p.done[k] || { acc: 0 };
  for (const [k, d] of Object.entries(c.u || {})) if (/^[\w:-]{1,40}$/.test(k) && DAY.test(d?.date)) mem.duets[k] = mem.duets[k] || { date: d.date, xp: Math.min(60, num(d.xp)) };
  if (DAY.test(c.a) && (!mem.start || c.a < mem.start)) mem.start = c.a;   // same start day, so you stay on the same lesson
  if (isNew && c.t) mem.stake = String(c.t).slice(0, 60);
  save(); return { ok: true, isNew, name: p.name, room: typeof c.r === "string" ? c.r : null };
}
