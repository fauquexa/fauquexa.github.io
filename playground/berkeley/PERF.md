# UC Berkeley 3D: performance plan

Status: **plan only**. Nothing below is implemented yet except the benchmark (`perf/`). No source file was changed by the
planner; the earlier uncommitted fixes in app.js (texture warm-up, sliced tree clearing, per-mesh BVH yield, shadow in
the first frame) stay.

Goals: no frame over 33 ms and no long task over 50 ms once the map is shown; 60 fps in orbit and walk, day and night;
much faster load; renders identical or better.

## Baseline (2026-12-06, `perf/baseline/capped.json`, renders in `perf/baseline/shots/`)

Headless Chrome, real GPU (Intel Arc 130V), 1600x900, vsync on. One first load and one repeat load. The machine was in
use by Alain and other agents, so treat these as "busy laptop" numbers; re-measure before and after each item.

Load (first visit; ms after navigation):

| mark | ms | step cost |
|---|---|---|
| terrain and roads in | 3,028 | download + parse + `unstretchBaked` |
| scripts in and roads carved | 3,963 | 935 (site carve) |
| landmarks built | 9,617 | **5,600** (33 `build()` calls) |
| zones in and carved | 9,968 | 177 carve |
| shaders compiled | 12,667 | **2,700** |
| first frame drawn = map shown | 16,079 | **3,400** (uploads + shadow pass) |
| collision indexes built | 17,971 | 712 work, **one 671 ms task** |
| trees cleared / everything in | 25,798 | 1,846 work, slowest slice 358 ms |
| 703 textures warmed | 39,647 | 13.8 s of idle slices |
| dusk and night models ready | **109,099** | 70 s; tasks of 1,138 / 1,151 / 842 / 605 / 540 / 534 ms |

- Transfer on first visit: **137.8 MB**, 198 requests (zones 65 MB, trees 39.5 MB, site 13.8 MB).
- Between "map shown" and "ready" (93 s, slow orbit): median frame 33 ms, p99 208 ms, max 1,200 ms, 153 long tasks.

Steady state after everything is ready (frame ms; adaptive pixel ratio had already dropped to its floor, 0.6):

| path | median | p99 | max | draw calls | triangles |
|---|---|---|---|---|---|
| orbit, core | 33.3 | 50.1 | 50 | 837 | 3.54 M |
| orbit, overview | 50.0 | 83.4 | 133 | 1,240 | 4.19 M |
| walk Sproul, turning | 16.7 | 83.4 | 750 | 1,065 | 3.81 M |
| walk Sproul, forward | **66.5** | 83.4 | 400 | 1,059 | 3.79 M |
| walk Glade, turning | 16.7 | 50.0 | 67 | 741 | 3.39 M |
| walk Glade, running | 33.4 | 83.3 | 83 | 337 | 2.02 M |
| switch to night | 33.4 | 216 | **617** | 841 | 3.54 M |
| orbit, core, night | 49.9 | 66.8 | 83 | 841 | 3.54 M |

- Memory: **1,795 textures**, 2,494 geometries, 74 programs.
- Walking forward has a 50-70 ms long task on almost every frame; standing and turning does not. So it is main-thread
  work in the walk step (ground and wall raycasts, or LIFE near the camera), not the GPU.
- The baked GLBs hold only 1.9 M triangles in all (zones 1.03 M, trees 0.55 M, site 0.21 M, props 0.19 M). The other
  ~2 M triangles on screen come from the hand-built landmarks.
- GLB facts: zones are 31-41 meshes each (one per material, the same ~40 material names in every zone), POSITION + UV
  only (no normals, so GLTFLoader renders them flat-shaded), uint32 indices. trees.glb is 9 meshes (one per material,
  each spanning the whole campus, so never culled), 1.65 M unwelded vertices.

## Benchmark recipe

```
cd playground/berkeley/perf
python bench.py OUT.json                       # first load + all camera paths (about 4 min)
python bench.py OUT.json --repeat              # also a second load in the same profile
python bench.py OUT.json --shots DIR           # also save the 6 parity views of views.json as PNG
python bench.py OUT.json --uncapped            # no vsync: frame times show real cost, not multiples of 16.7 ms
```

- Needs only Python (stdlib) and the local server on port 8765. It starts ONE headless Chrome with its own temp profile,
  kills it and deletes the profile at the end, and refuses to run with under 3 GB free on C:. Never run two at once.
- `inject.js` is injected before the page scripts. It records the `[load]` console marks, long tasks
  (PerformanceObserver), every rAF delta from "map shown" on, and `renderer.info` after each path. Paths: slow orbit
  during loading, orbit core, orbit overview, walk Sproul (turn, forward), walk Glade (turn, run), night switch, orbit
  and walk at night, switch back to day.
- Output per path: `n, med, p95, p99, max, over33, over50, lt` (long tasks inside the path) and `info`.
- Parity: compare `DIR/*.png` with `perf/baseline/shots/*.png` side by side (the baseline shots were taken at pixel
  ratio 0.6, so they are soft; retake a baseline on a quiet machine before judging fine detail).
- Run each measurement 2-3 times and quote the median and the worst.
- When the gameplay agent's player and driving code lands, add a path for it in `inject.js` (`P.run`).

## Ownership boundaries (for every item)

- Off-limits: `life/`, `player/`, the walk-mode parts of app.js (`setWalkMode`, `stepWalk`, mouse-look and walk key
  handlers, walk camera, LIFE hooks), and the ground modules (`landmarks/grounds*`, `landmarks/lib/`, `miningcircle/`,
  `tidyground/`).
- app.js is edited concurrently by the gameplay agent: re-read it right before each edit and keep edits local.
- Keep these names and signatures: `sampleGroundY`, `sampleTerrainOnlyY`, `getNearbyZones`, `zoneBoxes`, `buildBVH`,
  `buildDeferredBVH`, and the order of calls in `animate`.
- Bump the module's `?v=` in LANDMARKS when a module changes, the app.js tag in berkeley.html (now lm45), and
  `ASSET_VER` (now 'zf1') when a GLB changes. No git add/commit/push. Don't restyle anything.
