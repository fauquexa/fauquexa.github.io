"""Open water of Switzerland as LV95 polygons, for forest_water.py: python water_osm.py PBF OUT.pkl
natural=water (lakes, ponds, rivers drawn as areas), waterway=riverbank / dock, landuse=reservoir / basin; not intermittent, not covered."""
import sys, pickle, osmium, shapely, numpy as np
from shapely import wkb
from forest_bldg import wgs_to_lv95

def main(pbf, out):
    fab = osmium.geom.WKBFactory(); G = []
    fp = osmium.FileProcessor(pbf).with_areas(osmium.filter.KeyFilter('natural', 'waterway', 'landuse')).with_filter(osmium.filter.EntityFilter(osmium.osm.AREA)).with_filter(osmium.filter.KeyFilter('natural', 'waterway', 'landuse'))
    for a in fp:
        t = a.tags
        if not (t.get('natural') == 'water' or t.get('waterway') in ('riverbank', 'dock') or t.get('landuse') in ('reservoir', 'basin')): continue
        if t.get('intermittent') == 'yes' or t.get('covered') == 'yes' or t.get('tunnel') or t.get('water') in ('wastewater', 'intermittent') or t.get('basin') in ('detention', 'infiltration', 'retention'): continue
        try: g = wkb.loads(fab.create_multipolygon(a), hex=True)
        except Exception: continue
        g = shapely.transform(g, lambda p: np.column_stack(wgs_to_lv95(p[:, 0], p[:, 1])))
        G += [x for x in g.geoms if x.area > 60]
    pickle.dump([shapely.to_wkb(g) for g in G], open(out, 'wb')); print(len(G), 'waters', round(sum(g.area for g in G) / 1e6), 'km2')

if __name__ == '__main__': main(*sys.argv[1:3])
