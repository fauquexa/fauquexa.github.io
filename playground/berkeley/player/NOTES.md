# player: third-person walking and driving

Walk mode is a small open-world game: a character you steer relative to the camera, who can get into any car, van,
bus, accessibility cart or shared e-scooter of the LIFE module (moving or parked), or one of the parked cars in the
streets module's lots, and drive it. Everything is procedural: no downloaded models, sounds or textures.

## Files
| file | what |
|---|---|
| `player.js` | controller: fixed-step simulation, walking, enter/exit sequences, driving input, cameras, LIFE hooks, HUD/audio glue; the API app.js uses |
| `body.js` | **the body builder** (`buildBody(THREE, look)` -> skinned mesh + named bones). Swap this file for another art style; nothing else changes as long as the bone names and the rest pose stay (standing, facing +z, feet at y 0, arms down) |
| `anim.js` | procedural animation on those bone names: idle, walk, run, jump/fall/land, turn in place, sit, ride, door reach; all blended by weights |
| `vehicles.js` | vehicle specs (speeds, grip, suspension, camera), arcade physics step, and drawing (LIFE's own vehicle bodies and material + separately drawn wheels that steer and spin) |
| `collide.js` | static-world collision index: every non-instanced mesh of terrain, roads/paths, zones and the landmarks' day models (big meshes through the map's own collision proxies, so no tree is built twice) in a 24 m grid; rays walk three-mesh-bvh's packed node buffers directly (near child first, our own ray/box and ray/triangle tests, no allocations; `shapecast` only as a fallback) |
| `streets.js` | the streets module's parked cars: find the nearest, hide its instance in every lighting variant, hand it over as a LIFE-style car |
| `hud.js` | prompt, speedometer, heading-up radar (60 m), first-time hints; DOM touched only on change |
| `audio.js` | engine (petrol: 2 saws + sub square through a rev-following low-pass), electric hum, tyre squeal, thumps, door clicks on the map's AudioContext |

## Controls
On foot: `W A S D` move (camera-relative), `Shift` run, `Space` jump, mouse look (click to lock the pointer, or drag),
wheel = camera distance (1.4-9 m), `V` first person (with head-bob), `E` get in / ride (prompt shows when close), `M`
sound on/off, `F` back to orbit (the camera swings round to the 'Campanile & glade' view in 0.8 s, then it is yours).
Driving: `W` throttle, `S` brake then reverse, `A D` steer, `Space` handbrake (drift), `Shift` boost, `V` driver's view,
`E` get out (brakes to a stop first), mouse looks around (the chase camera swings back after 1.3 s).
The first time on foot and the first time in a vehicle a short controls card shows (remembered in localStorage).

## Design
* **Spawn**: switching to walk mode without a position (F, the "walk on campus" button) puts you on the lower plaza at
  the foot of Doe Library's curved north stairs (Doe frame u = 34.6, v = -25.3 -> world (-165.48, -76.29)), facing the
  doors (heading 0.284 rad), camera behind, looking slightly up so the facade fills the view. The "Walk: ..." presets
  keep their own positions.
* **Fixed step**: 60 Hz simulation (walking, driving, sequences), at most 6 steps a frame; the character, vehicle and
  camera pivot are interpolated between the last two steps, so motion is smooth at any frame rate. Cameras run per
  frame with frame-rate-independent exponential smoothing.
