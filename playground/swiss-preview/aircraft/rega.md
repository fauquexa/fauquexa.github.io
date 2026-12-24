# Rega AgustaWestland AW109SP "Da Vinci", HB-ZRQ

Files: `rega.js` (runtime), `rega_flight.js` (flight data), `rega_sound.js` (sound), `rega/` (model and textures), `tools/aircraft/rega.py` + `rega_air.py` (outer shape) + `rega_rotor.py` + `rega_cabin.py` + `rega_livery.py` (paint).
Build: `python rega_livery.py; python rega.py` in `tools/aircraft`.

## Why HB-ZRQ
Photographs of 2015 (Axalp) show it in service. Accident records turned up in a web search for HB-ZRV (destroyed 2015), HB-ZRU, HB-ZRY, HB-ZRX and HB-ZRR; none for HB-ZRQ (Aviation Safety Network and accident reports, read through search results only, December 2026). That is no proof, only the best that could be checked.

## Sources
- Dimensions, power, limits: EASA type certificate data sheet EASA.R.005 issue 26, section AW109SP. Fuselage 11.66 m, rotor 10.83 m, tail rotor 1.94 m, stabiliser 3.29 m, height 3.40 m.
- Shape: nine photographs from Wikimedia Commons, solved together (cameras and points). Photographs are used for measuring only; nothing of them is in the files.
- Paint and lettering: own drawing (letters are drawn as strokes, no font), positions measured on photographs of HB-ZRQ, ZRS, ZRW, ZRX and ZRY.
- Sound: rotors are computed; turbines use `pt6_core.wav` and `jet_whine.wav` of the project (see CREDITS.md).

## Interface
`update({ dt, pitch, roll, yaw, coll (default thr), rotor 0..1.05, V, wow, inside, camPos, lights, search })`; `propRpm`, `eye` (right seat), `wheels` (origin above ground), `search` switches the search light. Main rotor turns anticlockwise seen from above.

## Detail list
- [x] nose: battery vent, two pitot tubes, camera housing, lower wire cutter, lamps behind the chin panes, search light on its red arm (starboard)
- [x] windscreen: rubber edges, centre post with cutter rail, two wipers, upper wire cutter with braces
- [x] roof: two roof panes, two whip antennas, GPS domes, two short rods, cooling inlets
- [x] doors: outlines, handles, sliding panes with frames, rail of the sliding door, foot steps, long step with brackets (starboard)
- [x] hoist: pod, brackets, winch, hook, hoses, junction box (starboard)
- [x] gearbox fairing with overhanging lid, inlet mesh, outlets; engine inlet mesh, two exhausts with depth
- [x] rotor: hub star, grips, bolts, lead-lag dampers, pitch horns, links, swashplate, drivers, boot, cap; four blades with twist, swept tip, trim tabs, bands and yellow tip
- [x] tail rotor on the port side: gearbox, pitch rods, two blades
- [x] fin, stabiliser with drooped tips, boom strake, tail skid with strut, ventral antenna, cable cones
- [x] lights: red and green position lights, tail light, red lights on the stabiliser, white and red flashing lights, landing lights
- [x] undercarriage: three wheels with snow pads, struts, links, brake lines, bays; the gear is fixed down (`fixedGear` in `rega_flight.js`): the snow pads are clamped round the wheels and cannot fold into the bays, and photographs in flight show it down; the bays stay open
- [x] cabin: two pilots' seats, panel with four displays, console, overhead panel, sticks, collective levers, pedals; two seats, stretcher with mattress and straps, bags, monitor
- [x] crew: pilot (right) and paramedic with helmets

## Known faults
In the clay test (backs of faces in magenta) spots of one to three pixels are left at the lower corner of the starboard windscreen and at the edges of the pilots' overalls. Close to the camera the inlet mesh glitters in the sun: it is made of real wires.

## Guessed
Tail rotor speed, empty mass, loss of speed through the fixed gear, inside of the bays, content of the displays, arrangement of the cabin behind the front seats, belly registration size.
