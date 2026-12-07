# Z-fighting fix for the baked building zones (`zfix.py`)

The generated campus buildings (`../zones/zone_*.glb`) had many faces lying in, or within a few cm of, the plane of
another face: windows and frames on walls, frames on glass, two building shells of different materials on top of each
other, doubled shells of one material. The depth buffer can't tell those apart, so they flickered. `zfix.py` rewrites the
GLBs in place so that in every overlap one surface is clearly in front, and the one in front is the right one.

## Running it

```
cd playground/berkeley/output
python gen/zfix.py --check                 # report only (all zones, or name files)
python gen/zfix.py                         # fix every zone in place (run once per file; it's idempotent:
                                           #   a second run finds almost nothing left to do)
python gen/zfix.py --stats                 # compare each zone with its committed version (git HEAD)
```

It needs numpy, scipy and shapely, takes 4-14 s per zone and about 1 GB of RAM for the largest zone (run the zones one
per process when memory is short: `for f in zones/zone_*.glb; do python gen/zfix.py $f; done`). To redo it from the
originals: `git checkout -- playground/berkeley/output/zones` first.

## Method

1. **Planes.** Each triangle's plane is computed in float64. Triangles are grouped by facing direction (unit normals
   within about 0.7 deg, chained) and plane offset (chained in steps of up to 15 cm). Only same-facing faces are compared:
   every zone material is single-sided and app.js draws them `FrontSide`, so faces back to back never fight.
2. **Overlaps.** Inside a group, triangles whose 2D boxes overlap are clipped against each other exactly
   (Sutherland-Hodgman). A pair counts when the shared area is real (over 1 cm^2 and not a sliver along a shared edge)
   and the two surfaces are less than 3 cm apart everywhere on it ("close"). Pairs 3-15 cm apart are kept too: they say
   what is in front of what, so that pushing a face out never takes it through something that was in front of it.
   Pairs whose surfaces cross at a shallow angle are left alone (no offset can fix an intersection).
3. **Same material, same texel.** When both faces are the same material and show the same texture coordinates at the
   shared area (UVs compared at the centre and corners of the overlap, to 1 cm), they give identical pixels: there is
   nothing to see flicker. These are left in place, except:
4. **Redundant faces.** A triangle covered by the union of other live coplanar triangles of its material (exact
   duplicates, doubled shells, a patch inside a bigger face) is deleted. Smallest first, and each one only against
   triangles still alive, so the union of what is drawn never shrinks: no holes. Degenerate triangles are dropped too.
5. **Winners.** Live triangles are joined into faces (edge-connected, same material, same plane within 5 mm); a face
   always moves as one piece. For each overlapping pair of faces the winner is decided by material role:
   lamp glow > metal/frame/trim (bronze, steel, metal, gold, cal blue) and foliage on walls > glass > walls, roofs and
   ground (stone, concrete, stucco, brick, wood, shingle, roof materials, paving, turf, water); within a role the smaller
   face wins; a fixed order breaks ties. Close pairs follow that rule; for pairs 3-15 cm apart, whichever is in front now
   stays in front.
6. **Push.** Each winner is moved out along its own normal so that it ends at least **STEP = 2 cm** in front of every
   face it beats, on all of the shared area (longest path through the "beats" graph, bottom layer first: a frame on
   glass on a wall ends 4 cm out). Vertices shared with something that does not move are duplicated, so nothing else
   moves. Where the constraints form a cycle (tilted or stepped surfaces), a face that waits only on priority constraints
   is released first, so that what is in front now stays in front; those few pairs are listed as unresolved below.
   Pushes: median 2 cm, 99 % under 9 cm, largest 18 cm (zone 8, one stacked detail).
7. **Write.** Each primitive is rebuilt with only the vertices it uses (attributes POSITION and TEXCOORD_0 carried over
   unchanged except for the moved positions), and written back with the same nodes, meshes, materials, accessor and
   bufferView layout, index type and accessor min/max.

