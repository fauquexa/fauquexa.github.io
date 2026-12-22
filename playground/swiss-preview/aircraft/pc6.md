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
