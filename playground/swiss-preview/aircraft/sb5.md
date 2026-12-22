# Pilatus SB-5: sources, credits, what is documented and what is not

No SB-5 was built. It was a study of the Studienbüro für Spezialflugzeuge at ETH Zurich (SB = Schweizer Bergflugzeug), an enlarged SB-2 Pelican: first draft early 1944, new draft in autumn, "Zubringerflugzeug" (feeder) at the end of 1944, work laid aside early in 1945 while a fuselage mock-up was being prepared. One source says that Pilatus itself was not involved; the name "Pilatus SB-5" is the usual one today. Flight data: `sb5_flight.js`.

## Sources
- https://de.wikipedia.org/wiki/Studienbüro_für_Spezialflugzeuge_SB-5 and the English article, both after Kuno Gross, "Studienbüro für Spezialflugzeuge – Pilatus SB-2 Pelican – Das Schweizer Bergflugzeug", ISBN 978-3-7494-3640-8 (the book itself was not seen)
- http://pilatus-history-and-news.blogspot.com/2010/10/pilatusles-projets.html (1944, 5 t, 9 passengers, 1000 hp, derived from the SB-2)
- Six photographs of a display model by "Hornet Driver", Wikimedia Commons, CC BY-SA 4.0: "Pilatus SB-5 3-4.jpg", "front.jpg", "Seite.jpg", "Side.jpg", "tail.jpg", "top.jpg" (https://commons.wikimedia.org/wiki/File:Pilatus_SB-5_3-4.jpg and following). Measured, not included; no pixel of them is in the model or its textures.

## Documented
Single-engine high-wing aircraft without wing sweep, fixed nose-wheel gear, Wright Cyclone radial of 1000 to 1200 hp, three-blade propeller, crew of two and nine passengers (six on double benches to port, three single seats to starboard of a narrow aisle), span 22 m, wing area 55 m², aspect ratio 8.8, 5000 kg, 250 km/h. Length "about 13 m", without a source.

## From the display model (its builder's reading, not an original drawing)
Outline of fuselage, canopy, fins, tailplane, wing plan, struts and gear, three windows per side, door to port, luggage hatch to starboard, exhaust and cooler bulges, tail bumper, colours, HB-PCH, "Pilatus SB-5" script, red fins with the white cross.

**The display model does not agree with the published figures.** Scaled to 22 m span it would be 16 m long with a cowling 2.0 m wide, far too big for a Cyclone (1.40 m). Fuselage, tail, gear and propeller are therefore built at 0.78 of that scale (cowling 1.63 m, propeller 3.56 m, length 12.6 m), and the wing has the published 22 m and 55 m². Our wing is thus longer for its fuselage than in the photographs. For the overlays only, `SB5_DISPLAY=1` puts the wing back to the proportions of the display model.

## Estimated or invented
- Cockpit, panel, seats, linings, curtains, passengers and crew, doorway: patterned on the SB-2 and on airliners of the time.
- Flap and aileron division, hinge brackets, trim tabs, landing lights, pitot tube, aerial, step, handles, rivet rows and panel joints. No slats, because the display model has none (the SB-2 had them).
- Engine details, cooling gills, propeller hub and blade form; leg travel and all control travel; propeller speed and gearing.
- Scheme "neutrality bands": what the aircraft would have worn during the war. HB-PCH itself is taken from the display model.
- Everything marked "est" in `sb5_flight.js`.

## Code taken over
Engine, cockpit pattern, struts and gear functions from the SB-2 (`sb2.py`, `sb2_eng.py`, `sb2.js`); people from the shared crew kit (`accrew2.py`, `crew.js`).

## Sound
`sound/wasp_rear.wav`, `sound/wasp_front.wav`: loops made from "fnk_bimotore_beechcraft_18_3.wav" by f.ink, https://freesound.org/s/191005/, licence CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/); background noise reduced, loudness and pitch evened out, looped. It is a Beechcraft C-45 with nine-cylinder R-985 engines, played lower for the larger Cyclone; no Cyclone recording was used.