- No downloads without Alain's OK (this blocks items 11 and 12).

## Items, ranked by impact per effort

### 1. Background work only while the visitor is idle (app.js)
- **Goal:** no frame over 33 ms while moving, from "map shown" on. Baseline: 153 long tasks in that phase, up to 1.2 s.
- **Touch:** app.js: `idle()`, `buildDeferredBVH`, the tree-clearing loop in `init`, `warmDayScene`,
  `prebuildLandmarkVariants`.
- **Approach:**
  - Add `userBusyUntil`, set to `now + 1500` on pointerdown/move-while-down, wheel, keydown, touch, and every frame
    while `keys.size`, `flyAnim`, cinema or walk movement is active, or the camera moved since the last frame.
  - Replace `idle()` with `quiet()`: resolves in a `requestIdleCallback` only when `now > userBusyUntil`; otherwise
    re-checks every 250 ms. All background jobs await `quiet()` between units.
  - Jobs that cannot be sliced (a dusk/night `build()` takes up to 1.1 s) then run only while the view is still.
  - If the slider reaches dusk/night before the prebuild is done, `showLandmarkPhase` already builds on demand: show
    the toast "Lighting the lamps…" for that case.
- **Pitfalls:** the collision BVH and LIFE start wait on these jobs; give `buildDeferredBVH` a 6 ms time budget per
  slice instead of full idle-gating so walking works within a few seconds (see item 4). Don't gate anything that runs
  behind the loading screen.
- **Verify:** bench `loading` segment: `over33` under 1 % of frames, no entry over 50 in `lt` while the orbit runs.
  (The bench orbits continuously, so with this item the background jobs should simply not run during it; add a 20 s
  still pause to the bench and check the jobs finish there.)

### 2. `uploadToGPU` draws the whole scene for every variant (app.js)
- **Goal:** cut the 70 s dusk/night prebuild. `uploadToGPU(obj)` in `prebuildLandmarkVariants` renders the full scene
  (840 calls, 3.5 M triangles) into the 1-px viewport, 66 times.
