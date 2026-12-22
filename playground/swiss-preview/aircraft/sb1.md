# SB-1: sources, credits, what is documented and what is not

The SB-1 was never built. It is a design study of the Studienbüro für Spezialflugzeuge at ETH Zürich, ordered by the Swiss Federal Air Office in July 1938 and handed in in January 1939. The SB-2 Pelican, built by the new Pilatus works, came out of the same office. The project was dropped after the Fieseler Storch had been tried. Flight data with their sources: `sb1_flight.js`.

## Sources
- https://de.wikipedia.org/wiki/Studienb%C3%BCro_f%C3%BCr_Spezialflugzeuge_SB-1 and https://en.wikipedia.org/wiki/Studienb%C3%BCro_f%C3%BCr_Spezialflugzeuge_SB-1 (both after Kuno Gross, Pilatus SB-2 Pelican, ISBN 978-3-7494-3640-8)
- https://afterburner.com.pl/?p=15441 and https://www.1000aircraftphotos.com/Contributions/Braas/10816.htm
- Six photographs of a display model by Hornet Driver, 2019, CC BY-SA 4.0: https://commons.wikimedia.org/wiki/File:SBSF_SB-1.jpg and the files `SBSF SB-1 bug`, `front`, `stand`, `tail`, `top`. Measured by a joint camera adjustment. No picture is part of the model or of its textures; all artwork is drawn by `tools/aircraft/sb1_livery.py`.

## Documented
- Four seats (one pilot, three passengers), span 15 m, length 10.3 m, wing area 26 m², maximum mass 1.45 t, maximum speed 250 km/h.
- One Argus engine (As 10E or As 410) in the fuselage under the wing box, baggage room above it, two two-blade tractor propellers on the wing leading edges driven by belts.
- Cabin ahead of the wing, steel-tube fuselage with light alloy in front and fabric behind, wooden wing, end-plate fins, fixed gear with a tail wheel.

## Taken from the display model (not proven for the real project)
Outline of every part, windows, doors, baggage hatch, propeller diameter, exhaust outlets, belly scoop, gear layout, lettering X-HB-ETH, SBSF, SB-1, silver finish, red outer fins with a white cross. The display model is 2.7 % too long for its span; lengths were scaled to the published 10.3 m. Its wing measures about 29 m² with the part inside the fuselage, the published figure is 26 m²: the shape follows the model, the flight data the published figure.

## Estimated or invented
- Everything inside the cabin: seats, panel, control wheels, linings, frames, bulkhead. Crew of two in period clothing: bodies from `tools/aircraft/accrew2.py`, heads and headgear from `crew.js`, other people on every flight.
- Slats, slotted flaps, hinge brackets, control travel (after the SB-2), leg travel, shock absorbers, wheels in detail, tail-wheel leg, both propellers turning the same way, wooden blades with metal sheath.
- Rivet rows, panel lines, ribs and stringers, louvres, filler caps, steps, door handles, pitot tube, venturi, aerial, lights, soot and dirt.
- Livery "What if: trials 1940": red and white neutrality bands as Swiss aircraft wore them later in the war. No such SB-1 existed.
- All flight data marked `est`.

## Code taken over
Strut, seat, dial, propeller-blade and column helpers in `tools/aircraft/sb1.py`, the structure of `sb1.js`, `sb1_sound.js` and `sb1_livery.py`: from the SB-2 model.

## Sound
`sound/vee_run.wav`, `sound/vee_soft.wav`: loops made by `tools/aircraft/vloops.py` from "Bf-109 - Daimler-Benz Run-Up" by Fight2FlyPhoto, https://freesound.org/s/142898/, licence CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/); pitch and loudness evened out, looped. It is a Daimler-Benz inverted V-12 of a Messerschmitt Bf 109 E: no free recording of an Argus was found, this is the nearest engine layout (the As 410 was an inverted V-12 too).
