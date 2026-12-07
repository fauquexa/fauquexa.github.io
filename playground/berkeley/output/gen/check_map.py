"""Load the real map in headless Chrome (real GPU) and record what is in it, to compare a run on the original GLBs with a run on
the processed ones (same method, same machine, same minute).

    python gen/check_map.py OUT_DIR [--merged] [--orig-trees] [--no-trees-json] [--dump-trees FILE] [--no-shots]

  --merged          serve output/zones_merged/ in place of output/zones/ (faux manifest, see merge_zones.py), as the app will
  --orig-trees      serve gen/_orig/trees_original.glb in place of output/trees.glb (so the runtime clears the original)
  --orig-all        serve the ORIGINAL (git ORIG_REV) terrain, site, props, trees and zones in place of the processed ones (the control run;
                    extracted to gen/_orig/orig/ the first time, delete that folder afterwards)
  --no-trees-json   answer 404 for output/trees_cleared.json (so no hook can skip the runtime clearing)
  --dump-trees F    write the final index of every tree mesh (after the runtime clearing) to F (JSON, base64 uint32)
Writes OUT_DIR/result.json (load marks, per-layer triangle counts + order-independent geometry hashes, draw calls per view)
and OUT_DIR/<view>.png (rendered at pixel ratio 1). Take the chrome.lock first.
"""
import sys, os, json, time, base64
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from cdp import Chrome

HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.dirname(HERE); BERK = os.path.dirname(OUT)
args = sys.argv[1:]; od = args[0]; os.makedirs(od, exist_ok=True)
merged = '--merged' in args; orig_all = '--orig-all' in args; orig_trees = '--orig-trees' in args or orig_all; no_json = '--no-trees-json' in args; shots = '--no-shots' not in args
dump = args[args.index('--dump-trees') + 1] if '--dump-trees' in args else None
BASE = 'http://localhost:8765/playground/'

HASH_JS = r"""
window.__SUM = (root) => {
  const mix = (h, x) => { h = Math.imul(h ^ x, 0x9E3779B1); return (h ^ (h >>> 15)) >>> 0; };
  const out = {};
  root.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh) return;
    const g = m.geometry, pos = g.attributes.position, uv = g.attributes.uv, idx = g.index ? g.index.array : null, n = idx ? idx.length / 3 : pos.count / 3;
    const H = new Uint32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      let h = 2166136261; h = mix(h, Math.round(pos.getX(i) * 1000) | 0); h = mix(h, Math.round(pos.getY(i) * 1000) | 0); h = mix(h, Math.round(pos.getZ(i) * 1000) | 0);
      if (uv) { h = mix(h, Math.round(uv.getX(i) * 10000) | 0); h = mix(h, Math.round(uv.getY(i) * 10000) | 0); }
      H[i] = h;
    }
    let s = 0;
    for (let t = 0; t < n; t++) {
      const a = idx ? idx[3 * t] : 3 * t, b = idx ? idx[3 * t + 1] : 3 * t + 1, c = idx ? idx[3 * t + 2] : 3 * t + 2;
      s += (Math.imul(H[a], 0x9E3779B1) ^ Math.imul(H[b], 0x85EBCA6B) ^ Math.imul(H[c], 0xC2B2AE35)) >>> 0;
    }
    const k = (m.material && m.material.name) || '?', e = out[k] || (out[k] = { tris: 0, hash: 0, meshes: 0 });
    e.tris += n; e.hash = (e.hash + s) % 9007199254740881; e.meshes++;
  });
  return out;
};
window.__LAYERS = () => { const L = __BERKELEY__.layers; return { terrain: __SUM(L.terrain), site: __SUM(L.site), props: __SUM(L.props), trees: __SUM(L.trees), zones: __SUM((() => { const g = new (L.terrain.constructor)(); for (const z of Object.values(L.zones)) g.children.push(z); return g; })()) }; };
window.__TREEDUMP = () => {
  const out = [];
  __BERKELEY__.layers.trees.traverse((m) => {
    if (!m.isMesh) return;
    const a = m.geometry.index.array, u = a.constructor === Uint32Array ? a : Uint32Array.from(a), by = new Uint8Array(u.buffer, u.byteOffset, u.byteLength);
    let s = ''; for (let i = 0; i < by.length; i += 32768) s += String.fromCharCode.apply(null, by.subarray(i, i + 32768));
    out.push({ name: m.name, mat: m.material.name, n: u.length, b64: btoa(s) });
  });
  return JSON.stringify(out);
};
window.__SHOT = () => { const B = __BERKELEY__; B.renderer.setPixelRatio(1); B.renderer.setSize(innerWidth, innerHeight); B.renderer.shadowMap.needsUpdate = true; B.renderer.render(B.scene, B.camera); return B.renderer.domElement.toDataURL('image/png'); };
"""