- **Approach:** hide every other top-level non-light child while drawing `obj`, exactly as `warmDayScene` does for
  layers (lights stay, so programs don't change). Move that hide/restore into `uploadToGPU` itself.
- **Verify:** "dusk and night models ready" minus "textures warmed" drops from 70 s to under 30 s; night switch still
  shows no first-draw stall.

### 3. Share texture images across modules and phases (app.js, then module tex.js files)
- **Goal:** 1,795 textures in memory, 703 in the day scene, 13.8 s of warm-up. Target under 700 in memory.
- **3a, app.js `texPairSync`:** it makes two new `Texture`s and two image decodes per call (35 call sites x 3 phases).
  Cache one base texture per name; return `base.clone()` per call (modules set `.repeat`/`.wrapS` on what they get, so
  they must not share the object). Clones share `source`, and r170 uploads one GPU texture per source + sampler
  settings.
  - Pitfall: a clone made before the image has loaded has `version` 0 and never uploads. Keep the clones per name and
    set `needsUpdate = true` on each of them in the loader's onLoad.
- **3b, per-module `tex.js`** (bancroft, calhall, campanile, cory, creek, doe, durant, dwinelle, esplanade, etcheverry,
  evans, gilman, hearstgym, mining, physics/ptex.js, roads, socsci, southhall, sproul, stacks, stephens, vlsb, wheeler):
  each `build()` redraws all its canvas textures for day, dusk and night. Memoize `canvasTex` results in a module-level
  `Map` keyed by function name + arguments, for the functions whose pixels don't depend on the phase. Return a
  `.clone()` only where the caller changes `repeat`/`offset` differently per use.
  - Pitfall: `doe/tex.js` exports are shared by other modules: keep every export's signature. Creek animates
    `offset` on two textures (`wn`, `ft`): those must stay unshared or shared deliberately.
- **Verify:** `info.tex` in the bench; warm-up time; parity shots day and night.

### 4. Collision BVH without a long task (app.js)
- **Goal:** one mesh costs 671 ms in `computeBoundsTree` right after the map shows. Target: no slice over 12 ms.
- **Approach (no new dependency):** in `buildDeferredBVH`, log each mesh over 30 ms to find it (expect a 400 k-triangle
  landmark batch). For meshes over ~20 k triangles build collision proxies: several `BufferGeometry`s that share the
  mesh's attributes and each own a copy of 20 k triangles of the index; `computeBoundsTree()` each (about 5 ms); wrap
  them in `Mesh`es with the source's `matrixWorld` (`matrixAutoUpdate = false`), kept in a group that is not in the
  scene; make `zoneBoxes[i].group` point at a group holding the proxies plus the small meshes' own geometry.
- **Pitfalls:**
  - A BVH build reorders `geometry.index` in place. On the proxies that is their own copy; never build on a geometry
    whose index is replaced later (`carveAll`, `clearTrees` and creek's terrain cut call `setIndex`, which drops or
    stales `boundsTree`). Check terrain after creek builds: if `layers.terrain` has lost its `boundsTree`, every ground
    sample scans 127 k triangles; rebuild it once after the landmark loop.
  - `sampleGroundY` tests `h.object.parent === layers.terrain`; terrain and site are not proxied, so it holds.
  - `tryHorizontalMove` uses `h.object.matrixWorld`: proxies must carry it.
  - `InstancedMesh`: leave as is (BVH on the shared geometry).
- **Alternative, needs Alain's OK to vendor three-mesh-bvh 0.8.3:** `GenerateMeshBVHWorker`. Then also point the
  import map at the vendored copy.
- **Verify:** no long task between "map shown" and "collision indexes built"; walking into walls and up stairs at
  Sproul and Doe still works; mention the change in this file for the gameplay agent.

### 5. Find the per-frame 50-70 ms task when walking forward (measure in app.js; fix may belong to the gameplay agent)
- **Goal:** walk forward at Sproul: median 66 ms, a long task every frame; turning in place: 16.7 ms.
- **Approach:** behind `?perf=1`, time per frame `stepWalk`, `life.update`, `renderer.render` and log the averages
  every 2 s as `[perf] ...` (bench.py captures `[perf]` lines). Suspects, in order: raycasts against meshes without a
  BVH (item 4 pitfalls; landmark day models added to `zoneBoxes` before their BVH exists), `intersectObjects` returning
  every hit instead of the first (`raycaster.firstHitOnly = true` is safe for the down ray only if the first hit is
  taken; the code scans hits for a walkable normal, so keep all hits there and use it for wall rays only after
  checking), LIFE spawning near the camera.
- **Verify:** `walk_sproul_fwd` median 16.7 ms, no `lt` entries. Hand the finding to the gameplay agent if the fix is
  inside `stepWalk`/`life/`.

### 6. Freeze matrices of static content (app.js)
- **Goal:** less CPU per frame. Three recomposes the matrix of every object each frame, including the hidden dusk and
  night variants (3x the landmark objects).
- **Approach:** after a layer or variant is added and `updateMatrixWorld(true)` has run, set `matrixAutoUpdate = false`
  on every object under terrain, site, zones, props, trees and each landmark variant.
- **Pitfalls:** skip objects that move: the Campanile clock hands (`setHands` every 5 s in campanile/model.js) and
  anything a module rotates or moves after build (grep `setInterval`, `onBeforeRender`, `.rotation`); simplest is a
  module opt-out `obj.userData.dynamic = true` set in campanile for the hands, or call `updateMatrix()` there. Lamp
  placeholders are read with `getWorldPosition`, which still works. Don't touch LIFE or player objects.
- **Verify:** `[perf]` render CPU time from item 5 before and after; clock hands still move; parity shots.

### 7. Pre-clear the trees offline (output/, perf/ script, small app.js hook)
- **Goal:** 1,846 ms of `clearTrees` work after the map shows (slices up to 358 ms), trees hidden meanwhile.
- **Approach:**
  - New `output/gen/bake_trees.py` (CDP, same launcher as bench.py): load the page with `?nobake=1`, wait for
    `__ALL_LOADED__()`, and for each mesh under `layers.trees` return a bitmask of the original triangles that
    survived (walk the original and the kept index together; `setIndex(keep)` preserves order). Python then rewrites
    `trees.glb` from the **original** file with those triangles and their now-unused vertices dropped, same layout
    (POSITION, TEXCOORD_0, uint32 index, same materials and node order), still in the baked z scale.
  - Write `output/trees_cleared.json`: `{ "modules": { "<id>": "<url with ?v>" } }` for every module that has
    `clearTrees`.
  - app.js: fetch that JSON with the manifest; in the clearing loop skip modules whose LANDMARKS url equals the stamp;
    run the others as today. Keep the original as `output/gen/trees_original.glb` (or document `git checkout`).
- **Pitfalls:** clearing is idempotent, so a stale bake is still correct for unchanged modules, but a module whose
  `clearTrees` changed without a `?v=` bump would be skipped: state the rule in CONTRIBUTING.md. Modules read raw
  positions of the tree meshes assuming identity transforms: keep that. Bump `ASSET_VER`.
- **Also here (bakedscale.js, mine):** `unstretchBaked` uses `getZ/setZ` per vertex; work on `p.array` directly (stride
  3; fall back to the accessor path for interleaved attributes). For trees, yield between meshes, and yield between
  the `computeVertexNormals()` calls of `upgradeMeshPBR` for stage-2 loads.
- **Verify:** "trees cleared" work under 50 ms; no long task between "trees parsed" and "everything in"; tree
  triangle count equals the runtime-cleared count; parity shots at Dwinelle, Durant, the esplanade.

### 8. Night switch stall (app.js)
- **Goal:** switching to night: one 617-700 ms frame even with everything prebuilt.
- **Approach:** `performance.mark` around `showLandmarkPhase`, `rebuildSkyEnvironment` and the shadow frame to find it.
  Likely fixes: toggle all variants in one synchronous pass (collect the awaited objects first, then flip
  `visible`), one `markShadows()` at the end instead of 33; check that nothing first-draws (item 2 must upload
  shadow-pass state too: run `uploadToGPU` once with `shadowMap.needsUpdate = true` for night variants).
- **Verify:** `night_switch` and `day_switch` max frame under 50 ms.

### 9. Fewer draw calls for the generic buildings (output/, app.js)
- **Goal:** 837-1,240 draw calls; the 10 zone files alone are 367 meshes using the same ~40 material names.
- **Approach:** first count calls per top-level layer (`renderer.info` with one layer visible at a time) and write the
  table here. Then, offline (`output/gen/merge_zones.py`), merge zone meshes per material name into 4 quadrant files
  (or one file), keeping POSITION/UV/index as is; at runtime share one material instance per name.
- **Pitfalls:** `carveAll`, `zoneBoxes`, `getNearbyZones` and the lab page work per zone group: keep a group per file
  and keep `manifest.zones` in step; run `zfix.py --check` on the result; indices must stay uint32.
- **Verify:** draw calls in `orbit_overview` down by 250+; frame time not worse in walk mode (less culling); parity.

### 10. Faster time to map shown (app.js, non-ground modules)
- **Goal:** 16.1 s. Target under 9 s on the same machine.
- **Approach, in order of yield:**
  - Per-module build times are already logged (`[landmark] <id> built in N ms`): list them, fix the top five non-ground
    modules (usual causes: per-call canvas redraws, see 3b; ground sampling in loops; unbatched geometry).
  - First frame 3.4 s: after 3a/3b fewer textures upload; measure again before doing more.
  - Bake the z scale into the GLBs offline so `unstretchBaked` is skipped (do it together with item 7 and 9; the
    manifest and `fixModuleBakedCoords` conversions stay).
  - Don't hold the first frame for `await Promise.all(texJobs)` of zones that are off screen (optional).
- **Verify:** `[load] map shown` mark, 3 runs.

### 11. Repeat visits: Service Worker (new `playground/berkeley-sw.js`, berkeley.html)
- **Goal:** near-instant repeat load. GitHub Pages revalidates every file after 10 minutes.
- **Approach:** cache-first for versioned URLs (`?v=` under `berkeley/output`, `berkeley/textures`, `berkeley/vendor`,
  `berkeley/landmarks`, `berkeley/life`), network-first for berkeley.html and app.js; delete old cache entries when a
  new `?v=` of the same path is stored. Register after "map shown".
- **Pitfalls:** scope must cover berkeley.html (file at `playground/`); three-mesh-bvh comes from a CDN (opaque
  response): leave it to the HTTP cache, or vendor it (needs Alain's OK to download). Unversioned landmark URLs
  (gilman, grounds2, statues, trees) must be network-first.
- **Verify:** `--repeat` run: `transferBytes` under 1 MB, "terrain and roads in" under 1.5 s.

### 12. Smaller downloads: meshopt (download approved 2026-12-06; waits for group B to finish with output/)
- **Measured 2026-12-06:** GitHub Pages already serves `.glb` gzipped (`Content-Encoding: gzip`): output/ is 120 MB raw but
  ~34 MB on the wire. Meshopt + gzip should bring it to ~12-15 MB, so this is worth ~2-3x, not ~8x.
- **Goal:** 137.8 MB first visit. Expected 15-25 MB with meshopt-compressed GLBs (`gltfpack -noq -cc`, decoder from
  three's addons vendored in `vendor/`, `loader.setMeshoptDecoder`).
- Without it, the only lossless savings are small (welding identical position+UV vertices in the zones, uint16
  indices). First check whether GitHub Pages already gzips `.glb` on the live site
  (`curl -sI -H "Accept-Encoding: gzip" <live url>`).
- **Tools (staged in the session scratchpad `dl_tools/`):** `meshopt_decoder/meshopt_decoder_v1.3.mjs` and
  `meshopt_encoder_v1.3.js` (meshoptimizer 1.3, from the GitHub tag), `three-mesh-bvh/package/src/workers/` (0.8.3, the
  version the import map loads). `gltfpack.exe` is **blocked by Windows Application Control** and there is no Node, so do
  not use it or try to get around the policy: encode with `meshopt_encoder_v1.3.js` (`encodeGltfBuffer`, plus
  `encodeFilterOct`/`encodeFilterQuat` if quantizing) in the one headless Chrome (CHROME_LOCK.md), with a Python script
  that rewrites each GLB's bufferViews to `EXT_meshopt_compression` (fallback buffer) and POSTs/receives bytes through a
  local http server. Vendor the decoder as `vendor/meshopt_decoder.module.js`; `loader.setMeshoptDecoder(MeshoptDecoder)`;
  bump `ASSET_VER`. Verify every GLB decodes to the same triangle count and bounds.

### Later, larger (not scheduled)
- LOD for landmark detail (balusters, capitals, window boxes are batched per building, so they can't be culled by
  distance today; needs a `detail` tag in the Batcher and a far variant).
- Split trees.glb into spatial chunks so walk mode culls most of the 0.55 M tree triangles (more draw calls in the
  overview; measure).
- Bake the landmark day models offline instead of building them at load (5.6 s of the load).
- Reuse geometry between day, dusk and night variants (materials only differ in most modules).

## Parallel groups

- **Group A, app.js (one implementer, in this order):** 2, 1, 3a, 4, 5, 6, 8, then the app.js hooks of 7 and 9 and 10.
- **Group B, output/ and bakedscale.js (one implementer):** 7 (script + GLB + JSON), then 9 (merge script). Hands the
  few app.js lines to group A.
- **Group C, module tex.js files (one implementer; can split per module):** 3b, then the module part of 10.
- **Group D, new files only:** 11 (plus one registration line in berkeley.html, handed to group A).
- A, B, C and D touch different files and can run at the same time. Benchmarks cannot: one Chrome at a time.

## Requests for other owners

- **Ground modules:** memoize canvas textures across phases as in 3b (grounds, grounds2, groundsw, groundsne, groundsse,
  lib/slab.js); report their build times per phase.
- **Gameplay agent:** item 5's finding if the cost is inside `stepWalk` or `life.update`; item 4 changes what
  `getNearbyZones` returns (same signature, groups of collision proxies).

## Implementation log, group B (2026-12-06): items 7, 9 and the offline part of 10

Done and checked in the real map (headless Chrome, real GPU). Group A's hooks already in app.js (`trees_cleared.json`,
`manifest.zones_merged`) match what was written; the things group A still has to do are in "Hand-off".

### What is on disk now
| file | before | after |
|---|---|---|
| `output/trees.glb` | 39,519,660 B, 548,754 tris, 1,646,262 verts | 37,976,404 B, 527,308 tris, 1,581,924 verts; z baked; stamp in scene extras |
| `output/trees_cleared.json` | n/a | `{ "modules": { "<id>": "<url as in LANDMARKS>" } }`, 12 modules |
| `output/terrain_clean.glb`, `site_features.glb`, `props.glb` | raw z | z baked and stamped, same size (+/- 60 B) |
| `output/zones/zone_01..10_*.glb` | 367 meshes | z baked and stamped (still there, no longer loaded) |
| `output/zones/zone_m_{nw,ne,sw,se}.glb` | n/a | 169 meshes in all, 1,031,215 tris, 64.5 MB (the 10 files were 62.9 MB), z baked |
| `output/manifest.json` | 10 zones | `zones` = the 4 merged entries (`id`, `name`, `glb`, `bounds_xz` in the map scale), `zones_merged: true`, old list kept as `zones_src` |
| `bakedscale.js` | per-vertex getZ/setZ | skips stamped files; typed-array loop for the rest; new `isBaked`, `unstretchBakedAsync` |
| `output/gen/` | zfix.py, ZFIX.md | + `glbio.py`, `bake_z.py`, `bake_trees.py`, `merge_zones.py`, `cdp.py`, `check_map.py`, `compare_runs.py` |

- **Stamp (item 10).** Every baked GLB has glTF `scenes[0].extras.zBaked = 1`; GLTFLoader puts it in `gltf.scene.userData`, and
  `unstretchBaked(root)` returns at once when it is set. The arithmetic is the one of bakedscale.js (float32 z -> double x
  `BAKED_Z` -> float32), so the vertices are bit-identical to what the runtime used to produce. An unstamped GLB is still
  rewritten at load, so nothing is ever scaled twice or missed. lab.html uses the same function and works unchanged.
  `manifest.buildings` and `bbox_xz` are still unstretched at runtime by `unstretchManifest`; the zone bounds in the manifest
  are already in the map scale (unstretchManifest does not touch `zones`), and `fixModuleBakedCoords` is unchanged.
- **Trees (item 7).** The 12 stamped modules (campanile, esplanade, stacks, calhall, durant, stephens, hearstgym, dwinelle,
  socsci, evans, cory, creek) are in `trees_cleared.json` and in the GLB (`gltf.scene.userData.cleared`, same map). `gilman` and
  `trees` have no `?v=` in LANDMARKS: their removals are baked in too, but they are left out of the stamp on purpose so they
  still run at load (idempotent, about 120 ms). They are the modules edited most; don't add `?v=` to them unless you re-bake.
- **Zones (item 9).** Triangles are split by centroid at x = 10 m and z = -35 m (west) / 55 m (east), about 258 k each; one mesh
  per material per quadrant (40-45 meshes per file), vertices not welded, windings and UVs unchanged, material definitions
  identical copies. The largest merged mesh is 70 k triangles (was 60 k); 15 meshes are over 20 k (were 8).
  `--cells 2` gives 91 meshes (-276 calls), `--cells 1` 48 (-319): fewer calls but less culling in walk mode; 4 was kept
  because it already submits 5-8 % more triangles in the walk views (table below). Measure before going coarser.

### Checks (check_map.py: the real app, 1600x900, everything loaded and the dusk/night prebuild finished)
- **Identical geometry.** Order-independent hash of every triangle (positions at 1 mm, UVs at 1e-4) per material, per layer:
  terrain, site, props, trees, zones are identical between the control run (original GLBs, runtime unstretch, runtime tree
  clearing) and the processed runs (baked, then baked + merged, then the final installed state): `GEOMETRY IDENTICAL`.
  Zones after the landmark carves: 851,677 triangles in both (367 meshes before, 169 after).
- **Trees.** The control run's final index of every tree mesh is the reference (`bake_trees.py --capture`); the baked file has
  exactly those triangles: tree_trunk 66,486 -> 64,376, foliage_bright 53,424 -> 51,300, foliage_oak 167,328 -> 162,278,
  bark_redwood 15,000 -> 14,592, foliage_redwood 131,250 -> 127,672, foliage_autumn 7,200 -> 7,200, bark_pale 24,402 ->
  22,554, foliage_eucalyptus 70,272 -> 69,984, foliage_london_plane 13,392 -> 7,352; 527,308 in all, equal to the runtime-cleared
  count, and the hash of the loaded layer equals the control's (the modules still run at load for gilman and trees, and remove nothing more).
- **Pixels.** Six views of `perf/views.json`, pixel ratio 1, compared with a run made on the original files on the same machine
  (`compare_runs.py`): 0.02-0.2 % of the pixels differ by more than 8/255 in the orbit, stadium and night views, 0.5-4 %
  in the two walk views; the differences are the player avatar's sway and drifting clouds (checked on the diff image),
  nothing on terrain, buildings or trees. Console errors: none.
- **Draw calls** (idle, all background jobs done; `renderer.info` of the frame):

| view | before | after | triangles before -> after |
|---|---|---|---|
| v1 core orbit | 830 | 744 | 3.56 M -> 3.75 M |
| v2 overview | 1,231 | 1,036 (-195) | 4.18 M -> 4.18 M |
| v3 stadium | 233 | 180 | 1.48 M -> 1.57 M |
| v4 Sproul walk | 1,073 | 952 | 3.77 M -> 3.95 M |
| v5 Glade walk | 810 | 755 | 3.58 M -> 3.85 M |
| v6 night | 791 | 709 | 3.27 M -> 3.46 M |

  The plan wanted -250 in the overview; 4 cells give -195 (`renderer.info.render.calls` counts the shadow pass too).
- **Load marks** (control, then final; one run each on a busy machine, group A's own changes were in app.js for both, so
  read them as indications): terrain and roads in 9.5 s -> 2.5 s; scripts in and roads carved 11.5 -> 3.5 s; trees cleared:
  1,127 ms of work (slowest 191 ms) -> 121 ms (slowest 66 ms, the unversioned `trees` module); everything in 44 s -> 25 s.
  The first-frame gap (35.6 -> 20.2 s) is mostly the quieter machine in the second run; the part that is group B's is the
  unstretch (gone) and the 1.0 s of tree clearing.

### Hand-off to group A (nothing else is needed from app.js)
1. **Deploy as one unit:** bump `ASSET_VER` to `'zf2'` AND `./bakedscale.js?v=1` -> `?v=2` in the app.js import (and the app.js
   tag in berkeley.html). The baked GLBs keep their names; an old cached bakedscale.js with a new GLB would scale z twice. (A
   visitor holding the old app.js from the last ten minutes before the deploy would see the baked files stretched wrongly once.)
2. The hooks already in app.js are correct as they stand: `trees_cleared.json` is read and compared with the LANDMARKS url;
   `manifest.zones_merged` is true, `manifest.zones[].id` starts with `zone_` (the zoneBoxes test) and the files are at
   `output/zones/<id>.glb`.
3. Optional: `unstretchBakedAsync(root)` exists for an unstamped big file; the `computeVertexNormals()` calls of
   `upgradeMeshPBR` on the 200-500 k-vertex foliage meshes (stage 2) are the next long tasks to yield between.
4. lab.html now loads up to four quadrant files instead of the nearby zones (it picks files by `bounds_xz` distance); it works,
   it is just heavier. `merge_zones.py --uninstall` puts the manifest back.

### Regenerating (all in `playground/berkeley/output`, Python + numpy; Chrome only for the tree capture)
```
python gen/bake_z.py                         # terrain, site, props, zones in place (idempotent; --check lists the stamps)
python gen/merge_zones.py --install          # zone_m_*.glb into zones/, manifest.json switched; --cells 1|2|4, --uninstall
python gen/bake_trees.py --capture           # needs the chrome.lock and the server on :8765; loads the real map with the ORIGINAL
                                             # trees served in place of trees.glb and 404 for the json, dumps the final index of
                                             # every tree mesh, then rewrites trees.glb + trees_cleared.json (use --url id=url to
                                             # stamp another url); creates gen/_orig/ (delete it afterwards)
python gen/check_map.py OUT_DIR [--orig-all]  # the parity run; python gen/compare_runs.py CONTROL_DIR OUT_DIR
```
- **Re-bake the trees last,** after the landmark modules are final: the stamp only knows `?v=`. The working tree has uncommitted
  edits to durant, dwinelle and hearstgym; the bake used them as they were on disk at about 20:15. A module whose `clearTrees` or KILL
  list changed without a `?v=` bump would keep its old removals and miss the new ones (CONTRIBUTING.md says so now).
- **Originals.** trees: `git show 06fed3e:playground/berkeley/output/trees.glb` (the script extracts it by itself). terrain, site,
  props: `git show 06fed3e:...` then `bake_z.py`. Zones: the working copies of zone 01-07 were the zfix-ed versions (89,061 tris in
  zone 01) that were not in HEAD (HEAD still has the pre-zfix files, 89,065), and they were baked in place, so the chain is
  HEAD zones -> `gen/zfix.py` -> `gen/bake_z.py` -> `gen/merge_zones.py --install`.
- **Not in this task but worth knowing:** `zfix.py --check` on the z-baked zones reports 104 near-coplanar pairs (zone 02: 28, zone 04:
  49) against 35 in ZFIX.md, because zfix measured the unscaled geometry and the map has always shown the scaled one, so these
  pairs are in the live map today and unchanged by this work. Running `zfix.py` again on the baked zones, then
  `merge_zones.py --install`, would fix them (a visual change, so not done here).

## Implementation log, group A (2026-12-06): items 2, 1, 3a, 4, 6, 8 and the app.js hooks of 7, 9, 10, 12

All in `app.js` (tag lm53, `ASSET_VER` 'mc1', `bakedscale.js?v=2`), plus `perf/inject.js` (the loading segment is now: orbit 30 s, then
hold still until ready; new segments `loading_orbit`, `loading_still`), `perf/evalpage.py` (run a JS file in the loaded map) and
`vendor/three-mesh-bvh-workers/`. The machine was shared with other agents' Chromes, so single runs vary a lot (the runs between
i2 and i468 were up to 2x slower than the baseline across the board); `final1`, `final_nw` and `fin2` were on a quieter machine and are the ones
to compare. Raw JSON of every run is in the session scratchpad (`groupA/*.json`, not in the repo).

| item | what | measured |
|---|---|---|
| 2 | `uploadToGPU(obj)` hides every other visible top-level non-light child while it draws `obj` (and restores them); `warmDayScene` no longer hides layers itself | warm-up end to "dusk and night models ready": 70 s -> 54 s while the visitor orbits (run i2); "textures warmed" 13.8 s -> 3.8 s |
| 1 | `quiet()` replaces `idle()` in `warmDayScene`, `prebuildLandmarkVariants` (strict) and the tree-clearing loop (`quiet(3000)`: trees are hidden meanwhile, so at most 3 s of waiting per module). `userBusyUntil` is pushed 1.5 s ahead by pointerdown, wheel, keydown, touch, pointer-move-with-button, and by every frame where a key is held, a fly-to or cinema runs, or the camera pose changed (`noteMotion()` in `animate`, which also covers walk mode without touching it). Jobs that cannot be sliced (a dusk/night `build()`, up to 1.1 s) now run only while the view is still. `showLandmarkPhase` shows "Lighting the lamps..." if the slider reaches a phase that is not prebuilt yet | the prebuild does not run during the bench's 30 s orbit. Long tasks in the orbit phase after "map shown": baseline 153 in 93 s of orbit, up to 1,200 ms; now `loading_orbit` has 10-35 (mostly 50-150 ms: first-frame texture uploads and the stage-2 props parse), worst 620-720 ms (the props parse right after "collision indexes built", not a background job). In the still phase the long tasks are the dusk/night builds, as intended |
| 3a | `texPairSync` caches one base texture per file and returns clones (shared `source`; clones made before the image is in get version 0 and `needsUpdate` when it loads) | `info.memory.textures` 1,795 -> 1,242-1,253 (the rest are module canvas textures: item 3b) |
| 4 | collision BVH: meshes over 12 k triangles (`COLLIDER_TRIS`) get proxies; the mesh's own `raycast` is replaced by `proxiesRaycast`, which tests its proxy meshes and reports hits as the real mesh (`h.object` is the mesh, so `matrixWorld` and `parent === layers.terrain` checks are unchanged; `zoneBoxes`, `getNearbyZones`, `sampleGroundY`, `tryHorizontalMove` untouched). Preferred path: the vendored `GenerateMeshBVHWorker` builds each big mesh's BVH in a Web Worker on a copy of the index; fallback: sliced proxies of 12 k triangles (about 6 ms per slice); `?noworker=1` forces the fallback | main-thread BVH work after "map shown": 671 ms single task (712 ms total) -> 352 ms in units of at most 6 ms (worker), 881 ms with slowest unit 72 ms (fallback). 49 big meshes. Correctness: 480 random rays against 12 proxied meshes, proxies vs the brute-force original raycast: 0 mismatches in distance and object, 90-120x faster (`perf/evalpage.py` with `collcheck.js`). Walking at Sproul and Glade works in the bench |
| 6 | `freezeStatic(root)`: `updateMatrixWorld(true)`, then `matrixAutoUpdate = false` on everything under each loaded GLB group and each landmark variant, skipping `userData.dynamic` and objects that already opted out (the Campanile clock hands set their own `matrix` and `matrixWorldNeedsUpdate`, which still works under frozen parents) | not isolated; see the table below |
| 8 | `showLandmarkPhase` builds/awaits all variants first, then flips `visible` for all in one synchronous pass, one `markShadows()`, one `updateLampLights()` (`L.objs[phase]` holds the built objects) | night_switch max frame 617 ms -> 100-116 ms (one run 283 ms); day_switch max 50 ms |

### Before / after (baseline `perf/baseline/capped.json` vs `fin2.json`, same capped recipe; fin2 = all of group A plus group B's baked, merged and meshopt files)
| | baseline | after |
|---|---|---|
| terrain and roads in (ms) | 3,028 | 2,508 |
| landmarks built | 9,617 | 10,159 |
| map shown (first frame) | 16,079 | 18,417 (shaders took 5.2 s; busier machine) |
| collision indexes built, after shown | +1,892 (one 671 ms task) | +2,413 wall, 352 ms of main-thread work, no unit over 6 ms |
| everything in (trees) | 25,798 | 28,399 (tree clearing 1,846 ms -> 108 ms of work: group B's bake) |
| dusk and night models ready | 109,099 | 108,516 (it now waits for a still view: the orbit lasts 30 s, the build itself ~54 s) |
| transfer, first visit | 137.8 MB | 60.0 MB, 218 requests |
| orbit_core median / p99 / max | 33.3 / 50.1 / 50 | 16.7 / 33.6 / 66.7 |
| orbit_overview median / p99 | 50.0 / 83.4 | 16.7 / 33.4 (max 133) |
| walk_sproul_fwd median / p99 / max | 66.5 / 83.4 / 400 | 16.7 / 33.5 / 183.6 |
| walk_glade_run median / p99 | 33.4 / 83.3 | 16.7 / 33.5 (max 892 once, entering walk mode) |
| night_switch max | 617 | 283 (other runs 100-116) |
| orbit_core_night median | 49.9 | 16.7 |
| draw calls orbit_core / overview | 837 / 1,240 | 747 / 1,051 |
| textures in memory | 1,795 | 1,253 |

Long tasks after "map shown": baseline 153 (up to 1,200 ms) in 93 s of orbit; fin2: 35 in the 30 s orbit (worst 620 ms, the props parse), then 74 in the 80 s still phase (the dusk/night builds, up to 1,005 ms, by design).
Parity: `shots_i468` and `shots_fin2` against `perf/baseline/shots` (core, overview, Sproul, night): same render apart from other agents' content (people, player) and the camera.

### Hooks in app.js
- Item 7: `output/trees_cleared.json` is fetched with the manifest (404 = nothing baked); a module whose LANDMARKS url equals the stamp skips `clearTrees`. Active now (12 modules skipped). `gilman` and `trees` now have `?v=1` in LANDMARKS (they still run at load until the final bake stamps them).
- Item 9: `shareZoneMaterials()` (one material instance per name across zones) when `manifest.zones_merged`.
- Item 10: z-baked GLBs are skipped inside `unstretchBaked` (scene stamp); the manifest is fetched with `?v=${ASSET_VER}`; `bakedscale.js?v=2`.
- Item 12: `MeshoptDecoder` on the one GLTFLoader, `mcURL()` on the 5 kinds of GLB (`MESHOPT = true`; false = the plain files), `unweldMeshes(gltf.scene)` right after the parse and before `unstretchBaked`. The BVH work happens later in `buildDeferredBVH`, so it sees unwelded geometry.
- `vendor/three-mesh-bvh-workers/`: `GenerateMeshBVHWorker.js` (0.8.3, imports through the import map; `create()` builds the module worker from a Blob: the CDN library text with its `'three'` import rewritten to the vendored three, plus `generateMeshBVH.worker.body.js`), `utils/WorkerBase.js`, LICENSE. The earlier "BVH worker unavailable ... SyntaxError" was a literal newline inside that Blob string; fixed (`?v=2`). The worker is created and used in `fin2` (log line "built in a worker") and the page's console errors are empty.

### For the gameplay agent
`getNearbyZones` returns the same groups; big meshes now raycast through proxies (`mesh.userData.collProxies`, `mesh.raycast = proxiesRaycast`) and hits report `object` = the real mesh. Don't replace `geometry.index` of a zone or landmark mesh after the map has loaded: the proxy BVH holds its own copy.
Static objects have `matrixAutoUpdate = false`; to move something under a landmark or layer at run time, set `userData.dynamic = true` before it is added, or call `updateMatrix()` yourself.

## Implementation log, round 2, app.js (2026-12-07): items c, d, e, b

All in `app.js` (no other file). Measured on a machine that other agents' Chromes loaded 2-5x slower than in round 1 (up to 76 Chrome
processes; one bench run took 26 s just to get terrain in), so only the within-run marks below are comparable; whole-run before/after
bench numbers are not (raw JSON in the session scratchpad `r2/`).

### c. shader compile and texture upload overlapped with the builds
- `startWarm(obj, after)`: as each landmark day model lands (`buildLandmarkVariant`, phase day) and as each non-stage-2 GLB layer lands
  (`addGLB`, after its PBR maps are set so the program keys are final) an un-awaited `renderer.compileAsync(obj, camera, scene)` and a
  sliced `initTexture` (6 ms slices, `setTimeout(0)` between) start; the promises go into `warmJobs`. `init()` awaits them all, runs one
  `sliceInitTextures(scene)` for any image that arrived late, then the old `compileAsync(scene)` (now mostly a lookup).
- Order is right: light pool, sun light with shadows, sky environment (`updateSun(15.75)` at module start) and fog exist before any build.
- Marks: `warm-up jobs done (53 programs so far)`, `shaders compiled (54 programs)`, and `dusk and night models ready (83 programs)`.
- Result, same run: "textures on" to "shaders compiled" 3.3 s (before, bench) -> 0.2 s. Map shown, on a calmer run: 14.8 s (round-1 baseline
  16.1, a calm bench run today 17.5). "landmarks built" itself is not faster (it is now sharing the main thread with the texture slices).
  The first frame (shadow pass, uploads of what was not sent) is still 0.6-3 s: the 54 programs are compiled, the remaining cost is GPU upload.

### d. stage 2 without a long task
- `MeshoptDecoder.useWorkers(2)` (the vendored decoder supports it): props parse 36-300 ms, trees 120-780 ms, async.
- Props and trees go through `addGLBSliced`: unweld per mesh, normals per mesh (`upgradeMeshPBR(..., skipNormals)`), PBR, the model added
  hidden, `compileAsync`, `uploadToGPU(mesh)` for every mesh (a few per turn, 6 ms slices) and only then visible. `uploadToGPU` now accepts an
  object deeper in the scene (siblings along its chain hidden, hidden ancestors shown for the draw). Slowest single steps logged
  (`[load] 23 meshes ... slowest single steps`): unweld 1-10, normals 18-29, upload 2-40 ms.
- `carveAll(root, ops, yieldFn)`: with a `yieldFn` it is a promise and yields inside a mesh every 8 ms (generator); slowest single step
  447 ms -> 24-26 ms (the props carve). Sync callers are unchanged.
- Not fixed, not in app.js: right after "collision indexes built" there is still a ~1 s task (about 0.8 s later; probably the `life/life.js` import and the
  synchronous part of `startLife`), and one 0.6-0.9 s task between "map shown" and "collision indexes built" (not attributed; under load every
  frame is itself a 50-60 ms "long task", so the longtask list cannot separate them). Needs a CPU profile on a quiet machine.
- `quiet()` waits for `requestIdleCallback`, which rarely fires while frames are heavy: that is why the uploads do not use it (first try: 23
  props meshes took 12 s). The background dusk/night prebuild still does; it was 54 s round 1 and is slow under load.

### b. `ctx.tick()` for module builds
Every `build(THREE, ctx)` now gets `ctx.tick()`. Day builds (behind the loading screen): returns an already-resolved promise. Dusk/night builds:
resolves at once when under 8 ms since the last yield, else waits for `quiet()` (background prebuild) or one event-loop turn (while the visitor
is waiting for that phase, `demandPhase > 0`). Module owners: `await ctx.tick()` between sections of a long `build`
(`if (ctx.tick) await ctx.tick();` stays safe on old app.js).

### e. walk-mode entry
`setWalkMode(true)` itself takes 7-26 ms (player.activate). With the background jobs settled, entering walk mode compiles no program (74 before and
after) and the render calls cost 24-58 ms under load (max 93); in the bench the worst walk-entry frame was 267-300 ms in both versions on the loaded
machine (the 892 ms of round 1 did not reproduce). Entering right after load, while the texture warm-up and the dusk/night compiles still run,
gives a 550-1,250 ms frame: that is those jobs, not the player. No change made.

### Walk render cost (Sproul, forward), attribution (headless, `gl.finish` after each render, camera standing at Sproul)
CPU time of `renderer.render` (median, ms, loaded machine; the GPU is not the limit, `finish` adds nothing): everything 16-18; without landmarks 1.8
(761 of 957 draw calls); without zones 10; without trees 11.7; without terrain+site 12.1; without props 15.3. `shadowMap.needsUpdate` is set 0 times
while walking, so there is no shadow re-render. So it is CPU draw submission, about 18 us per call over 957 calls, dominated by the hand-built
landmark meshes (and the frame cadence of 50-66 ms in these runs is the shared GPU/CPU, not the render). The cheap parity-safe levers are all
"fewer calls": merge each landmark's static meshes by material offline, or distance-cull small landmark batches in walk mode. Neither done here.

### Parity
`pshots` of the six `views.json` views, before vs after on the same content: 0.01 % (core), 0.02 % (night), 0.06 % (overview), 0.46 % (Sproul walk),
3.8 % (Glade walk: people, player sway, clouds) of pixels differ by more than 8/255. BVH worker confirmed: "built in a worker", no console errors.

## Round 3 (2026-12-07): "the trees take super long to load" (app.js lm57, `treechunks.js`)
- **No code regression found.** Back-to-back local runs on a quiet machine, "landmarks built" / "map shown": 06fed3e 9.7 / 19.8 s (before round 2: shaders were one 5.8 s task), 50a902f 9.7 / 11.1 s, working tree 10.3 / 11.7 s. The 26-32 s on the live site was machine load (other agents' Chromes, 70-85 % CPU: the same build ran 2x slower in the same minute) plus live-only network effects: the live site on a quiet machine gave 13.4-17.6 s for "landmarks built" (the same build steps 1.5-2x slower while downloads and image decodes share the CPU). The live "pbr+freeze 633-2775 ms" for the trees was waiting for the 18 tree texture jpgs, which only started downloading once the trees were parsed, and the "upload 1242 ms" was one 20-50 MB mesh upload on a loaded GPU.
- Trees: `treechunks.js` splits the nine big tree meshes (triangles shuffled, each covering the whole campus) into 34 spatial chunks of about 20 k triangles at load, in 8 ms slices (longest stretch without a yield 20 ms); a triangle goes with its welded piece (same 1/40 m weld as `splitTrees`), so trees stay whole and every `clearTrees` sees the pieces it always saw: after all 16 unbaked clears, triangle counts and per-material position/uv hashes of the chunked and the `?nochunk=1` trees are identical. Chunks upload nearest first (a 20 k-triangle chunk is 2-30 ms, the old whole-mesh upload up to 1.2 s) and each shows as soon as it is uploaded; far chunks are frustum-culled. The tree texture jpgs start with the trees file; trees go before props; the trees no longer wait for the collision indexes (`allLoaded` still does). The unbaked clears run after the trees show (`quiet(1500)` each, logged as `clearTrees <id> <ms>`), so a clipping tree can be seen for a moment before it goes; `splitTrees` skips chunks outside its box.
- `?nochunk=1` keeps the nine original meshes (output/gen/check_map.py adds it when it dumps trees for `bake_trees.py --capture`: the dump reads one index per original mesh).
- Quiet-machine run, working tree before / after: map shown 10.9-11.2 / 10.0-12.1 s; trees visible (all) 17.3-20.1 (the old "trees cleared") / 12.8-15.8 s, the nearest chunks 1-2 s earlier; everything in 17.3-20.1 / 16.4-19.9 s. Long tasks after map shown: worst 465-652 ms (`treeclear`) / 385-433 ms (still `treeclear`, 375-555 ms, until it is baked in; then 100-200 ms: the first frame after map shown and the life start).
