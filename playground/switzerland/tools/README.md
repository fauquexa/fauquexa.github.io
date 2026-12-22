# Switzerland map: generators

These scripts build everything that stands on top of the swisstopo terrain: trees, buildings, roads, bridges, fields,
labels and street furniture. They run offline, one 1 km tile at a time (`2645-1163` = LV95 km of the south-west corner),
and write small binary files to `../data/`, which the browser code then draws. Nothing is modelled by hand per place:
the same rules run on any tile in Switzerland.

| What | Generator | Drawn by | Main sources |
|---|---|---|---|
| Trees, forest | `forest_tile.py` (helpers `forest_cog.py`, `forest_bldg.py`), `forest_blocks.py` (far view), `forest_tex.py` (leaf atlas) | `forest.js`, `forest_species.js` | swissSURFACE3D minus swissALTI3D, SWISSIMAGE, NFI forest mixture (BAFU/WSL) |
| Houses, sheds | `buildings/tile.py` (runs `analyse.py`, `shedrules.py`), `buildings/refilter_sheds.py` | `buildings2.js`, `chaletkit.js` | swissBUILDINGS3D 3.0, federal building register (GWR), cadastral survey, SWISSIMAGE 10 cm, OSM |
| Streets, paths, rails, bridges, underpasses, street furniture | `roads_tile.py` (stage 1 `roads_osm.py`; `roads_kit.py`, `roads_poi.py`, `roads_bus.py`, `roads_platform.py`), check: `roads_check.py` | `roads.js`, `bridgekit.js`, `streetfurniture.js` | OSM (Geofabrik extract), swissALTI3D |
| Airfields | `roads_aero.py` | read by `roads_tile.py` | OSM |
| Fields, pastures | `fields_build.py` | `fields.js` | cantonal farm parcels (geodienste.ch) |
| Names | `labels_build.py` | `labels.js` | swissNAMES3D |
| Relief, ground textures | `relief_build.py`, `tex_pack.py` | `terrain.js` | swissALTI3D, ambientCG (CC0) |
| Bridge, chalet, street, bush, farm parts and the Mirage | `blender/build_*.py` (headless Blender 5.3) | the kit loaders above, `mirage.js` | own geometry; official sign diagrams in `blender/ref_svg` (public domain) |
| Publish | `make_preview.py` copies the finished area to `../../swiss-preview/` | | |

The browser code that matches these files is in `../../swiss-preview/`.

## Run

```
pip install numpy scipy shapely requests pillow tifffile osmium fonttools

python forest_tile.py 2645-1163
python fields_build.py 2645-1163
python buildings/tile.py 2645-1163                                        # needs SWISS_OSM_PBF
python roads_tile.py 2645-1163 --pbf switzerland-latest.osm.pbf           # --pbf only the first time
blender --background --factory-startup --python blender/build_bridge_kit.py
```

- `SWISS_OSM_PBF`: path of the Geofabrik Switzerland extract (https://download.geofabrik.de/europe/switzerland.html).
- `SWISS_ROADS_CACHE`: folder for the road blocks (default: the temp folder).
- Finished tiles are skipped on a re-run; `--force` rebuilds them. Raw downloads are deleted after each tile.
- `buildings/osmlocal.py` only reads OSM inside its `REGION` box (Bernese Oberland); widen it for other areas.
- The sign and icon atlases need `../data/kit/street/font/FiraSansCondensed-SemiBold.ttf` (OFL; a copy is in `swiss-preview`).
- `forest_tex.py` and `tex_pack.py` need the ambientCG sets, which are not in the repository.
- `icons_poi.py` (farm and mountain icons): only the `extract` step exists; `build` needs an `icons_build.py` that is not written yet.
- **Do not run `make_preview.py` as it is.** It rebuilds `swiss-preview/` from `../`, but since 21 December 2026 the preview has been
  edited directly and is newer than `../`, so a run would overwrite that work. Bring the newer files back into `../` first.

## Credits

© swisstopo · © OpenStreetMap contributors (ODbL) · BAFU/WSL (LFI) · BFS (GWR) · cantonal survey and farm parcels via
geodienste.ch · ambientCG (CC0) · Fira Sans (OFL). Sign diagrams: see `blender/ref_svg/SOURCES.md`.
