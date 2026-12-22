# Dassault Mirage IIIRS (R-2110, R-2116)

Files: `mirage3rs.js` (model at run time), `mirage3rs_flight.js`, `mirage3rs/` (geometry, two liveries, detail map), generators `tools/aircraft/mirage3rs_air.py` (shape), `mirage3rs.py` (cut-outs, gear, cockpit, engine, levels), `mirage3rs_livery.py` (paint). Run `python mirage3rs.py` and `python mirage3rs_livery.py` in `tools/aircraft`.

## Where the dimensions come from

No drawing was used. Landmarks were clicked in eleven photographs, cameras and points were solved together, the scale comes from the published length and span. The outline was then compared with the photographs.

| Part | Source |
|---|---|
| Length 15.5 m, span 8.22 m, wing area 34.85 m² | published figures; the wing planform measured on the photographs gives 34.7 m² |
| Fuselage, camera nose, intakes, cones, canards, wing, elevons, fin, rudder, tail cone, nozzle, tanks | measured on photographs of R-2118, R-2110, R-2116, about 2-4 cm |
| Undercarriage, doors | positions measured; the retraction (main legs inward, nose leg aft) after photographs, linkage simplified |
| Air brakes | outline from the yellow no-step marks on the wing; hinge arms and the 48° travel estimated |
| Camera windows | place and size measured; the cameras behind them are not modelled (dark glass) |
| Cockpit | instrument panel after two photographs of a IIIR cockpit; side consoles, floor and pedals simplified |
| Seat, pilot | general proportions (`accrew.py`), Swiss equipment not checked piece by piece |
| Inside of the engine: ribbed liner, turbine face, exit cone with six struts, spray ring, two flame holder rings with eight gutters | all parts of the first model (`miragefx.js`), 8 % deeper, turbine blades added; estimated, not measured |
| Afterburner, glow, petal movement | shaders, colours, lengths and throttle law of the first model; the petals are shorter (as measured), so they turn further for the same travel of the lip; dark seal strips lie in the gaps between them |
| Windscreen | one piece, as on R-2110 and on some photographs of the light jet; other photographs of a light jet show one with frames |
| Paint | vector artwork of `tools/mirage_livery.py` unchanged, placed with photographs that show both jets; panel joints and fasteners partly after photographs, partly estimated |

Canards are fixed on the real Swiss jets, so they do not move here.

## Photographs used for comparison only (Wikimedia Commons)

Nothing was copied out of them into textures.

- Mirage R-2110 R-2116.jpg, White.JPG, Weiss.jpg (CC BY-SA 3.0)
- Dassault Mirage IIIRS (c/n 17-26-150, R-2118), Andre Gerwing Collection ID 031552, 031555, 031558, 031561 (CC BY-SA 4.0)
- Swiss Air Force R-2118 "Mata-Hari" at the museum in Dübendorf, Ank Kumar, 01-07 (CC BY-SA 4.0)
- Dassault Mirage IIIRS Mata Hari front.JPG (CC BY-SA 4.0); Dassault Mirage III RS at the Museum of Aviation in Košice (CC BY-SA 4.0)
- Cockpit Mirage IIIR 01 and 02.jpg (public domain)

## Sound

The synthesized Atar of `miragefx.js` (`JetSound`), no recording. From outside it now fades with the distance.

## Putting it into the game

`mirage3rs_game.js` exports `MirageRS`, a subclass of `Mirage` (`mirage.js`) with the same constructor, `load()`, `setLivery('dark' | 'light')`, `thr`, `ab`, `gear`, `gearT`, `brake`, `wow`, `fx2.update(st)`, `fx2.pilot`, `snd`, `selfShadow`, `jetProj`. `mirage.js` and `miragefx.js` stay unchanged. In `app.js`, `makePlane`:

    const m = await import('./aircraft/mirage3rs_game.js?v=TAG'), o = new m.MirageRS(CTX()); await o.load(); if (paint) o.setLivery('light'); return o;

- The `?v=` tags in `mirage3rs_game.js` and `mirage3rs.js` must be the ones the game uses for `mirage.js`, `miragefx.js` and `shaders.js`; otherwise the browser loads those modules twice and the jet does not get the game's sun.
- Origin = centre of gravity, nose -Z. Set by the class: `AC.wheels` (1.81 m, first model 1.76) and `AC.eye` (first model 0, 1.0, -3.85).
- `fx2.pilot.lookYaw / lookPitch` turn the head (at most 0.55 rad). `salute` does nothing, this pilot has no moving arm.
- On the ground set `wow = 1`, then the wheels turn and the nose leg compresses.
- Detail levels change at 60 m and 400 m, counted for a normal lens: a long lens keeps the fine model.
- Vapour over the wing is taken from `miragefx.js`. The wing-tip trails, switched off in the game, are left out.

Node names (`ac.nodes`): `elevonIL/OL/IR/OR`, `rudder`, `brakeUL/UR/BL/BR`, `noseDoorF/S`, `noseGear`, `noseArm`, `noseWheel`, `bayDoorL/R`, `legDoorL/R`, `gearL/R`, `wheelL/R`, `petal0-17`, `seal0-17`, `pipe`, `turbine`, `exitcone`, `struts`, `spray`, `flameholder`, `pilot`, `headF`, `stick`, `throttle`, `navL/R/T`, `beacon`, `landLight`; the flame is the group `flame`.
