"""Lab cache for playground/switzerland_lab_forest.html: building footprints (AV + swissTLM3D vector tiles, LV95 rings)
of a few 1 km tiles, so the forest lab runs offline.   python forest_labcache.py OUTDIR 2645-1163 [...]"""
import sys, os, json, requests
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import forest_bldg as fb
out, tiles = sys.argv[1], sys.argv[2:]
s = requests.Session(); s.headers['User-Agent'] = 'swiss3d-forest/1.0'
res = {}
for t in tiles:
    E, N = [int(v) * 1000 for v in t.split('-')]
    polys = fb.av_polys(E, N, s)
    if not any(ext for _, ext in polys): polys = fb.vt_polys(E, N, s)
    res[t] = [[round(float(c), 2) for c in v.ravel()] for v, ext in polys if ext and len(v) >= 3]
    print(t, len(res[t]))
os.makedirs(out, exist_ok=True)
json.dump(res, open(os.path.join(out, 'footprints.json'), 'w'), separators=(',', ':'))
