# Pilatus PC-6 Porter and Turbo-Porter: sources and credits

## What is shown
- PC-6/B2-H4 Turbo-Porter HB-FKC, Para Sport Club Triengen (large fin fillet, square wing end caps).
- PC-6/B2-H2M Turbo-Porter V-622 "Felix", team aircraft of the Patrouille Suisse (short fin fillet, plain upswept wing tips).
- PC-6/350-H2 Porter HB-FAN, serial number 540, flown today in the colours of "Yeti", the Porter of the Swiss Dhaulagiri expedition of 1960. Six-cylinder Lycoming nose.

## Documented
- Span, length, height, wing area, engines, propellers, masses, limits, control deflections: FOCA type certificate data sheet F 56-10 issue 7, https://www.bazl.admin.ch/dam/it/sd-web/MhHgrj9FZ6uJ/pc-6_tcds_f56-107.pdf
- Performance: Pilatus PC-6 fact sheet, https://www.pc-6.com/vPilatus-Fact%20Sheet.pdf
- Outline: three-view drawing in the Pilatus product brochure, https://www.pc-6.com/vPilatus-ProductBrochure.pdf
- History of the airframes: https://www.pc-6.com/history/

## Photographs used for comparison only (no picture data is included)
- https://commons.wikimedia.org/wiki/File:GENEVA_MAY_2006_PILATUS_PC-6_TURBOPORTER_HB-FMQ_%289477373155%29.jpg
- https://commons.wikimedia.org/wiki/File:Pilatus_PC-6-350-H2_%28c-n_540%2C_HB-FAN%29_2025-09-13_Andre_Gerwing_Collection_ID_024871.jpg
- https://commons.wikimedia.org/wiki/File:Pilatus_PC-6-B2-H2M_Turbo_Porter%2C_Switzerland_-_Air_Force_JP7211052.jpg
- https://commons.wikimedia.org/wiki/File:Pilatus_PC-6_Porter_%28c-n_635%2C_V-615%29_2026-10-08_Andre_Gerwing_Collection_ID_031739.jpg
- https://commons.wikimedia.org/wiki/File:PC-6_Porter_HB-FKC_%22Nightflight%22.jpg
- https://commons.wikimedia.org/wiki/File:PC-6_Turbo-Porter_cockpit.jpg
- https://commons.wikimedia.org/wiki/File:Untitled_Pilatus_PC-6-B2-H4_Turbo_Porter_HB-FLG_%2820921498643%29.jpg
- Photographs in the Pilatus brochure and on https://www.pc-6.com/history/ (copyright Markus Herzig and others)

## Sound
- Turbine: `sound/pt6_prop.wav`, `sound/pt6_core.wav`, a recording of a Pilatus PC-6 (credit in CREDITS.md).
- Piston engine: `sound/flat6_low.wav`, `sound/flat6_high.wav`, made from "Small plane (Cessna) engine start, idle, and takeoff." by JLWSound, https://freesound.org/people/JLWSound/sounds/322321/, Creative Commons 0. Changes: steady stretches cut out, straightened in speed, levelled and looped (`tools/aircraft/pistonloops.py`). It is a direct-drive flat six recorded in the cabin of a Cessna. No freely licensed recording of a geared, supercharged Lycoming GSO-480 was found; pitch and propeller blade tone are computed for that engine.

## Estimated or invented
- Drag, lift slope, roll and pitch rates; speeds and empty mass of the piston version; its 77:120 gear ratio and idle speed (marked `est` in `pc6_flight.js`).
- Thickness of tail surfaces, shape of the firewall and of parts hidden in the photographs, frame spacing, exact rivet pitch.
- Instrument faces show working but simplified symbols. Cabin furniture and the crew are generic. Dirt, soot and wear are invented.
- Lettering is drawn with own stroke shapes, not with the original typefaces.

# Floats and wheel-skis

## What is shown
- **On floats: HB-FAL**, PC-6/350, serial number 540, built 1962: the first PC-6 on floats, Pilatus demonstrator until 1965, six-cylinder Lycoming. A Swiss registration, but no photograph of it on a Swiss lake was found (the known ones are from the Swedish demonstration tour). It is the same airframe as "Yeti" HB-FAN above. pc-6.com lists no accident.
- **On wheel-skis: HB-FCT**, PC-6/B2-H2 Turbo-Porter, serial number 637, Air-Glaciers, Sion, in the red paint of 1982-85. pc-6.com lists no crash; it does list damage on 1 January 1977, before the time shown, after which it was rebuilt as a B2-H2. Still in existence (OK-FKT, 2026).

## Sources
- Histories: https://www.pc-6.com/history/540.htm, https://www.pc-6.com/history/637.htm, https://www.pc-6.com/history/910.htm (Markus Herzig)
- Float types and weights (EDO 58-4580 and 679-4930; 256 kg in all, 146 kg net), ski weights (72.0 + 14.5 kg): FOCA data sheet F 56-10, equipment items 07, 13, 14
- Photographs, for comparison only, nothing copied: pc-6.com 540-hbfal01, 540-hbfal02, 540-cfrzz01, 540-cfrzz02 (HB-FAL as CF-RZZ, 1965, in the same colours), 637-hbfct02, 910-hbflg05 (copyright of the photographers named there)
- Commons, CC BY 4.0, Peter Garwood: "Pilatus PC-6 Porter C-FBGL, Red Lake, Ontario, Jun90 (52575180182).jpg" (the same airframe on floats in 1990)
- Commons, CC BY-SA 2.0: "Pilatus Porter.jpg" (Anthony DeLorenzo), "PC-6 amphibian.jpg" (Christopher Blizzard), "HB-FLG@GVA 14MAY12 (7288984470).jpg" (Robert Underwood)
- Commons, CC BY-SA 4.0: "Porter HB-FCT Air Glaciers 1982 in Sion.jpg", "HB-FCT Sion Air Show '82/'83/'84.jpg" (Anidaat), "00 3391 Airplane for landings on glaciers (New Zealand).jpg" (W. Bulach)
- Commons, CC BY-SA 3.0, Ken Fielding: "ZK-MCT Pilatus Turbo Porter Mt Coo Ski Planes MON 09JAN99 (6788435176).jpg"

## Measured on photographs with fitted cameras
Length (6.44 m), track (3.05 m), step, deck, keel line, struts, bow bands, raised water rudders and ventral fin of the floats; length (2.5 m), plan, upturned nose and wheel opening of the main skis; tail ski (1.16 m); all paint. The hulls displace 4,350 l together; the type number 4580 stands for 4,580 lb each, 4,155 l together.

## Estimated or invented
- EDO 58-4580 rather than 679-4930: chosen from the approval of the PC-6/350-H2 and the displacement.
- Beam (0.82 m) and V of the bottom, tie wires between the spreader bars, cleats, hatches, cable run and hinge of the water rudders.
- Hydraulic cylinders and links of the skis: arranged after HB-FLG, simplified; travel 0.095 m (tyre 4 cm above the running surface with the skis down) is an estimate. The tail ski does not move against its wheel.
- Colours of HB-FAL's upper wing; both cockpits (round instruments).
- All speeds and drag with floats or skis (`est` in `pc6_flight.js`). No published values were found.

Files: `tools/aircraft/pc6w.py` (geometry and its paint), `tools/aircraft/pc6w_livery.py`; the kits are fetched only by the two versions that use them.
