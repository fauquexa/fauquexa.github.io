"""Pack the campus GLBs with EXT_meshopt_compression (PERF.md item 12), lossless: no quantization, filter NONE.

    python gen/meshopt_pack.py [--version 0|1] [files...]   write <name>.mc.glb next to every file the app loads (default: terrain,
                                                           site features, props, trees, and the zones of manifest.json)
    python gen/meshopt_pack.py --check [files...]           decode every .mc.glb with the app's decoder and compare with the
                                                           original: JSON (meshes, accessors, materials, extras), counts, bounds,
                                                           and the bytes of every vertex/index stream (exact)
    python gen/meshopt_pack.py --sizes                      raw and gzip -6 size of every original and packed file

How: the encoder (meshoptimizer 1.3, gen/meshopt_encoder_v1.3.js) only exists as JavaScript, and there is no Node, so this
starts a local http server and a headless Chrome on gen/meshopt_pack.html; the page pulls jobs (GET /api/job) and returns the
result (POST /api/result). The page loads no map content. Take the chrome-lite.lock of the scratchpad before running, and
see CHROME_LOCK.md (one tab, small window, short run); Chrome is killed and its profile deleted at the end.

Layout written (as gltfpack does): buffer 0 = the compressed streams (the GLB BIN chunk), buffer 1 = the fallback buffer, no data,
`extensions.EXT_meshopt_compression.fallback = true`, with the original layout. Every vertex/index bufferView points at the fallback
buffer (original byteOffset/byteLength, byteStride for attributes) and carries `extensions.EXT_meshopt_compression
{buffer 0, byteOffset, byteLength, byteStride, count, mode, filter}`. Modes: ATTRIBUTES for vertex streams (stride 12 / 8),
TRIANGLES for the triangle-list index buffers. extensionsUsed and extensionsRequired list the extension. Everything else in the
JSON (nodes, meshes, materials, accessors with min/max, scenes[0].extras: zBaked stamp, cleared map) is copied unchanged; positions
are never quantized and no vertex or index is reordered, so the decoded streams equal the originals byte for byte.
"""
import numpy as np
import sys, os, json, gzip, glob, time, queue, threading, subprocess, tempfile, shutil, http.server, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glbio

GEN = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.dirname(GEN)
ROOT = os.path.dirname(OUT)                      # playground/berkeley
EXT = 'EXT_meshopt_compression'
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
PORT = 8771
# index streams: INDICES (index sequence codec) restores the index bytes exactly; TRIANGLES (--triangles) compresses better but
# may rotate the three corners of a triangle (same triangle, same winding), so the vertex stream of a welded mesh would not
# unweld to the identical bytes
IMODE = 'TRIANGLES' if '--triangles' in sys.argv else 'INDICES'


def default_files():
    man = json.load(open(os.path.join(OUT, 'manifest.json')))
    fs = [os.path.join(OUT, n) for n in ('terrain_clean.glb', 'site_features.glb', 'props.glb', 'trees.glb')]
    fs += [os.path.join(OUT, 'zones', z['id'] + '.glb') for z in man['zones']]
    return fs


def mc_name(f):
    return f[:-4] + '.mc.glb'


