"""Small offline lab for the roads layer (playground/switzerland_lab_roads.html): no network, a handful of 1 km tiles.

    python roads_lab.py build  [--out DIR]     copy the road tiles + fetch swissALTI3D 2 m heights once into DIR
    python roads_lab.py serve  [--out DIR] [--port 8851]   serve the repo at / and DIR at /labcache/roads/

DIR defaults to $SWISS_LAB_ROADS or %TEMP%/swiss_lab/roads. Layout:
  DIR/index.json            {"tiles": [...]}  (same as data/roads/index.json, lab tiles only)
  DIR/r/E-N.bin             road meshes (copied from data/roads/r)
  DIR/dtm/E-N.f32           500 x 500 float32 heights, 2 m pixel centres at (E0 + 1 + 2i, N0 + 999 - 2j), row 0 = north
Tiles: Grindelwald main street + station, Interlaken junction (Bahnhof Ost/Höheweg) and Unterseen old town (setts).
Heights (c) swisstopo (OGD); roads (c) OpenStreetMap contributors (ODbL).
"""
import sys, os, json, shutil, functools, http.server
HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..', '..'))
ROADS = os.path.normpath(os.path.join(HERE, '..', 'data', 'roads'))
TILES = ['2645-1163', '2646-1163', '2645-1164', '2646-1164', '2632-1170', '2632-1169', '2631-1170']


def build(out):
    sys.path.insert(0, HERE)
    import numpy as np
    from roads_tile import DTM
    os.makedirs(os.path.join(out, 'r'), exist_ok=True); os.makedirs(os.path.join(out, 'dtm'), exist_ok=True)
    dtm = DTM(os.path.join(out, '_tmp'))
    for t in TILES:
        shutil.copy(os.path.join(ROADS, 'r', t + '.bin'), os.path.join(out, 'r', t + '.bin'))
        fn = os.path.join(out, 'dtm', t + '.f32')
        if not os.path.exists(fn):
            E, N = map(int, t.split('-'))
            g = dtm.grid(E, N)
            if g is None: print('no DTM', t); continue
            np.asarray(g, '<f4').tofile(fn)
        print(t, 'ok', flush=True)
    dtm.cleanup(); shutil.rmtree(os.path.join(out, '_tmp'), ignore_errors=True)
    json.dump({'tiles': TILES}, open(os.path.join(out, 'index.json'), 'w'))


class H(http.server.SimpleHTTPRequestHandler):
    lab = None
    def translate_path(self, path):
        p = path.split('?', 1)[0].split('#', 1)[0]
        if p.startswith('/labcache/'):   # /labcache/<dir>/... -> sibling dirs of the lab cache (e.g. a 'before' copy)
            return os.path.join(os.path.dirname(self.lab), *p[len('/labcache/'):].split('/'))
        return super().translate_path(path)
    def log_message(self, *a): pass


def serve(out, port):
    H.lab = out
    http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(H, directory=REPO)).serve_forever()


if __name__ == '__main__':
    a = sys.argv[1:]
    out = os.environ.get('SWISS_LAB_ROADS') or os.path.join(os.environ.get('TEMP', '/tmp'), 'swiss_lab', 'roads')
    if '--out' in a: i = a.index('--out'); out = a[i + 1]; del a[i:i + 2]
    port = 8851
    if '--port' in a: i = a.index('--port'); port = int(a[i + 1]); del a[i:i + 2]
    if a and a[0] == 'build': build(out)
    elif a and a[0] == 'serve': serve(out, port)
    else: print(__doc__)
