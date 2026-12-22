"""OSM tags for the buildings pipeline from the local Geofabrik extract (no Overpass).
Building ways/relations (centre) and amenity/tourism/shop nodes inside a WGS bbox, cached once per region in
cache/osm_<name>.json; per-tile queries filter that cache. (c) OpenStreetMap contributors, ODbL."""
import os, json, osmium
HERE = os.path.dirname(os.path.abspath(__file__))
PBF = os.environ.get('SWISS_OSM_PBF') or os.path.join(HERE, '_cache', 'switzerland.osm.pbf')   # Geofabrik extract
REGION = ('oberland', (7.55, 46.45, 8.35, 46.85))   # lon0, lat0, lon1, lat1: covers the Jungfrau pilot
CACHE = os.path.join(HERE, '_cache', f'osm_{REGION[0]}.json')
KEYS = ('amenity', 'tourism', 'shop')

class H(osmium.SimpleHandler):
    def __init__(s, bb): super().__init__(); s.bb = bb; s.out = []
    def inb(s, lon, lat): b = s.bb; return b[0] <= lon <= b[2] and b[1] <= lat <= b[3]
    def node(s, n):
        if not n.location.valid() or not any(k in n.tags for k in KEYS): return
        if s.inb(n.location.lon, n.location.lat): s.out.append({'type': 'node', 'lon': n.location.lon, 'lat': n.location.lat, 'tags': dict(n.tags)})
    def way(s, w):
        if 'building' not in w.tags: return
        try: xs = [(nd.lon, nd.lat) for nd in w.nodes if nd.location.valid()]
        except osmium.InvalidLocationError: return
        if not xs: return
        lon = sum(p[0] for p in xs) / len(xs); lat = sum(p[1] for p in xs) / len(xs)
        if s.inb(lon, lat): s.out.append({'type': 'way', 'center': {'lon': lon, 'lat': lat}, 'tags': dict(w.tags)})

def region():
    if os.path.exists(CACHE): return json.load(open(CACHE, encoding='utf-8'))
    h = H(REGION[1]); h.apply_file(PBF, locations=True, idx='flex_mem')
    json.dump(h.out, open(CACHE + '.tmp', 'w', encoding='utf-8')); os.replace(CACHE + '.tmp', CACHE)
    return h.out

def query(lon0, lat0, lon1, lat1):
    out = []
    for e in region():
        c = e.get('center') or e
        if lon0 <= c['lon'] <= lon1 and lat0 <= c['lat'] <= lat1: out.append(e)
    return {'elements': out}