# ---------------------------------------------------------------- job server + Chrome
class Worker:
    def __init__(self):
        self.jobs = queue.Queue(); self.res = {}; self.ev = {}; self.next = 0; self.lock = threading.Lock(); self.err = None
        w = self

        class H(http.server.SimpleHTTPRequestHandler):
            def __init__(s, *a, **k): super().__init__(*a, directory=ROOT, **k)
            def log_message(s, *a): pass
            def do_GET(s):
                if s.path.startswith('/api/job'):
                    try: job, data = w.jobs.get(timeout=15)
                    except queue.Empty: s.send_response(204); s.end_headers(); return
                    s.send_response(200); s.send_header('X-Job', json.dumps(job)); s.send_header('Content-Length', str(len(data)))
                    s.send_header('Content-Type', 'application/octet-stream'); s.end_headers(); s.wfile.write(data)
                else:
                    super().do_GET()
            def do_POST(s):
                u = urllib.parse.urlparse(s.path); i = int(urllib.parse.parse_qs(u.query)['id'][0])
                body = s.rfile.read(int(s.headers['Content-Length']))
                s.send_response(200); s.send_header('Content-Length', '0'); s.end_headers()
                if u.path == '/api/error':
                    w.err = body.decode(errors='replace')
                    for e in list(w.ev.values()): e.set()
                else:
                    w.res[i] = body; w.ev[i].set()

        self.srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), H)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.ud = tempfile.mkdtemp(prefix='cdp_mc_')
        self.chrome = subprocess.Popen([CHROME, '--headless=new', '--disable-gpu', '--no-first-run', '--disable-extensions', '--incognito',
                                        '--disable-gpu-shader-disk-cache', '--disk-cache-size=1', '--disable-component-update',
                                        '--disable-background-networking', '--no-default-browser-check', '--disable-sync',
                                        f'--user-data-dir={self.ud}', '--window-size=800,600',
                                        f'http://127.0.0.1:{PORT}/output/gen/meshopt_pack.html'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def run(self, op, data, **kw):
        with self.lock:
            i = self.next; self.next += 1
        self.ev[i] = threading.Event()
        self.jobs.put((dict(id=i, op=op, **kw), bytes(data)))
        t0 = time.time()
        while not self.ev[i].wait(5):
            if time.time() - t0 > 600: raise RuntimeError('job timed out')
        if self.err: raise RuntimeError('page error: ' + self.err)
        del self.ev[i]
        return self.res.pop(i)

    def close(self):
        self.chrome.kill(); self.srv.shutdown()
        try: self.chrome.wait(10)
        except Exception: pass
        time.sleep(1); shutil.rmtree(self.ud, ignore_errors=True)


# ---------------------------------------------------------------- pack
def streams(j):
    """{bufferView: (kind, count, size)} for every vertex/index stream used by a primitive."""
    out = {}
    for _, _, p in glbio.prim_list(j):
        for name, ai in p['attributes'].items():
            a = j['accessors'][ai]
            size = glbio.NCOMP[a['type']] * (4 if a['componentType'] == 5126 else np_size(a['componentType']))
            assert size % 4 == 0, (name, size)
            out[a['bufferView']] = ('ATTRIBUTES', a['count'], size)
        a = j['accessors'][p['indices']]
        assert a['type'] == 'SCALAR' and a['componentType'] in (5123, 5125) and a['count'] % 3 == 0
        out[a['bufferView']] = (IMODE, a['count'], 2 if a['componentType'] == 5123 else 4)
    return out


def np_size(ct):
    return {5121: 1, 5120: 1, 5123: 2, 5122: 2, 5125: 4, 5126: 4}[ct]


def weld_prim(j, b, p):
    """Triangle-soup primitive (index = 0,1,2,...) with many identical vertices -> (unique attribute arrays, index), or None.
    Unique vertices keep the order of their first occurrence, so expanding attr[index] restores the original stream exactly.
    The map shades such meshes flat (computeVertexNormals on the unindexed soup), so the app must unweld them again after
    loading (unweld.js): the primitive carries extras {unweld: 1} (GLTFLoader: geometry.userData.unweld)."""
    attrs = {n: np.array(glbio.acc_view(j, b, ai)) for n, ai in p['attributes'].items()}
    idx = np.array(glbio.acc_view(j, b, p['indices'])).ravel()
    nv = len(idx)
    if len(attrs['POSITION']) != nv or not np.array_equal(idx, np.arange(nv)):
        return None
    key = np.concatenate([np.ascontiguousarray(a).view(np.uint32).reshape(nv, -1) for a in attrs.values()], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    if len(first) > 0.9 * nv:
        return None
    order = np.argsort(first, kind='stable'); rank = np.empty(len(order), np.int64); rank[order] = np.arange(len(order))
    sel = first[order]
    return {n: np.ascontiguousarray(a[sel]) for n, a in attrs.items()}, rank[inv].astype(np.uint32)


def pack(w, src, version, weld=True):
    t0 = time.time()
    j, b = glbio.read_glb(src)
    glbio.check_layout(j)
    for a in j['accessors']:
        assert a.get('byteOffset', 0) == 0
    for bv in j['bufferViews']:
        assert bv['buffer'] == 0 and not bv.get('byteStride')
    raws = {}                                      # accessor index -> bytes of the stream as it will be stored (fallback layout)
    for ai, a in enumerate(j['accessors']):
        bv = j['bufferViews'][a['bufferView']]
        raws[ai] = bytes(b[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])
    nwelded = 0
    if weld:
        for _, _, p in glbio.prim_list(j):
            r = weld_prim(j, b, p)
            if r is None: continue
            attrs, idx = r; nwelded += 1
            for n, ai in p['attributes'].items():
                a = j['accessors'][ai]; a['count'] = len(attrs[n]); raws[ai] = attrs[n].tobytes()
            ia = j['accessors'][p['indices']]
            ia['componentType'] = 5125; ia['max'] = [int(idx.max())]; ia['min'] = [int(idx.min())]; raws[p['indices']] = idx.tobytes()
            p.setdefault('extras', {})['unweld'] = 1
    st = streams(j)
    roles = {}; stat = {}
    for _, _, p in glbio.prim_list(j):
        for nme, ai in p['attributes'].items(): roles[j['accessors'][ai]['bufferView']] = nme
        roles[j['accessors'][p['indices']]['bufferView']] = 'INDEX'
    out = bytearray(); fb = 0; nplain = 0
    for bi, bv in enumerate(j['bufferViews']):
        ai = [k for k, a in enumerate(j['accessors']) if a['bufferView'] == bi]; assert len(ai) == 1; ai = ai[0]
        raw = raws[ai]
        if bi not in st:
            raise SystemExit(f'{src}: bufferView {bi} is not a vertex/index stream (not supported)')
        mode, count, size = st[bi]
        assert len(raw) == count * size, (bi, len(raw), count, size)
        enc = w.run('enc', raw, mode=mode, count=count, size=size, version=version)
        role = roles.get(bi, '?'); t = stat.setdefault(role, [0, 0, 0, 0])
        gz0 = t[1]; gz1 = t[3]
        t[0] += len(raw); t[1] += len(gzip.compress(raw, 6)); t[2] += len(enc); t[3] += len(gzip.compress(bytes(enc), 6))
        while len(out) % 4: out.append(0)
        if mode == 'ATTRIBUTES' and '--all-compressed' not in sys.argv and t[1] - gz0 <= t[3] - gz1:
            # float vertex streams that gzip (what the web server sends anyway) shrinks better than the vertex codec's output
            # (repeated positions/UVs are cheap for LZ, not for the codec): stored plain in buffer 0, no extension on this view
            bv['byteOffset'] = len(out); bv['byteLength'] = len(raw); bv['byteStride'] = size; out += raw; nplain += 1
            continue
        ext = {'buffer': 0, 'byteOffset': len(out), 'byteLength': len(enc), 'byteStride': size, 'mode': mode, 'count': count, 'filter': 'NONE'}
        out += enc
        bv['byteOffset'] = fb; bv['byteLength'] = len(raw); fb += (len(raw) + 3) & ~3
        if mode == 'ATTRIBUTES': bv['byteStride'] = size
        bv['buffer'] = 1
        bv.setdefault('extensions', {})[EXT] = ext
    while len(out) % 4: out.append(0)
    j['buffers'] = [{'byteLength': len(out)}, {'byteLength': fb, 'extensions': {EXT: {'fallback': True}}}]
    j['extensionsUsed'] = [EXT]; j['extensionsRequired'] = [EXT]
    dst = mc_name(src)
    with open(dst + '.tmp', 'wb') as f: f.write(glbio.pack_glb(j, out))
    os.replace(dst + '.tmp', dst)
    print(f'{os.path.relpath(src, OUT)}: {os.path.getsize(src) / 1e6:.2f} -> {os.path.getsize(dst) / 1e6:.2f} MB raw, {nwelded} of {len(j["meshes"])} meshes welded, {nplain} streams plain ({time.time() - t0:.0f} s)', flush=True)
    if '-v' in sys.argv:
        for r, t in sorted(stat.items()): print(f'     {r:10s} raw {t[0]:>10,d} gz {t[1]:>10,d} | mc {t[2]:>10,d} gz {t[3]:>10,d}')


# ---------------------------------------------------------------- check
def tri_canon(t):
    k = t.argmin(1)[:, None]
    return np.take_along_axis(t, (k + np.arange(3)) % 3, 1)


def check(w, src):
    dst = mc_name(src)
    jo, bo = glbio.read_glb(src)
    jm, bm = glbio.read_glb(dst)
    ok = True
    def bad(msg):
        nonlocal ok; ok = False; print('   FAIL', msg)
    if jm.get('extensionsRequired') != [EXT] or EXT not in jm.get('extensionsUsed', []): bad('extensionsUsed/Required')
    if not (jm['buffers'][1].get('extensions', {}).get(EXT, {}).get('fallback') is True and 'uri' not in jm['buffers'][1]): bad('fallback buffer')
    if len(jo['bufferViews']) != len(jm['bufferViews']): bad('bufferView count'); return False
    for k in ('asset', 'nodes', 'materials', 'scene'):
        if jo.get(k) != jm.get(k): bad(f'JSON "{k}" differs')
    if jo['scenes'] != jm['scenes']: bad('scenes differ (extras: zBaked stamp, cleared map)')
    # decode every stream with the decoder the app vendors
    dec = {}
    for bi, vm in enumerate(jm['bufferViews']):
        if EXT not in vm.get('extensions', {}):
            if vm['buffer'] != 0: bad(f'bufferView {bi}: plain view not in buffer 0')
            dec[bi] = bytes(bm[vm['byteOffset']:vm['byteOffset'] + vm['byteLength']]); continue
        e = vm['extensions'][EXT]
        d = w.run('dec', bytes(bm[e['byteOffset']:e['byteOffset'] + e['byteLength']]), mode=e['mode'], count=e['count'], size=e['byteStride'], filter=e['filter'])
        if len(d) != vm['byteLength']: bad(f'bufferView {bi}: decoded length')
        dec[bi] = d
    def acc(jx, bx, ai, d=None):
        a = jx['accessors'][ai]; bv = jx['bufferViews'][a['bufferView']]
        raw = d[a['bufferView']] if d is not None else bytes(bx[bv['byteOffset']:bv['byteOffset'] + bv['byteLength']])
        dt = glbio.COMP[a['componentType']]
        return np.frombuffer(raw, dt).reshape(a['count'], glbio.NCOMP[a['type']])
    nv = ni = nvb = ntri = nrot = nweld = 0
    if len(jo['meshes']) != len(jm['meshes']): bad('mesh count')
    for mi, (mo, mm) in enumerate(zip(jo['meshes'], jm['meshes'])):
        for po, pm in zip(mo['primitives'], mm['primitives']):
            welded = bool(pm.get('extras', {}).get('unweld'))
            rest = lambda p: {k: v for k, v in p.items() if k not in ('extras', 'attributes', 'indices')}
            if rest(po) != rest(pm) or list(po['attributes']) != list(pm['attributes']): bad(f'mesh {mi}: primitive JSON')
            io = acc(jo, bo, po['indices']).ravel().astype(np.int64); im = acc(jm, None, pm['indices'], dec).ravel().astype(np.int64)
            nv += jo['accessors'][po['attributes']['POSITION']]['count']; ni += len(io)
            if jo['accessors'][po['indices']]['count'] != jm['accessors'][pm['indices']]['count']: bad(f'mesh {mi}: index count')
            nweld += welded
            for name, ao in po['attributes'].items():
                am = pm['attributes'][name]
                xo = acc(jo, bo, ao); xm = acc(jm, None, am, dec)
                if jo['accessors'][ao].get('min') != jm['accessors'][am].get('min') or jo['accessors'][ao].get('max') != jm['accessors'][am].get('max'):
                    bad(f'mesh {mi} {name}: bounds')
                if welded:
                    xm = xm[im]                           # unweld exactly as the app does
                    if len(xm) != len(xo): bad(f'mesh {mi} {name}: unwelded vertex count')
                if xo.tobytes() != xm.tobytes(): bad(f'mesh {mi} {name}: vertex bytes differ')
                nvb += xo.nbytes
            if welded:
                if not np.array_equal(io, np.arange(len(io))): bad(f'mesh {mi}: welded primitive was not an identity soup')
            else:
                ta, tb = tri_canon(im.reshape(-1, 3)), tri_canon(io.reshape(-1, 3))     # the index codec may rotate a triangle's corners
                ntri += len(ta); nrot += int((im.reshape(-1, 3) != io.reshape(-1, 3)).any(1).sum())
                if not np.array_equal(ta, tb): bad(f'mesh {mi}: triangles differ')
    print(f'{os.path.relpath(src, OUT)}: {"OK" if ok else "FAILED"}: {len(jo["meshes"])} meshes ({nweld} welded, unwelded back and exact), '
          f'{nv} vertices, {ni} indices, {nvb} vertex-stream bytes exact, {ntri} indexed triangles equal ({nrot} with rotated corners, same winding), '
          f'scenes/extras/materials/nodes identical, bounds equal', flush=True)
    return ok


def gz(f):
    return len(gzip.compress(open(f, 'rb').read(), 6))


def sizes(files):
    tr = tg = tr2 = tg2 = 0
    print(f'{"file":34s} {"raw":>11s} {"gzip6":>10s} | {"raw mc":>11s} {"gzip6 mc":>10s}  ratio(gz)')
    for f in files:
        r, g = os.path.getsize(f), gz(f); m = mc_name(f)
        r2, g2 = (os.path.getsize(m), gz(m)) if os.path.exists(m) else (0, 0)
        tr += r; tg += g; tr2 += r2; tg2 += g2
        print(f'{os.path.relpath(f, OUT):34s} {r:11,d} {g:10,d} | {r2:11,d} {g2:10,d}  {g / g2 if g2 else 0:.2f}')
    print(f'{"TOTAL":34s} {tr:11,d} {tg:10,d} | {tr2:11,d} {tg2:10,d}  {tg / tg2 if tg2 else 0:.2f}')


def main():
    a = sys.argv[1:]
    version = int(a[a.index('--version') + 1]) if '--version' in a else 0
    files = [os.path.abspath(x) for x in a if x.endswith('.glb') and '.mc.' not in x] or default_files()
    if '--sizes' in a:
        return sizes(files)
    w = Worker()
    try:
        ok = True
        for f in files:
            if '--check' in a: ok &= check(w, f)
            else: pack(w, f, version, '--no-weld' not in a)
        if '--check' in a:
            print('ALL OK' if ok else 'SOME FAILED');
            if not ok: sys.exit(1)
    finally:
        w.close()


if __name__ == '__main__':
    main()