merged_cfg = None
if merged:
    merged_cfg = json.load(open(os.path.join(OUT, 'zones_merged.json')))
    man = json.load(open(os.path.join(OUT, 'manifest.json')))
    man['zones'] = merged_cfg['zones']
    man_bytes = json.dumps(man).encode()
mz = {z['id'] for z in merged_cfg['zones']} if merged else set()

ORIG_REV = '06fed3e'
if orig_all:
    import subprocess
    top = subprocess.check_output(['git', 'rev-parse', '--show-toplevel'], cwd=HERE).decode().strip()
    names = ['terrain_clean.glb', 'site_features.glb', 'props.glb'] + ['zones/' + z['id'] + '.glb' for z in json.load(open(os.path.join(OUT, 'manifest.json')))['zones']]
    for n in names:
        dp = os.path.join(HERE, '_orig', 'orig', n)
        if not os.path.exists(dp):
            os.makedirs(os.path.dirname(dp), exist_ok=True)
            open(dp, 'wb').write(subprocess.check_output(['git', 'show', f'{ORIG_REV}:playground/berkeley/output/{n}'], cwd=top))

def rewrite(url):
    path, _, q = url.partition('?'); q = ('?' + q) if q else ''
    if orig_all and '/output/' in path and path.split('/output/', 1)[1] in names and not merged:
        return ('url', path.replace('/output/', '/output/gen/_orig/orig/') + q)
    if merged and path.endswith('/output/manifest.json'):
        return ('body', 200, man_bytes, 'application/json')
    if merged and '/output/zones/' in path and os.path.basename(path)[:-4] in mz:
        return ('url', path.replace('/output/zones/', '/output/zones_merged/') + q)
    if orig_trees and path.endswith('/output/trees.glb'):
        return ('url', path.replace('/output/trees.glb', '/output/gen/_orig/trees_original.glb') + q)
    if no_json and path.endswith('/output/trees_cleared.json'):
        return ('body', 404, b'', 'text/plain')
    return None

views = json.load(open(os.path.join(BERK, 'perf', 'views.json')))
res = {'args': args}
with Chrome() as c:
    c.rewrite = rewrite
    c.navigate(BASE + 'berkeley.html' + ('?nochunk=1' if dump else ''))   # the tree dump reads the nine original tree meshes: no chunking (treechunks.js)
    res['loaded_after_s'] = c.wait_for('!!(window.__ALL_LOADED__ && window.__ALL_LOADED__())', timeout=420)
    t_w = time.time()
    while not any('dusk and night models ready' in l for l in c.logs) and time.time() - t_w < 300: c.pump(2)     # background jobs done: stable draw calls
    c.pump(3)
    res['logs'] = [l for l in c.logs if l.startswith('[load]') or l.startswith('[landmark]') or 'rror' in l][:200]
    c.ev('(()=>{const k=document.getElementById("chkLife"); if (k && k.checked) k.click();})()')
    c.ev(HASH_JS)
    res['clearing_modules'] = c.ev('__BERKELEY__.landmarks.filter((L)=>L.mod.clearTrees).map((L)=>L.id)')
    res['layers'] = json.loads(c.ev('JSON.stringify(__LAYERS())'))
    if dump:
        open(dump, 'w').write(c.ev('__TREEDUMP()'))
    res['views'] = {}
    for name, js in views.items():
        c.ev(js); c.pump(4)
        if 'night' in name:      # the night models are built in the background (about a minute): wait, so the shot is not taken mid-build
            c.wait_for('__BERKELEY__.landmarks.every((L)=>L.variants.night)', timeout=240); c.pump(6)
        info = c.ev('(()=>{const i=__BERKELEY__.renderer.info;return {calls:i.render.calls,tris:i.render.triangles}})()')
        if shots:
            d = c.ev('__SHOT()')
            open(os.path.join(od, name + '.png'), 'wb').write(base64.b64decode(d.split(',', 1)[1]))
        res['views'][name] = info
    res['console_errors'] = [l for l in c.logs if 'rror' in l][:20]
json.dump(res, open(os.path.join(od, 'result.json'), 'w'), indent=1)
print(json.dumps({k: v for k, v in res.items() if k not in ('layers', 'logs')}, indent=1))
for l in res['logs']: print(l)