* **Walking**: the direction of travel follows the keys in the camera's frame (exponential 22/s, at most 14 rad/s;
  from a stand it is set at once), so with W alone the path is exactly the camera's heading (measured 0.000 deg; the
  debug stats `angCam` / `angKeys` / `angCamMax` give the angle of the last step to the camera forward / the keys).
  The body turns towards the direction of travel (13/s, at most 10 rad/s) and holds its speed back while it is still
  turned away (turn in place); an about-turn (> 130 deg) brakes first. Speed eases in and out (exponential 7/s, capped
  at 6.5 m/s^2 walking, 8 running, 9 braking: no jump to full speed). Walk 1.75 m/s, run 6.1 m/s; the walk/run blend
  (stride 0.74 -> 1.38 m, arm swing, knee lift, footstep sound, FOV 62 -> 66) follows the speed itself, not the Shift key; slopes and stairs slow you (up to 40 % uphill, 20 % down); steps up to 0.55 m are climbed, higher is a
  ledge; gravity 13.2 m/s^2 (a 0.58 m jump), coyote time and jump buffer 0.12 s; landing dips the knees. Walls: two
  rays along the move (knee, chest) remove the into-wall part (you slide), then rays at the waist push you out of
  anything closer than 0.3 m (six directions, three per step, alternating). Vehicles (LIFE's) push you out of their boxes. First person (V) strafes instead.
* **Camera**: over the right shoulder (0.42 m), mouse orbit with light smoothing (the camera turns only with the
  mouse, never with the body); the pivot follows the character on critically damped springs (18/s sideways, 11/s up
  and down for stairs), integrated exactly per frame, so 60, 120 and 144 Hz give the same motion; a ray from the head to the camera pulls it in instantly in front of walls and eases back
  out; never below the ground. FOV 62 (66 running, 70 first person).
* **Getting in**: within 1.4 m of a vehicle's box (1.1 m for a scooter) the prompt shows "E Get in / Ride".
  A moving LIFE vehicle is asked to stop (it brakes at <= 6 m/s^2), then taken: it leaves the simulation (LIFE stops
  drawing it, we draw the same body), its driver (and cart passengers) get out on their side and walk to the nearest
  walk, where they become ordinary walkers. You walk to the door (driver's side unless a wall is there; scooters: the
  nearer side; a knocked-over scooter is stood up meanwhile), then blend into the seat (0.7 s, 0.45 s scooter) while
  the camera eases into the chase view (1.1 s). Inside closed cars the body is hidden (opaque windows).
* **Driving** (arcade): bicycle-model yaw rate with steering that gets lighter with speed, lateral grip (the tail
  steps out with the handbrake: drift-lite, and a little at speed), slope gravity, rolling drag, cubic top-speed
  fall-off; suspension springs for pitch (squat/dive) and roll (lean out; a scooter banks into the turn by 0.35 x atan(lateral accel / g), capped at 9 deg and eased over 0.25 s, the rider leaning with it, feet on the deck). **E-scooter rider**: left foot forward, right foot behind and turned out, knees a little
  bent, trunk leaning 17 deg forward (more accelerating, less braking), shoulders and head turning with the bar. The stem
  and handlebar are drawn as their own piece and turn with the front wheel about the raked stem axis (vehicles.js
  `SCOOT`, `scooterGrip`). Both hands hold the grips by two-bone IK (player.js `handsOnBar`: shoulder > elbow > fist,
  elbow pushed out, down and back), solved every frame in the scooter's interpolated frame, so the hands follow steering,
  lean and pitch; `stats.gripL/R`, `gripMaxL/R` (fist centre) and `wristMaxL/R` (wrist joint) give the distance from the
  grip in cm. Crowd riders do the same in the vertex shader (people_toon.js `tRideArm`, trunk leaning 15 deg; they are
  drawn pitched with their scooter), heave on kerbs; ground at
  4 wheel contacts gives height, pitch and roll; a rise above the vehicle's step (0.42 m car, 0.22 m scooter) is a wall;
  walls: 6 rays a step at bumper and window height (the end you drive towards every step, the rest on alternate
  steps) push the body out and reflect the velocity; LIFE vehicles: oriented-box
  SAT push-out. Speeds: car 45 km/h, 60 km/h with Shift; van 40/52, bus 36/47; e-scooter 40 km/h (3.6 m/s^2, steering
  lock 0.8 rad falling off as 1/(1 + v/1.6 m/s), so it stays steady at full speed); cart 15 km/h.
  Chase camera: lag in yaw and position, speed-based FOV (58 -> 72), distance by vehicle size; camera shake on impacts.
* **Night**: headlights and tail/brake lights are LIFE's emissive (same uniform); while driving at night one of the
  map's lamp-pool spotlights (the last one) is lent to the headlights in `lateUpdate()`, after the pool's own update,
  so no light is ever added (no shader recompiles).
* **Getting out**: E (brakes to a stop first); you step out on the driver's side, or the other if a wall is there.
  The vehicle stays exactly where it is and goes back to LIFE as a parked vehicle (cars: a parked car that other cars
  queue behind; carts: parked until you are 60 m away and it is out of view, then back on the nearest cart path;
  scooters: into a free slot of a scooter spot within 3 m, else parked loose). Streets-lot cars become LIFE cars (8
  extra slots). Over 10 player-parked cars: the oldest one out of view goes back into traffic.
* **LIFE around the player** (`life.setPlayer` every frame): cars treat the player's vehicle (and cars the player
  parked) as a leader (IDM: they queue and follow), and stop for one about to cut into their lane (0.8 s look-ahead);
  carts wait; walkers, wanderers, standing people and drivers who got out hop sideways out of its way (a 0.35 m hop,
  arms up) only when they are within ~1.5 m of its path and 0.9 s from the front bumper at its current speed, moving
  just clear of its side (+0.55 m) fast enough to be clear in time; anyone it reaches is pushed clear and slows the vehicle a little. No gore.

