# ADS 95 Ranger: sources, credits, what is documented and what is guessed

Reconnaissance drone of the Swiss Air Force from 1999 to 2019 (last flight November 2017), built by Oerlikon-Contraves, later RUAG, with Israel Aircraft Industries. Finland flew it too. A hydraulic catapult on a truck launches it; it lands on three skids, on grass, tarmac, snow or ice.

## Figures
Span 5.71 m, length 4.61 m, height 1.13 m, at most 285 kg with 45 kg payload, 31.5 kW two-cylinder two-stroke, 220 km/h, 4,500 m, up to 9 hours: https://en.wikipedia.org/wiki/RUAG_Ranger , https://www.globalmilitary.net/drones/ranger/ . Wing area (3.18 m2) and propeller diameter (1.0 m) were measured on the model. Values marked `est` in `ranger_flight.js` are estimates, among them engine speed, stalling speeds and the catapult.

## Shape
No drawing was found. Sixteen points of the airframe were solved together with the cameras of six photographs and scaled by the published span and length. Photographs (Wikimedia Commons, measured and looked at, not copied into the model):
- D-101 in the museum at Dübendorf, three views: Sandstein, public domain
- D-109 at Full: "ADS 95 im Museum Full", Emilfrey, CC BY-SA 4.0; "Drohne ADS 95 IMG 1446", Bunkerfunker, CC BY-SA 3.0
- D-118 on the catapult: Hermann Keist, public domain
- D-123 and D-129: "Drohne", "ADS95", "Drohnen Katapult", Kobel, CC BY-SA 3.0
- "ADS 95 at Drohn Operations Basis Emmen", FFA P-16, CC BY-SA 4.0; "ADS95 Ranger", "Drohnen Station", Hornet Driver, CC BY-SA 4.0
- Finnish RL-12: MKFI, public domain

## Paint, drawn by code
The Swiss Ranger was not grey all over: tan, green and brown above, grey below, with large dayglow or red areas and white crosses.
- D-109: dayglow orange nose, wing panels, leading edges and fins.
- D-129: the same scheme with red instead of orange, as photographed on the catapult. Its camouflage outline is taken from D-109 and D-101.
The squadron badge of D-109 is left out.

## Guessed
Small lettering, belly fittings, exhaust, blade twist, inside of the inlets, camouflage outline where no photograph shows it, colours of the lamps, movement of the camera ball.

## Sound
No free recording of the engine was found. `ranger_sound.js` plays the CC0 loops of `p1_sound.js` (six-cylinder Proctor, see p1.md) at two firings a turn and adds a calculated two-stroke pulse train and a synthetic propeller.

## Checked
Triangles near / middle / far: about 46,800 / 20,600 / 5,400. Overlap with hand-traced outlines on fitted photographs (skids, camera ball and propeller left out): D-101 from below 0.918, D-109 0.905, D-101 from the side 0.868 (its flaps hang down in the museum, those of the model are up).
