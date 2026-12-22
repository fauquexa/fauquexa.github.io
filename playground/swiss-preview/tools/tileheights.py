"""Writes data/tileheights.json: { "z/x/y": [min, max] } orthometric height range (m) of the coarse swisstopo terrain tiles,
read from the tile headers. z9-11 for the whole map, z12-13 inside the detailed area. terrain.js needs it to know which
levels it wants before anything is loaded."""
import urllib.request, struct, json, os, concurrent.futures as cf, math
T = 'https://3d.geo.admin.ch/ch.swisstopo.terrain.3d/v1/20250101/%s.terrain?v=1.43646.0'
OUTER = (5.9, 45.8, 10.5, 47.85); PILOT = (7.543, 46.409, 8.198, 46.771)
def keys():
    for z in range(9, 14):
        a, d = (OUTER if z < 12 else PILOT), 180 / 2 ** z
        for x in range(math.floor((a[0] + 180) / d), math.floor((a[2] + 180) / d) + 1):
            for y in range(math.floor((a[1] + 90) / d), math.floor((a[3] + 90) / d) + 1): yield f'{z}/{x}/{y}'
def one(k):
    for _ in range(3):
        try:
            r = urllib.request.Request(T % k, headers={'Range': 'bytes=0-63', 'User-Agent': 'Mozilla/5.0', 'Accept-Encoding': 'gzip'})
            with urllib.request.urlopen(r, timeout=20) as f: b = f.read()
            if b[:2] == b'\x1f\x8b': import zlib; b = zlib.decompressobj(31).decompress(b)
            lo, hi = struct.unpack_from('<ff', b, 24); return k, [round(lo - 60), round(hi - 40)]
        except urllib.error.HTTPError as e:
            if e.code in (403, 404): return k, None
        except Exception: pass
    return k, None
with cf.ThreadPoolExecutor(12) as ex: H = {k: v for k, v in ex.map(one, keys()) if v}
p = os.path.join(os.path.dirname(__file__), '..', 'data', 'tileheights.json')
json.dump(H, open(p, 'w'), separators=(',', ':')); print(len(H), os.path.getsize(p))