## Smoothness and budgets
* Preload (after "everything in", in idle slices): body + skeleton, collision index, vehicle meshes, streets lookup,
  skinned-body shader compile (compileAsync) and one draw into a 1-pixel viewport with everything else hidden (uploads
  the buffers with the scene's real lights, so the same program variant as on screen). Vehicles use LIFE's already
  compiled material.
* Per frame: no allocations in the walk/drive/camera code (typed arrays, pre-made vectors, shapecast callbacks made
  once). Audio parameters move at most 20 times a second.
* Measured: see "Measurements" below.

## Measurements
Headless Chrome (ANGLE d3d11, 1280x800) on the shared dev machine, other agents running; 2026-12-06.

| what | result |
|---|---|
| collision index | 861 entries (meshes and proxy pieces), 19 campus-wide; 13 ms once the map's proxies exist (earlier, building our own trees: 0.9-3.4 s in idle slices) |
| one ray | 33-50 us (fast walk) vs 56-88 us via `shapecast`; 1500 random rays at 6 places: 0 differences |
| `activate()` (F / walk button) | 22 ms; entering walk mode: one 51-59 ms task (the first render of the new view, ~30 ms render) |
| player + vehicle logic per frame (EMA) | standing 0.3-0.9 ms; walking 0.64 ms (11 rays/frame at 30 fps); running 0.62; car 0.46-1.1 (16 rays before the alternating wall rays); e-scooter 0.77; worst single frame 1.6-3.6 ms |
| frames walking / running Sproul | median 33.3 / 16.7 ms, p95 33.4, no long tasks (headless renders Sproul at 30 fps: renderer.render 35 ms walking vs 19 turning, see below) |
| frames driving (day / night) | median 16.7 / 16.7, p95 16.8 / 16.8, no long tasks; programs 81 before and after a night drive (no recompiles) |
| enter / exit a vehicle | no long tasks in the last runs (one 51 ms task once, while a night switch was still settling) |
| population (60 s walking around Sproul) | 1462 activations, 1462 deactivations, 0 of either while in view |
| headlight | pool spotlight lent at intensity 60, 2.3 m ahead of the car at bumper height, only while driving at night |

Walking forward at Sproul (PERF.md item 5): with this controller the walk logic is 0.6 ms a frame; what is left is
`renderer.render` itself (35 ms average while moving vs 19 ms turning in place, with no new shader programs),
so it is draw cost of the view down Sproul, not walk-mode code.

## Appearance menu (avatar.js)
"Appearance" in the Menu panel (from orbit mode it drops you into walk mode first) or the "Your look" chip in walk mode opens a card
(left; a bottom sheet under 640 px) with: two independent quick toggles, Hair Short | Long and Bottom Trousers | Skirt (no presets; Long / Short
picks a style of that length unless the current one already is; with shorts chosen neither Bottom button shows), skin tone, then tabs Hair
(9 styles, 8 colours), Clothes (T-shirt / long sleeve / hoodie, trousers / shorts / skirt, colours, shoes), Extras (cap, glasses thin / thick,
backpack, beard none / stubble / short). Randomise (dice) re-rolls. A look is a flat object of palette indices, saved as JSON in
localStorage `berkeley-avatar`; the first visit gets a random one (hair length, bottom and beard drawn independently; bottom: 10% skirt, else trousers, sometimes shorts).
* The preview is the real player: player.js `setPreview` frames them in a 3/4 front view (camera moved sideways / up, not turned, so the
  character sits in the free part of the screen; drag turns it; the angle swings to the nearest free one when a pedestrian steps between
  camera and player). Walk keys, jump, E and V are ignored while it is open; Esc / Done closes and the camera blends back.
* A change rebuilds the body (`setLook`, 1.5-2 ms: buildBody + swap, old geometry / materials / bone texture disposed). The shader programs
  are cached by `customProgramCacheKey`, so nothing recompiles. The animator state carries over.
* body.js gained only `opts.bareLegs` (lower legs skin: shorts / skirt). Hair styles the crowd builder lacks (buzz, swept, ponytail, wavy,
  side locks), hood, beard and glasses are `opts.extra(B)` geometry in avatar.js `bodyArgs`. Defaults are unchanged (body.js ?v=av1 at
  player.js, love/humans.js, life/oski_meshes.js, life/oski_lab.html).

## Simplified / missing
* The body is a placeholder (simple capsules); see body.js to drop in another style.
* No door-opening animation: you blend into the seat; the body is hidden inside closed cars.
* LIFE cars never change lanes, so traffic behind a car you park in the lane waits (cars stuck 45 s out of view
  respawn elsewhere).
* Vehicles do not collide with trees, benches or lamps of the instanced layers (trees.glb, props, streets furniture);
  landmark-built posts, walls and railings do stop you.
* The streets lots' cars swap to the LIFE car look when you take one.
