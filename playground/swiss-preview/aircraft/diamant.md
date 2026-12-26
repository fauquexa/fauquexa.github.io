# FFA Diamant 16.5

Glass-fibre glider, developed at ETH Zurich, built by Flug- und Fahrzeugwerke Altenrhein (FFA). Liveries: HB-994 (now in the Fliegermuseum Altenrhein) and HB-940 (photographed at Samedan).
Geometry: `tools/aircraft/diamant.py` (surfaces in `diamant_air.py`), paint: `diamant_livery.py`, runtime: `diamant.js`, flight data: `diamant_flight.js`. All geometry and paint are drawn by code; photographs and drawings were only measured.

## Documented
- Span 16.50 m, length 7.56 m, height at the tailplane 1.35 m, wing area 13.3 m2, empty 230 kg, all-up 350-410 kg, glide 42:1 at 100 km/h, minimum sink 0.55 m/s at 70 km/h, 2 m/s at 160 km/h (FFA, technical data, March 1967).
- Never-exceed 130 kt, tow 80 kt, elevator +-10, rudder +-30, aileron 21 up / 9 down, flaps 12.5 up / 15 down, centre of gravity 241-406 mm behind the root leading edge (FAA type certificate G13EU).
- Outline, wing plan, flap, aileron, airbrake and wheel positions: three-view in FFA flight manual FV-818, read at 4.4 mm per pixel.
- Sliding canopy, reclined adjustable back rest, central stick, nylon tail wheel, camber flaps, Wortmann section, airbrakes above and below the wing (FFA data and photographs).

## Derived from photographs
- Tailplane 0.17 m further forward than in the three-view: four photographs with solved cameras agree on it (leading edge flush with the fin). Rudder hinge 0.03 m further forward.
- Wing: height and twist solved again with free flap setting, aileron droop and bending in each photograph. The brochure photographs show the flaps lowered by 33 to 40 degrees and the ailerons partly drooped with them; with that the drawn chord fits front and rear edge.
- Joint fit of seven photographs (mean error 0.15 to 0.55 % of the length): fin top 0.85 m above the body axis, rudder ending in a slanted gap below the tailplane, rudder 5 cm lower and slightly longer, canopy rear edge at 1.94 m. One of the photographs fits the later 18 m span better than 16.5 m.
- Fixed fairing on top of the fin that falls away to the rear, low fillet in front of the fin, tail wheel blister, nose ventilation hole with pitot tube, canopy edge, sliding window, instrument block, seat, levers.

## Estimated
- Ordinates of the wing section (15.3 %, cambered like a Wortmann FX 62), incidence 3.55 degrees, washout 1.4 degrees outside 3.5 m, tailplane section 11.5 %.
- Wheel retraction path, well, inside of the tail, droop ratio of the ailerons, stall speeds, load limits, drag of gear and brakes.
- Lying position of the pilot (back rest 62 degrees; the man is drawn at 97 % of the usual size to clear the canopy).
- Small stencils (texts and places), hatches under the wing, hairline cracks and wear; instrument scales; colour shades.

## Sources
FFA leaflets, manuals and photographs: https://www.b2streamlines.com/FFADiamant/ ; type certificate G13EU (FAA); photographs of HB-994 and HB-940 on Wikimedia Commons and aircraft photo sites (addresses kept with the working files).
Sound: `b4_sound.js` with the wind and roll recordings of the B4 (credits in `b4.md`).
