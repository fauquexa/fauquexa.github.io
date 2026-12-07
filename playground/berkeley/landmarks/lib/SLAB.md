# Raised slabs (lib/slab.js)

Every paved surface of the ground modules (grounds, grounds2, groundsw, groundsne, groundsse) is a solid slab on the lawn:
its draped top is lifted, and vertical side faces run along every edge where it meets lawn, beds, turf, dirt or bare
terrain. Use these numbers everywhere: a module that draws paving next to the ground modules should meet them at the same
height.

## Heights over the terrain (top of the slab)

| what | height | constant |
|---|---|---|
| walks, plazas, paths in lawns, service roads, courts, track, wood decks (`asphalt concrete brick pavers plaza sett wood court courtg track`) | 8 cm | `SLAB.PAVE` |
| sidewalks along a kerbed street: within 2.5 m of a kerb line | 14 cm = roads `KERB_H` (flush with the kerb top) | `SLAB.KERB`, `KERB_HOLD` |
| from 2.5 m to 6 m from the kerb | smooth ramp 14 -> 8 cm | `KERB_RAMP` |
| where paving runs onto the road asphalt with no kerb (driveways, the joins at the central box) | 2.5 cm = roads `LIFT.asphalt` at the edge, back to the local height over 3 m | `SLAB.OPEN`, `OPEN_RAMP` |
| decomposed granite (`dg`) | 2 cm under the paving (6 cm in the open) | `SLAB.DG` |
| planting beds (`mulch`, `bed`) | 3 cm under the paving (5 cm in the open) | `SLAB.MULCH` |
| lawn, turf, dirt, woodland floor, pool | unchanged flat drapes (1-3 cm) | |

The height is one field for the whole map (`slabLift(x, z, cls)`): the kerb lines and the asphalt outline come from
`roads/data.js` (KERBS, SURF.asphalt); the open edges are the asphalt outline minus the kerbed stretches. Since every module
reads the same field, two modules always meet with no step. The field is sampled once on a 1 m lattice (32 m tiles, made on
first use and shared by the five modules).

## Side faces (`slabSides`)

- Along the polygon rings of the slab layers, probed every 0.8 m, 3 cm outside the edge; a change inside an edge is located
  to ~3 cm.
- No face where the probe lies on another slab of the same module at the same or a higher class (materials and tiles that
  meet edge to edge; a lower dg/bed slab next to paving gets the paving's face), within 0.2 m of a kerb line (the roads kerb
  face is there), within 0.2 m of an open asphalt edge (flush), or outside the module's own area box (the neighbour's slab
  continues; boxes in `AREAS`).
- The face runs from 0.6 cm above the slab top (never a gap; never more than 2 cm over it) down to 10 cm under the terrain
  (`SLAB.FOOT`), so slopes show no gap. It is cut at the terrain's triangle edges where the top bends; the foot is simplified
  separately (it may lean in by up to 8 cm, buried).
- Material: the top's material cloned, colour x 0.8, no polygon offset (`sideMaterial`). UV: u = distance along the edge,
  v = height, in metres / the layer's uvSize.

## Stairs

`stairEnd(T, x, z, y)`: a stair end within 5 cm of the terrain is moved up to the slab top there, so the bottom step lands on
the slab and a top landing on the ground is flush with the walk; ends at a door or terrace level keep their height.

## Using it in a module

```js
import { liftFor, slabSides, sideMaterial, stairEnd, inArea, SLAB_CLASS } from '../lib/slab.js';
const g = drape(polys, T, liftFor(key, LIFT[key]), UVS[key]);            // drape takes a number or a function (x, z)
if (SLAB_CLASS[key]) slabs.push({ key, cls: SLAB_CLASS[key], polys, geo: g, uvSize: UVS[key] });
for (const [k, side] of slabSides(T, slabs, inArea('groundsw'))) add(new THREE.Mesh(side, sideMaterial(mats[k])));
```

`polys` are polygons as `[outer, hole, ...]` rings of `[x, z]`.

## Joins with other modules (not edited)

