# Contributing to the virtual UC Berkeley

The map is [`playground/berkeley.html`](../berkeley.html), built with plain Three.js. There is no build step:
edit the JS files and reload the page.

The base campus is a set of baked GLB files in `output/`: terrain, paths and stairs, generic block buildings, props
(benches and lamps) and trees. The pipeline that made them is not in this repo, so they can't be regenerated.
Everything gets better through **landmark modules**. Each module removes ("carves") the old geometry inside an area
and builds an accurate hand-made model in its place.

## How to contribute

1. **Say which building you're taking** before you start (open an issue or send a message), so two people don't build
   the same one. Already done or in progress: Doe, Campanile, Physics North/South and Birge, Bancroft, Main Stacks,
   South Hall, Wheeler, Sproul, Hearst Mining, Etcheverry, VLSB, California Hall, Durant, Stephens, Gilman, Hearst Gym,
   Dwinelle, Social Sciences, Evans and Cory.
2. Fork `fauquexa/fauquexa.github.io` and make a branch.
3. Work in your own folder, `playground/berkeley/landmarks/<id>/`, and register it in `app.js` (see below).
4. Open a pull request: **one building per pull request.** Nothing goes live until it's merged.

## Running it locally

Modules load over HTTP, so opening the file directly won't work. From the repo root:

```
python -m http.server 8765
```

Then open <http://localhost:8765/playground/berkeley.html>. Hard-reload (Ctrl+Shift+R) after each edit, or change the
`?v=` on your module's URL, because browsers cache modules hard.

## Coordinates

Units are local metres: x points east, y up, z **south**. The origin is lat 37.87206, lon -122.25782.

```
x =  (lon + 122.25782) * 111320 * cos(37.87206°)
z = -(lat - 37.87206) * 110574
```

The ground sits at y = elevation − 50 m, so about 40 to 70 on central campus. Some rough positions: Campanile (-1, 0),
Doe (-147, -14), Birge (50, -17), Evans (-2, -174), Dwinelle (-250, 150).

## A landmark module

`landmarks/<id>/model.js` exports:

```js
export const footprint = [[x, z], ...];            // old geometry inside this polygon is removed...
export const carveLayers = ['zone', 'props'];      // ...from these layers ('zone' = block buildings, 'props', 'site' = paths/stairs)
export const carveAboveY = 47.0;                   // ...above this height (default: ground at footprint[0] + 0.4 m)
export const carveRegions = [{ poly: [[x, z], ...], aboveY: 45.2, layers: ['zone'] }];  // optional extra areas
export function clearTrees(treesRoot) { ... }      // optional: hide old trees that clip into your building
export async function build(THREE, ctx) { ...; return group; }
```

Carving removes every triangle whose centre lies inside the polygon and above the height. It runs before any model is
built.

`ctx` gives you:
* `sampleGround(x, z)` → ground y, after carving;
* `ll2xz` and `xz2ll` for converting coordinates;
* `texPair(name)` for the shared photo textures in `textures/` (asphalt, red_brick, terracotta_tile,
  brutalist_concrete, cream_stucco, …);
* `time`, which is `'day'`, `'dusk'` or `'night'`.

`build` runs once per lighting phase. It must be deterministic and take under about 1 s.

Shared helpers live in `landmarks/doe/lib.js` (Batcher, instanced, boxUV, planarPoly, lathe, columns, balusters, lamp
posts, benches) and `landmarks/doe/tex.js` (canvas textures, env maps). Import them freely, but **don't change their
existing exports**: other modules depend on them. Put new helpers in your own folder.

Register your module in the `LANDMARKS` list in `app.js`, among the other buildings, before `grounds`. `creek` must stay
last.

```js
{ id: 'mybuilding', url: './landmarks/mybuilding/model.js' },
```

Good models to copy conventions from: `landmarks/doe/model.js` (the benchmark), `landmarks/wheeler/model.js` and
`landmarks/southhall/model.js`.

## The quality bar

The point is accuracy. Work from references, not memory: OSM outlines and `building:levels`, NRHP nomination forms,
Wikimedia Commons photos, campus pages and aerial imagery. Get the footprint and wings, the storey heights, the roof,
the window rhythm, the cornice and base, and the **real entrances with their step counts** right.

Alain notices the details, so check these before opening a pull request:

* **Seated, not plopped.** The base or plinth runs down into the terrain, to `sampleGround(x, z) - 0.5` along the
  perimeter: no gap on a slope, no floating corner.
* **Stairs and stoops** sit at the real doors and land on the ground or walk in front of them.
* **No trees through walls.** Test every old tree (trunk position and crown radius) against your walls with a script,
  and hide the clipping ones in `clearTrees`. `trees.glb` is 9 merged meshes; split them by connected component, as
  `landmarks/trees/model.js` does.
  The removals are baked into `output/trees.glb` offline (`output/gen/bake_trees.py`, stamped per module and `?v=`), so the
  map skips the modules named in the stamp. If you change a module's `clearTrees`/`KILL` list (or a helper it imports),
  bump its `?v=` in `LANDMARKS` (a module without `?v=` is never skipped by a stamp that expects one) and ask for the
  trees to be re-baked; until then the changed module simply runs at load as before.
* **No z-fighting.** Coplanar faces flicker. Offset trims and decals by at least 2 cm (see `landmarks/trees/zbias.js`).
* **Nothing of the old block pokes through.** Check after carving.
* **Don't overlap other modules.** Your footprint and carve regions must not cut into a finished building.
* **Paths and lawns belong to the `grounds` module.** Build only your own stoops, landings, light wells and the beds
  hugging your walls.
* **Budget:** under about 150k triangles. Instance repeated things like windows and balusters, and merge by material.
* **Night:** lit windows through an emissive texture, as in Doe and Wheeler. At most 4 lights.
* **Textures:** procedural (canvas) or the shared `textures/` set. Never use downloaded photos as textures.

## What not to commit

Keep reference photos, scratch renders and notes in `landmarks/<id>/opus/`, and **don't commit that folder**: reference
photos are other people's copyright. Add `playground/berkeley/landmarks/*/opus/` to your clone's `.git/info/exclude`.

## The pull request

Include:
* screenshots (one daytime view matching a reference photo, one oblique aerial, one night view);
* the triangle count and build time;
* the tree-clip count (it must be 0);
* the references you used;
* anything that still differs from the real building.
