// Preview comment tool: press C (or the button) to pin a note to the current view.
// Each note stores the camera (LV95 position + look-at point), a screenshot with the user's red marks and the text, in localStorage.
// "Copy all" gives text with a link back to each view; "Download" saves everything incl. pictures as JSON.
import { localToLV95 } from './geo.js?v=c1226t';

const KEY = 'swissPreviewComments.v1';
const $ = (id) => document.getElementById(id);
// Notes live in IndexedDB (hundreds of MB allowed); older notes in localStorage (5 MB cap) are moved over once.
const DB = new Promise((res, rej) => { const r = indexedDB.open('swissPreview', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const idb = (mode, fn) => DB.then((db) => new Promise((res, rej) => { const t = db.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }));
const lsLoad = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
let notes = [];
const save = (a) => { idb('readwrite', (st) => st.put(a, KEY)).catch((e) => alert('Could not save the comment (' + e + '). Use "Download with pictures" to keep your comments.')); return true; };
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
const ready = idb('readonly', (st) => st.get(KEY)).then((v) => {
  const old = lsLoad(); notes = (v || []).concat(old.filter((o) => !(v || []).some((n) => n.id === o.id)));
  if (old.length) return idb('readwrite', (st) => st.put(notes, KEY)).then(() => localStorage.removeItem(KEY));
}).catch(() => { notes = lsLoad(); }).then(() => render());

function pose() {
  const { camera } = window.stage, p = camera.position;
  const d = camera.getWorldDirection(p.clone()), a = p.clone().addScaledVector(d, 400);
  const lv = localToLV95(p.x, p.z), la = localToLV95(a.x, a.z);
  return [lv.E, lv.N, p.y, la.E, la.N, a.y].map((v) => Math.round(v));
}
function viewUrl(c) { return `${location.origin}${location.pathname}?at=${c.join(',')}`; }
function snapshot() {
  const { renderer, scene, camera } = window.stage, cv = renderer.domElement;
  renderer.render(scene, camera);               // fresh frame, read in the same task
  const w = 960, h = Math.round(w * cv.height / cv.width), c2 = document.createElement('canvas');
  c2.width = w; c2.height = h; c2.getContext('2d').drawImage(cv, 0, 0, w, h);
  return c2.toDataURL('image/jpeg', 0.8);
}

function render() {
  const list = $('cmList');
  list.innerHTML = '';
  $('cmCount').textContent = notes.length ? `(${notes.length})` : '';
  if (!notes.length) { list.innerHTML = '<p class="cm-empty">No comments yet. Fly somewhere and press <kbd>C</kbd>.</p>'; return; }
  notes.slice().reverse().forEach((n) => {
    const el = document.createElement('div'); el.className = 'cm-item';
    el.innerHTML = `<img alt=""><div><p></p><small></small><span><button data-go>Go there</button><button data-del>Delete</button></span></div>`;
    el.querySelector('img').src = n.img; el.querySelector('p').textContent = n.text;
    el.querySelector('small').textContent = `${new Date(n.t).toLocaleString()} · E ${n.cam[0]} N ${n.cam[1]} · ${n.cam[2]} m`;
    el.querySelector('[data-go]').onclick = () => window.goView(...n.cam);
    el.querySelector('[data-del]').onclick = () => { if (confirm('Delete this comment?')) { notes = notes.filter((m) => m.id !== n.id); save(notes); render(); } };
    list.appendChild(el);
  });
}

let strokes = [], base = null;
function redraw() {
  const cv = $('cmShot'), g = cv.getContext('2d');
  g.drawImage(base, 0, 0, cv.width, cv.height);
  g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#ff2a2a'; g.lineWidth = Math.max(3, cv.width / 220);
  for (const s of strokes) { g.beginPath(); s.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); if (s.length === 1) g.lineTo(s[0][0] + 0.1, s[0][1]); g.stroke(); }
}
(function hookDraw() {
  const cv = $('cmShot'); let cur = null;
  const pt = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  cv.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); cv.setPointerCapture(e.pointerId); cur = [pt(e)]; strokes.push(cur); redraw(); });
  cv.addEventListener('pointermove', (e) => { if (!cur) return; e.preventDefault(); cur.push(pt(e)); redraw(); });
  const end = () => { cur = null; };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  $('cmUndo').onclick = () => { strokes.pop(); redraw(); };
})();
function openComposer() {
  const cam = pose(), img = snapshot();
  strokes = []; base = new Image();
  base.onload = () => { const cv = $('cmShot'); cv.width = base.width; cv.height = base.height; redraw(); };
  base.src = img;
  $('cmText').value = '';
  $('cmCompose').hidden = false; $('cmText').focus();
  $('cmSave').onclick = () => {
    const text = $('cmText').value.trim(); if (!text) { $('cmText').focus(); return; }
    const marked = strokes.length ? $('cmShot').toDataURL('image/jpeg', 0.8) : img;
    notes.push({ id: Date.now().toString(36), t: Date.now(), text, cam, img: marked, marked: strokes.length > 0 });
    if (save(notes)) { $('cmCompose').hidden = true; render(); flash('Comment saved'); } else notes.pop();
  };
}
function flash(msg) { const f = $('cmFlash'); f.textContent = msg; f.hidden = false; clearTimeout(flash.t); flash.t = setTimeout(() => { f.hidden = true; }, 1800); }

$('cmBtn').onclick = openComposer;
$('cmListBtn').onclick = () => { $('cmPanel').hidden = !$('cmPanel').hidden; render(); };
$('cmClose').onclick = () => { $('cmPanel').hidden = true; };
$('cmCancel').onclick = () => { $('cmCompose').hidden = true; };
$('cmText').addEventListener('keydown', (e) => {
  e.stopPropagation();                          // typing must not fly the camera
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $('cmSave').click();
  if (e.key === 'Escape') $('cmCompose').hidden = true;
});
$('cmCopy').onclick = async () => {
  const txt = notes.map((n, i) => `${i + 1}. ${n.text}\n   view: ${viewUrl(n.cam)}`).join('\n');
  try { await navigator.clipboard.writeText(txt || '(no comments)'); flash('Copied: paste it into the chat'); } catch (e) { prompt('Copy this:', txt); }
};
$('cmDownload').onclick = () => {
  const blob = new Blob([JSON.stringify({ page: location.href, saved: new Date().toISOString(), notes }, null, 1)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `swiss-preview-comments-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
};
addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
  if (window.__freeView && e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey) openComposer();
});

// ?at=E,N,h,E2,N2,h2 opens a saved view
const at = new URLSearchParams(location.search).get('at');
if (at) { const v = at.split(',').map(Number); if (v.length === 6 && v.every(Number.isFinite)) setTimeout(() => window.goView(...v), 600); }
// render() runs once the notes are loaded (see `ready`)
