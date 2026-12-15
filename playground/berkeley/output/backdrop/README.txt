The horizon behind the campus (playground/berkeley/backdrop.js). Generated, not hand-edited. Scripts: output/gen/backdrop/.

Sources: USGS 3DEP elevation (ImageServer export, 1/3 arc-second, 88 km square around the map origin), NLCD 2021 land cover and
impervious surface (MRLC WMS), OpenStreetMap buildings and bridges (Overpass), and known heights of the landmarks.
Raw downloads (DEM tiles, NLCD images, OSM json) are not in the repo; fetch_*.py re-creates them.

terrain.bin/.json  adaptive quadtree mesh of the DEM (cells 21 m at the campus edge to 1.4 km at 40 km), uint16 x,y,z + uint16 indices
far_color/nrm.webp 88 km colour map and normal(xz)+built-up density map (2048^2)
near_color/nrm.webp the central 10 km at 4.9 m per pixel
city.bin/.json     instanced boxes (x, base y, z, yaw | size x,y,z, packed rgb | glow): San Francisco, Oakland towers, East Bay flats
bridges.json       key points of the Golden Gate, Bay Bridge and Richmond-San Rafael bridges, and some landmarks

Order: fetch_dem.py, fetch_nlcd.py, fetch_osm.py, (merge + clean the DEM), quad.py, mesh.py, bake_tex.py, build_city.py, build_bridges.py
(they read the existing campus terrain heights from E.npy, dumped from the running map, to bend the DEM onto the campus edge).
