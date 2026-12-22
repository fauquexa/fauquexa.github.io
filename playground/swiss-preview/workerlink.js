// Starts a module worker from the page's own modules. Workers cannot read the import map ("three"), so every module is
// fetched, its import paths are replaced by blob URLs of the linked modules, and the entry runs from there.
const MAP = (() => { try { return JSON.parse(document.querySelector('script[type=importmap]').textContent).imports; } catch (e) { return {}; } })();
const done = new Map();
function resolve(spec, from) {
  if (/^[./]/.test(spec) || /^https?:/.test(spec)) return new URL(spec, from).href;
  for (const k of Object.keys(MAP).sort((a, b) => b.length - a.length)) if (spec === k || (k.endsWith('/') && spec.startsWith(k))) return new URL(MAP[k] + spec.slice(k.length), document.baseURI).href;
  throw new Error('worker module ' + spec);
}
function link(url) {
  if (!done.has(url)) done.set(url, (async () => {
    const r = await fetch(url); if (!r.ok) throw new Error(r.status + ' ' + url);
    let s = await r.text(); const specs = new Set(), re = /((?:^|\n)\s*(?:import|export)\b[^'"`;]*?\bfrom\s*|(?:^|\n)\s*import\s*)(['"])([^'"\n]+)\2/g;
    s.replace(re, (_, a, q, m) => { specs.add(m); return ''; });
    const to = new Map(); await Promise.all([...specs].map(async (m) => to.set(m, await link(resolve(m, url)))));
    s = s.replace(re, (_, a, q, m) => a + q + to.get(m) + q).replaceAll('import.meta.url', JSON.stringify(url));
    return URL.createObjectURL(new Blob([s], { type: 'text/javascript' }));
  })());
  return done.get(url);
}
export async function linkWorker(url) {
  const m = await link(new URL(url, import.meta.url).href);
  const boot = `self.window = self; self.document = { createElement: () => new OffscreenCanvas(1, 1) }; const q = []; self.onmessage = (e) => q.push(e); import(${JSON.stringify(m)}).then((k) => { self.onmessage = k.onmessage; q.forEach(k.onmessage); }).catch((e) => self.postMessage({ dead: String(e && e.stack || e) }));`;
  return new Worker(URL.createObjectURL(new Blob([boot], { type: 'text/javascript' })), { type: 'module' });
}
