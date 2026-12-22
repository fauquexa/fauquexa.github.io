"""Bus routes per stop for the bus stop plates (STREET_CONTRACT v2, busstop_plate): one pass over the pbf relations.

    python roads_bus.py PBF CACHEDIR      -> CACHEDIR/poi/bus_routes.pkl
        {'node': {osm node id: [(ref, to, operator, network, name)]}, 'way': {osm way id: [...]},
         'area': {stop_area member id: stop_area name}}
route=bus|trolleybus relations: every member with role stop* / platform* (nodes and ways) gets the route's ref and its
'to' (else the name of its last stop / platform member is resolved later). stop_area relations give a name to members.
Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import sys, os, pickle, time
import osmium


class H(osmium.SimpleHandler):
    def __init__(self):
        super().__init__(); self.bn = {}; self.bw = {}; self.ba = {}; self.last = []

    def relation(self, r):
        t = r.tags
        if t.get('type') == 'public_transport' and t.get('public_transport') == 'stop_area' and t.get('name'):
            for m in r.members:
                if m.type in ('n', 'w'): self.ba[(m.type, m.ref)] = t.get('name')
            return
        if t.get('type') != 'route' or t.get('route') not in ('bus', 'trolleybus'): return
        ref = t.get('ref', '') or ''
        rec = [ref, t.get('to', '') or '', t.get('operator', '') or '', t.get('network', '') or '', t.get('name', '') or '']
        stops = [(m.type, m.ref) for m in r.members if m.role.startswith('stop') or m.role.startswith('platform')]
        if not stops: return
        if not rec[1]: self.last.append((rec, stops[-1]))
        for ty, ref_ in stops:
            (self.bn if ty == 'n' else self.bw).setdefault(ref_, []).append(rec)


class Names(osmium.SimpleHandler):
    def __init__(self, want):
        super().__init__(); self.want = want; self.names = {}

    def node(self, n):
        if n.id in self.want and n.tags.get('name'): self.names[n.id] = n.tags.get('name')


def main(pbf, cache):
    t0 = time.time(); h = H(); h.apply_file(pbf, locations=False)
    # route without 'to': destination = the name of its last stop node
    want = {m[1] for _, m in h.last if m[0] == 'n'}
    nm = Names(want); nm.apply_file(pbf, locations=False)
    for rec, (ty, ref_) in h.last:
        if ty == 'n' and ref_ in nm.names: rec[1] = nm.names[ref_]
    out = os.path.join(cache, 'poi'); os.makedirs(out, exist_ok=True)
    fn = os.path.join(out, 'bus_routes.pkl')
    pickle.dump({'node': {k: [tuple(r) for r in v] for k, v in h.bn.items()}, 'way': {k: [tuple(r) for r in v] for k, v in h.bw.items()}, 'area': h.ba}, open(fn, 'wb'))
    print('bus routes: stops', len(h.bn), 'ways', len(h.bw), 'areas', len(h.ba), round(time.time() - t0), 's')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
