import requests, json, sys, time
OV='https://overpass.openstreetmap.fr/api/interpreter'; H={'User-Agent':'berkeley3d-backdrop/1.0 (hobby map project)'}
def q(name, ql):
    import os
    fn=f'osm_{name}.json'
    if os.path.exists(fn): return
    for k in range(3):
        r=requests.post(OV,data={'data':ql},headers=H,timeout=100)
        print(name,r.status_code,len(r.content))
        if r.status_code==200 and r.content[:1]==b'{' and b'"elements"' in r.content[:2000]:
            open(fn,'wb').write(r.content); return
        print(r.text[:200])
        time.sleep(20)
# SF: all buildings in the north-east quarter (downtown, SoMa, Mission Bay, Nob/Russian Hill, Telegraph), and tall ones everywhere
q('sf_core', '[out:json][timeout:240];(way["building"](37.765,-122.425,37.815,-122.375););out geom tags;')
q('sf_tall', '[out:json][timeout:240];(way["building"]["height"~"^([3-9][0-9]|[1-9][0-9][0-9])"](37.70,-122.52,37.83,-122.35);way["building:levels"~"^([1-9][0-9])"](37.70,-122.52,37.83,-122.35););out geom tags;')
# East bay tall buildings (Oakland, Emeryville, Berkeley, Alameda)
q('eb_tall', '[out:json][timeout:240];(way["building"]["height"~"^([2-9][0-9]|[1-9][0-9][0-9])"](37.70,-122.35,37.95,-122.10);way["building:levels"~"^([6-9]|[1-9][0-9])$"](37.70,-122.35,37.95,-122.10););out geom tags;')
# bridges: ways with bridge tags named
q('bridges', '[out:json][timeout:240];(way["name"~"Golden Gate Bridge|Bay Bridge|San Francisco.Oakland|Richmond.San Rafael|Bridge"]["bridge"](37.70,-122.60,37.98,-122.20);way["man_made"="bridge"](37.75,-122.50,37.85,-122.28););out geom tags;')
q('towers', '[out:json][timeout:240];(node["man_made"~"tower|mast"](37.70,-122.52,37.83,-122.35);way["man_made"~"tower|mast"](37.70,-122.52,37.83,-122.35);node["bridge:support"](37.78,-122.49,37.84,-122.30);node["name"~"Sutro|Coit|Salesforce|Transamerica|Tower"](37.70,-122.52,37.85,-122.35););out geom tags;')
