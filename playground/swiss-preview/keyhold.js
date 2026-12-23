// Held keys that cannot get stuck. A key is remembered by its place on the keyboard (e.code): with Shift, AltGr or another layout the
// letter reported on release can differ from the one on press. Releases the page never sees (window left, Cmd / Alt+Tab) let go of all.
export function holdKeys(set) {
  const at = new Map(), all = () => { at.clear(); set.clear(); };
  const mods = (e) => { if (e.shiftKey === false) set.delete('shift'); if (e.ctrlKey === false) set.delete('control'); };
  addEventListener('keyup', (e) => { const k = (e.key || '').toLowerCase(), was = at.get(e.code); at.delete(e.code); set.delete(k); if (was) set.delete(was); mods(e); if (k === 'meta') all(); }, true);
  addEventListener('keydown', mods, true); addEventListener('pointermove', mods, { capture: true, passive: true });
  addEventListener('blur', all); addEventListener('pagehide', all); document.addEventListener('visibilitychange', () => { if (document.hidden) all(); });
  return (e) => { const k = e.key.toLowerCase(), was = at.get(e.code); if (was && was !== k) set.delete(was); at.set(e.code, k); set.add(k); };
}
