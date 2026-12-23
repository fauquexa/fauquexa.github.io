"""Street-kit points of interest for roads_tile.py (STREET_CONTRACT v2): one streaming pass over the Geofabrik pbf.

    python roads_poi.py PBF CACHEDIR        -> CACHEDIR/poi/P_<E10>_<N10>.pkl + CACHEDIR/poi/done.json

Block file (pickle): list of (tags, E, N) in LV95 metres, written to every 10 km block within 200 m. Ways (buildings,
areas) are reduced to the mean of their node locations. Kept: fire hydrants, waste baskets, post boxes / offices, dog
bins, fountains / drinking water, townhall / school / community centre, place nodes, named shops / crafts / offices /
hotels / attractions / industrial areas, traffic signs, traffic mirrors, flagpoles, stations, parking.
Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import sys, os, json, time, pickle
import osmium
from roads_osm import wgs2lv

KEYS = ('emergency', 'amenity', 'vending', 'waste', 'place', 'shop', 'craft', 'office', 'tourism', 'man_made', 'traffic_sign',
        'highway', 'landuse', 'industrial', 'railway', 'public_transport')
AMEN = {'waste_basket', 'post_box', 'post_office', 'townhall', 'school', 'community_centre', 'fountain', 'drinking_water',
        'vending_machine', 'waste_disposal', 'parking', 'recycling'}
KEEPT = ('name', 'emergency', 'fire_hydrant:type', 'amenity', 'vending', 'waste', 'place', 'population', 'shop', 'craft', 'office',
         'tourism', 'man_made', 'traffic_sign', 'traffic_sign:forward', 'traffic_sign:backward', 'direction', 'highway', 'landuse',
         'industrial', 'railway', 'post_box:type', 'brand', 'colour', 'ref', 'public_transport', 'operator')
BLK, M = 10000.0, 200.0


def interesting(t):
    if t.get('emergency') == 'fire_hydrant': return True
    if t.get('amenity') in AMEN: return True
    if t.get('vending') == 'excrement_bags' or t.get('waste') == 'dog_excrement': return True
    if t.get('place') in ('city', 'town', 'village', 'hamlet', 'suburb', 'quarter', 'neighbourhood', 'isolated_dwelling', 'locality', 'square'): return 'name' in t
    if t.get('name') and (t.get('shop') or t.get('craft') or t.get('office') or t.get('tourism') in ('hotel', 'guest_house', 'hostel', 'attraction', 'museum', 'viewpoint', 'information', 'alpine_hut', 'camp_site')
                          or t.get('landuse') == 'industrial' or t.get('industrial')): return True
    if t.get('traffic_sign') or t.get('highway') in ('traffic_mirror',) or t.get('man_made') == 'flagpole': return True
    if t.get('railway') in ('station', 'halt'): return 'name' in t
    return False


def main(pbf, cache):
    out = os.path.join(cache, 'poi'); os.makedirs(out, exist_ok=True)
    done = os.path.join(out, 'done.json')
    if os.path.exists(done) and json.load(open(done)).get('pbf') == os.path.basename(pbf):
        print('poi already built for', pbf); return
    t0 = time.time(); blocks = {}; n = 0
    fp = osmium.FileProcessor(pbf).with_locations().with_filter(osmium.filter.KeyFilter(*KEYS))
    for o in fp:
        if o.is_relation(): continue
        t = dict(o.tags)
        if not interesting(t): continue
        try:
            if o.is_node(): lon, lat = o.location.lon, o.location.lat
            else:
                ll = [(nd.lon, nd.lat) for nd in o.nodes]
                if not ll: continue
                lon = sum(p[0] for p in ll) / len(ll); lat = sum(p[1] for p in ll) / len(ll)
        except osmium.InvalidLocationError:
            continue
        E, N = wgs2lv(lon, lat)
        rec = ({k: v for k, v in t.items() if k in KEEPT}, round(E, 1), round(N, 1), 'n' if o.is_node() else 'w')
        for bx in range(int((E - M) // BLK), int((E + M) // BLK) + 1):
            for by in range(int((N - M) // BLK), int((N + M) // BLK) + 1):
                blocks.setdefault((bx, by), []).append(rec)
        n += 1
    for (bx, by), L in blocks.items():
        fn = os.path.join(out, f'P_{bx}_{by}.pkl'); pickle.dump(L, open(fn + '.tmp', 'wb')); os.replace(fn + '.tmp', fn)
    json.dump({'pbf': os.path.basename(pbf), 'n': n, 'blocks': len(blocks), 'sec': round(time.time() - t0)}, open(done, 'w'))
    print('poi', n, 'features in', len(blocks), 'blocks', round(time.time() - t0), 's')


if __name__ == '__main__':
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    main(sys.argv[1], sys.argv[2])