Why 2 cm: the 24-bit depth buffer separates surfaces about z^2 / (near x 16.7 M) apart at distance z. With app.js's new
near plane (2 % of the camera's distance from the scene, at least 0.5 m) 2 cm is resolved to beyond 400 m at the closest
orbit and to several km from a normal overview; in walk mode (near 0.16 m) to about 230 m.

## Results (2026-12-06)

"Fighting" = close pairs (under 3 cm) that are not same-material/same-texel twins, before; and pairs still closer than
1.8 cm (STEP minus float noise) after. The centroid test is the one used to measure the problem in the browser (centroid
of one triangle inside the other, same plane within 3 cm); after the fix, what it still finds is same-material
same-texel twins (identical pixels).

| zone | triangles | fighting pairs before (tris) | after | centroid-test tris before | after, of which fighting | size MB |
|---|---|---|---|---|---|---|
| 01 west crescent | 89,894 -> 89,065 | 15,526 (5,419) | 10 | 8,334 | 6,952, 0 | 5.64 -> 5.59 |
| 02 southwest arts/rec | 129,175 -> 128,769 | 4,214 (3,627) | 1 | 4,651 | 4,206, 0 | 7.33 -> 7.36 |
| 03 historic core | 213,307 -> 212,528 | 3,777 (3,419) | 2 | 3,586 | 2,740, 0 | 14.18 -> 14.15 |
| 04 north engineering | 81,073 -> 80,679 | 8,449 (3,994) | 61 | 7,160 | 6,453, 9 | 4.48 -> 4.48 |
| 05 central sciences | 84,523 -> 83,971 | 2,022 (1,847) | 0 | 2,435 | 1,490, 0 | 5.52 -> 5.49 |
| 06 faculty glade south | 91,902 -> 90,896 | 1,724 (1,753) | 3 | 18,177 | 16,809, 0 | 5.75 -> 5.70 |
| 07 east haas/greek | 74,955 -> 74,554 | 1,723 (1,489) | 4 | 6,484 | 6,211, 2 | 4.02 -> 4.02 |
| 08 stadium southeast | 94,885 -> 94,300 | 885 (1,096) | 4 | 3,122 | 2,572, 0 | 6.33 -> 6.29 |
| 09 northwest ag/biosci | 92,454 -> 91,588 | 4,191 (3,448) | 0 | 4,042 | 2,906, 0 | 6.07 -> 6.03 |
| 10 northside soda/cory | 85,777 -> 84,873 | 5,541 (4,354) | 2 | 8,681 | 7,034, 0 | 5.62 -> 5.58 |
| **total** | 1,037,945 -> 1,031,223 | **48,052 (30,446)** | **87** | 66,672 | 57,373, 11 | 64.94 -> 64.69 |

Over all zones: 6,402 redundant same-material triangles deleted, 320 degenerate ones dropped, 17,814 faces (31,424
triangles) pushed. File sizes change by -0.9 % to +0.4 %.

What is left (87 pairs): faces caught in a cycle of constraints (a face that must beat one surface by material role
while staying behind another, on slightly tilted or stepped facades), 61 of them on one building in zone 4 around
(-70 .. -72, 63 .. 80, -259 .. -270): light_concrete vs precast_warm 1 cm apart. Not counted as fighting: about
198,000 close same-material same-texel twin pairs (mullion crossings, doubled shells with the same mapping), which draw
identical pixels.

## Verification

* Every rewritten zone re-parses and re-analyses with `--check` (numbers above), loads in the lab and in the live map
  (`berkeley.html`, ready in about 14 s in headless Chrome, no errors) and looks the same apart from the flicker: same-camera
  before/after renders differ only where a fighting pair was (window frames and mullions now drawn whole over the
  spandrels, striped "hatched" windows on the zone buildings behind Evans now clean).
* The originals are in git (HEAD); no other backup is kept.

## Hand-built landmarks (not touched by zfix.py)

The landmark modules were checked in the browser with the same overlap test (world space, instances expanded), skipping
same-material untextured or same-texel pairs, pairs a polygon offset already decides, and hidden ones (the point just in
front of the face is enclosed by the model and terrain). The fix there is the codebase's own convention,
`landmarks/trees/zbias.js` (a polygon offset in depth units on the surface that must win), added to sproul, stephens,
socsci, vlsb, wheeler, etcheverry, southhall, cory, mining, creek, evans, dwinelle and calhall, and extended in physics,
hearstgym and bancroft. The ground modules (grounds*, roads, streets, tidyground, landmarks/lib) were left alone.
