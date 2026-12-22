# Pilatus SB-2 Pelican: sources, credits, what is documented and what is not

One aircraft was built (HB-AEP, first flight 30 May 1944). Flight data with their sources: `sb2_flight.js`.

## Shape
- Three-view drawing by Kaboldy, Wikimedia Commons, CC BY-SA 4.0: https://commons.wikimedia.org/wiki/File:Pilatus_SB-2_Pelican.svg (measured; not included)
- Photograph ETH-Bibliothek Zürich, Bildarchiv, Ans_05035-489 (Public Domain Mark; Commons lists CC BY-SA 4.0): https://commons.wikimedia.org/wiki/File:Pilatus_SB-2_HB-AEP.jpg (rivet rows, markings, gear, cowling; not included)
- Three further historic photographs from the web and a photographed display model on Commons (colours) were looked at for shape and markings. No picture is part of the model or of its textures; all artwork is drawn by `tools/aircraft/sb2_livery.py`.

## Documented
Outline, wing with forward sweep, slats, separate slotted flaps and ailerons, struts, fixed nose-wheel gear, mudguard, cooling gills, R-985 engine, two-blade propeller, markings and "PELICAN" emblem on the port side, red and white bands, bare metal, belly hatch, data in `sb2_flight.js` without "est".

## Estimated or invented
- Colours follow the display model; every period photograph is black and white.
- Cockpit: dual control wheels, panel layout, seats, linings. No photograph of the inside was found.
- Crew: leather jackets, one leather and one linen helmet, period style.
- Emblem on the starboard side (mirrored bird, lettering readable from that side), cabin door outline, hatch and tank cover outlines, most frame and rib positions.
- Engine and propeller hub: from general knowledge of the types, no drawing used. Propeller diameter measured on the drawing.
- Control travel, flap and slat travel, leg travel, propeller speed except cruise.
- "Bands removed": the neutrality bands would have gone after the war; no photograph of this state was found.

## Sound
`sound/wasp_rear.wav`, `sound/wasp_front.wav`: loops made by `tools/aircraft/radialloops.py` from "fnk_bimotore_beechcraft_18_3.wav" by f.ink, https://freesound.org/s/191005/, licence CC BY 3.0 (https://creativecommons.org/licenses/by/3.0/); background noise reduced, loudness and pitch evened out, looped. It is a Beechcraft C-45 with two engines of the same R-985 family.

## Added in round 2
- From the ETH photograph: separate end cap of the fuselage behind a joint, two small placards on the port fin (their text cannot be read, so only grey lines are drawn), tapered cowl gills with uneven gaps, foot of the wing strut directly above the lower gear strut.
- Read from three black and white photographs: the inner face of the fins is grey, not white. The exact shade is an estimate.
- Invented: layout and German lettering of the instrument panel, dial scales, switches, compass, the registration plate, and which sheet of the skin is lighter or duller than its neighbour.
