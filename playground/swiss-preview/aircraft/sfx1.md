# Smartflyer SFX1, HB-SXE

Files: `sfx1.js` (runtime), `sfx1_flight.js` (flight data), `sfx1/` (model and textures), `tools/aircraft/sfx1_air.py` (outer shape), `sfx1.py` (openings, cabin, gear, nodes), `sfx1_livery.py` (paint and lettering), `skinkit.py` (hatches, fasteners, ports). Sound: `acsound.js` (`TurbopropSound`, turbine part turned down).
Build: `python sfx1_livery.py; python sfx1.py` in `tools/aircraft`.

## Which aircraft
The only one built, HB-SXE (serial E001), as shown at its roll-out in Grenchen on 6 November 2024. First flight was announced for summer 2026; we found no report that it has flown.

## Sources
- Shape: press photographs of the roll-out and of the hall; cameras and points solved together. Used for measuring only; nothing of them is in the files.
- Figures (maker, quoted by the press): maximum mass 1,400 kg, empty about 1,000 kg, take-off power 160 kW, cruise 120 kt with 50 to 60 kW, range 800 km, Rotax 914 as range extender, four seats.

## Documented, derived, guessed
- Documented by photographs: outer shape, windows, door on both sides, scoops (nose both sides, large outlet on the right only, belly), engine pod on the fin with flag, three blades with red and white tips, all-moving tailplane with tab, flap and aileron split, fixed gear with polished legs and red wheels, whip antenna, registration, maker's emblem, sponsor lettering and its order.
- Derived: **size**. No published span or length was found. Scale taken from the main tyres (15 x 6.00-6): span about 14.0 m, length about 9.2 m, propeller about 2.2 m, wheelbase 2.7 m, track 2.36 m. An error in the tyre size changes everything in proportion.
- Guessed: instrument panel, displays, sticks, inside of the cabin, places of hatches, fuel cap, drains, stencils, static ports, battery lids (under the wing), lights and wicks; deflections; most handling figures (marked est in the flight file).

## Details on the model
Pitot probe under the left wing, two blade antennas, whip antenna, GPS cover, beacon, position and flash lights at the wing tips, tail light, landing light, static wicks on ailerons and tailplane, four drain pipes, static ports, flap hinges, door hinges and handles, quarter-turn locks of the nose, screwed hatches, tie-down points, high-voltage marks. Moulded skin: no rivets. The cabin roof runs into the wing and the wing into the rear body in one hollow curve (`root_blend`, `saddle`).

## Interface
Same as `pc12.js`, gear fixed. `update({ dt, pitch, roll, yaw, thr, flaps, V, wow, inside, camPos, lights })`; the propeller stands still at zero power on the ground. `extras.ground` = lowest points of the wheels.
- Round 2: nose outline fitted to three photographs; roof and wing run into one computed smooth surface; joint lines at the wing root, lid behind the wing and nose inlets measured on photographs; hatches the photographs do not show were removed from the upper side, body and motor pod. Lettering is set in system fonts and stored only as texture.
