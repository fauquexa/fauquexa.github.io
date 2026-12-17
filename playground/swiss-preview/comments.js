// Preview comment tool: press C (or the button) to pin a note to the current view.
// Each note stores the camera (LV95 position + look-at point), a small screenshot and the text, in localStorage.
// "Copy all" gives text with a link back to each view; "Download" saves everything incl. pictures as JSON.
import { localToLV95 } from './geo.js';

const KEY = 'swissPreviewComments.v1';
const $ = (id) => document.getElementById(id);
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
const save = (a) => { try { localStorage.setItem(KEY, JSON.stringify(a)); return true; } catch (e) { alert('Browser storage is full: download your comments, then delete some.'); return false; } };
let notes = load();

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
  const w = 480, h = Math.round(w * cv.height / cv.width), c2 = document.createElement('canvas');
  c2.width = w; c2.height = h; c2.getContext('2d').drawImage(cv, 0, 0, w, h);
  return c2.toDataURL('image/jpeg', 0.72);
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

function openComposer() {
  const cam = pose(), img = snapshot();
  $('cmShot').src = img; $('cmText').value = '';
  $('cmCompose').hidden = false; $('cmText').focus();
  $('cmSave').onclick = () => {
    const text = $('cmText').value.trim(); if (!text) { $('cmText').focus(); return; }
    notes.push({ id: Date.now().toString(36), t: Date.now(), text, cam, img });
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
  if (e.key.toLowerCase() === 'c' && !e.ctrlKey && !e.metaKey) openComposer();
});

// ?at=E,N,h,E2,N2,h2 opens a saved view
const at = new URLSearchParams(location.search).get('at');
if (at) { const v = at.split(',').map(Number); if (v.length === 6 && v.every(Number.isFinite)) setTimeout(() => window.goView(...v), 600); }
render();
