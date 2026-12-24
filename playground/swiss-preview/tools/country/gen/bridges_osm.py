"""Arch bridges of Switzerland, for roads_tile.py: python bridges_osm.py PBF OUT.pkl   -> [(wkb LV95, stone?), ...]
bridge outlines (man_made=bridge) and bridge ways with bridge:structure = arch / humpback; steel and wooden arches are left out."""
import sys, pickle, osmium, shapely, numpy as np
from forest_bldg import wgs_to_lv95

def main(pbf, out):
    G = []
    for w in osmium.FileProcessor(pbf, osmium.osm.WAY | osmium.osm.NODE).with_locations().with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(osmium.filter.KeyFilter('bridge', 'man_made')):
        t = w.tags; poly = t.get('man_made') == 'bridge'; mat = t.get('material') or t.get('bridge:material') or ''
        if not poly and t.get('bridge') in (None, 'no'): continue
        if t.get('bridge:structure') not in ('arch', 'humpback') and mat != 'stone' or mat in ('steel', 'wood', 'metal'): continue
        p = [(n.lon, n.lat) for n in w.nodes if n.location.valid()]
        if len(p) < 2: continue
        a = np.array(p); q = np.column_stack(wgs_to_lv95(a[:, 0], a[:, 1])); g = shapely.Polygon(q).buffer(1) if poly and len(q) > 3 else shapely.LineString(q).buffer(4, cap_style=2)
        G.append((shapely.to_wkb(g), mat != 'concrete', float(shapely.LineString(q).length)))
    pickle.dump(G, open(out, 'wb')); print(len(G), 'arch bridges,', sum(g[1] for g in G), 'taken as stone')

if __name__ == '__main__': main(*sys.argv[1:3])