- roads: the sidewalk top meets the top edge of the kerb face (both at terrain + 14 cm on the kerb line), so the walk and the
  kerb join with no step or gap. But the roads kerb's top slopes back (14 -> 1.2 cm over 20 cm) and now lies under the
  sidewalk slab: from the sidewalk the kerb no longer shows as its own band (renders a3/a4). Suggested roads edit, as the
  ground modules' own kerbs already do (`kerbGeometry` here): in `roads/model.js` line 134 set
  `const KERB_H = 0.146, KERB_W = 0.2, KERB_BACK = 0.146;` (a flat top 6 mm proud of the sidewalk), and after
  `tri(P1, P2, Q2, tn); tri(P1, Q2, Q1, tn);` add a back face
  `const P3 = [pb[0], hpb - 0.03, pb[1]], Q3 = [qb[0], hqb - 0.03, qb[1]], bn = [-fn[0], 0, -fn[2]]; tri(P2, P3, Q3, bn); tri(P2, Q3, Q2, bn);`
  with its uv row `uv.push(along, 0.37, along, 0.54, along + L, 0.54, along, 0.37, along + L, 0.54, along + L, 0.37);`
  (+50 % kerb triangles, ~24k).
- streets (lot floors, road patches, 3.9 cm), esplanade (paving 4-7 cm), the hand-built buildings' aprons (3-9 cm): the
  8 cm slabs stand 1-5 cm over them, with a side face.
- life/heights.bin bakes the walkable heights: re-run `python playground/berkeley/life/opus/gen/bake.py` after changing any
  of these numbers.

## Car roads drawn by the ground modules (`lib/gen/roadsplit.py`, `lib/kerbs.js`)

Every car-drivable street the ground modules draw (carriageways, service roads, parking aisles outside the lots; e.g. the
Hearst Mining Circle loop, University Drive by the Stacks) is the roads module's dark asphalt with kerbs, not light paving:

- `roadsplit.py` splits each module's `asphalt` layer: the part under the OSM car ways (`life/opus/refs/osm_ways.json`,
  highway primary .. service, buffered by the half widths in `HALF`) and the OSM parking areas becomes the `road` layer; the
  rest stays `asphalt` (light walk asphalt, pedestrian only). Remnants of walk asphalt narrower than 1.2 m join the road.
- Kerbs: the road outline minus (the roads carriageway, the other modules' roads, lot floors, buildings, the area borders),
  each buffered 0.3 m, oriented road-on-the-left, packed like `roads/data.js` KERBS into `lib/kerbs.js`. `groundKerbs(name,
  T)` builds them with the roads module's kerb face and material, but with a flat 20 cm top 6 mm proud of the sidewalk
  (so the kerb shows as a band from the walk) and a back face into the ground; the slab field reads them too.
- Paint (`paint` layer): continental crosswalk bars where an OSM `footway=crossing` runs over the road; on the Mining Circle
  loop also edge lines 0.12 m wide, 0.35 m inside the kerbs.
- In the modules: `Object.assign(mats, roadMaterials(ctx))` (the roads module's exact asphalt / paint / kerb materials, uv 1,
  lifts `ROAD.LIFT` 2.5 cm, `ROAD.PAINT_LIFT` 4 cm). Road and paint are not slabs (no side faces).
- The life cars never run on light surfaces: OSM car ways as life keeps them, centreline and +-1.6 m sampled every 1 m
  inside the five areas: 0 m on light paving or lawn inside life's box (42 m at z 427, outside it, past the map edge).

## Walk connectivity (`lib/gen/conncheck.py`, `lib/gen/connect.py`)

- `conncheck.py [out.json]` samples every ground-level OSM walk every 0.5 m and lists the loose ends: drawn paving that stops
  while the way goes on 3 m or more over nothing (no paving of the five modules, no carriageway, no lot floor, no stair, no
  building = entrance). Ends running into a hand-built module's area or the creek corridor are listed apart.
  `CONN_DATA=<folder of module.js copies>` counts a backup.
- `connect.py` draws the gaps: a paved OSM walk (footway, sidewalk, pedestrian, cycleway, a path with a paved surface tag)
  over nothing for 1.5-60 m between two drawn ends (30 m from one end) gets its OSM line buffered to its width (tag, else 2 m;
  pedestrian 4, cycleway 2.5) in its surface material; a crossing that stops short of the kerb gets a 2.5 m concrete kerb
  ramp (<= 10 m). Never in a building, the carriageway, a road island, a lot, a hand-built module's area or the creek
  corridor. The new paving is cut out of the lawn and bed layers.
- grounds also claims corridors through hand-built modules' areas where those modules do not draw the OSM walk
  (`grounds/opus/gen/manual.json` "claim"; Alain's marks a/b/c of Dec 6).

## Pipeline order

`grounds`: feats -> items -> vector -> export; the others: their `make.py`. Then, for all five:
`cd lib/gen && python connect.py && python roadsplit.py && python conncheck.py`. Both post-passes are idempotent.
Re-bake life heights after (`python life/opus/gen/bake.py -f`).
