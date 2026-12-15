import json, numpy as np
import common as C
def xz(lat, lon): x, z = C.ll2xz(lat, lon); return [round(float(x), 1), round(float(z), 1)]
d = {e['id']: e for e in json.load(open('osm_i80.json', encoding='utf8'))['elements']}
b = {e['id']: e for e in json.load(open('osm_bridges.json', encoding='utf8'))['elements']}
def line(e): return [xz(p['lat'], p['lon']) for p in e['geometry']]
out = {}
out['ggb'] = dict(towers=[xz(37.81397, -122.47791), xz(37.82547, -122.47925)], south=xz(37.8070, -122.4758), north=xz(37.8325, -122.4808))
out['bbw'] = dict(p0=xz(37.7900, -122.3866), p3=xz(37.8084, -122.3668))
# east span deck polyline (OSM, YBI -> Oakland)
e = line(d[237731428])
out['bbe'] = dict(deck=e)
out['rsr'] = dict(deck=line(b[12181069]))
# a few more: Bay Farm etc skipped
# POIs
def ground(lat, lon):
    x, z = C.ll2xz(lat, lon); return float(C.height(np.array([x]), np.array([z]))[0][0])
pois = {}
for k, (la, lo) in dict(sutro=(37.7552, -122.4528), coit=(37.80246, -122.40593), ferry=(37.79561, -122.39355), tam=(37.9236, -122.5967), diablo=(37.8816, -121.9142), alcatraz=(37.8267, -122.4230), ybi=(37.8100, -122.3631)).items():
    x, z = xz(la, lo); pois[k] = dict(x=x, z=z, y=round(ground(la, lo), 1))
out['poi'] = pois
json.dump(out, open('out/bridges.json', 'w'))
print(json.dumps(out['poi']), len(e), len(out['rsr']['deck']))
print(out['ggb'], out['bbw'])
