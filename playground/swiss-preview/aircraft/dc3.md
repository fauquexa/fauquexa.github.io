# Douglas DC-3 HB-IRN, Swissair

Built by code: `tools/aircraft/dc3.py` (openings, engines, undercarriage, flight deck, aerials), `dc3_air.py` (outside surfaces, atlas charts), `dc3_livery.py` (paint), `aircraft/dc3.js`, `dc3_flight.js`, `dc3_sound.js`. Methods, some functions of the skin and the pattern of the cylinders come from the B-17 of this project. No photograph, texture or model of anybody else is contained; photographs were only used for measuring.

## The aircraft
HB-IRN, built as a C-47B, with Swissair from 1947 to 1969 (last as a school aircraft), since then in the Swiss Museum of Transport in Lucerne; not lost in a crash (https://www.airhistory.net/registration/HB-IRN). Another DC-3 at Munich airport is painted as HB-IRN; its bare metal paint is the first scheme here.
- **Swissair, polished metal**: bare metal, script on the nose, "SWISS AIR LINES" over the windows, large registration, red fin with the cross (photographs 01, 16).
- **Swissair, white and red**: white upper half, double red line (photographs 03, 09, 15).

## Dimensions
| | model | published |
|---|---|---|
| span | 28.96 m | 28.96 m (95 ft) [W] |
| length | 19.55 m | 19.66 m [W], C-47: 19.43 m |
| height on three wheels | 4.99 m over the cabin, 5.33 m over the aerial | 5.16 m [W] |
| wing area | 89.6 m² | 91.7 m² [W] |
| track | 5.64 m | 5.64 m (18 ft 6 in) |

[W] https://en.wikipedia.org/wiki/Douglas_DC-3 and https://en.wikipedia.org/wiki/Douglas_C-47_Skytrain

## Alignment with photographs
Seven photographs were solved together (one set of 3D points, own camera for each; length, span and track held). Outline of the rendered model against a hand-drawn outline of the photograph; undercarriage, propellers and aerials left out, camera trimmed by at most 0.3 % and 5 pixels:

| photograph | view | overlap (IoU) |
|---|---|---|
| 22 HB-ISC | right side, taxiing | 0.971 |
| 24 HB-ISC | from below right, in flight | 0.960 |
| 23 HB-ISC | left side, parked | 0.962 |
| 16 "HB-IRN" | left rear, from above | 0.958 |

20 (front, HB-ISB) and 01 (left front, "HB-IRN") were compared side by side.

## Standing on the ground
`extras.ground` holds the points where the tyres touch the ground (common tangent of main and tail wheel): main (-3.488, 5.687), tail (-1.134, 16.894), nose up 11.86 degrees. Measured in the viewer with weight on the wheels: lowest point of the main tyres 0.7 mm, of the tail tyre 0.3 mm above the ground.

## Details, and where they come from
- [x] T-shaped aerial and bent mast behind the flight deck (01, 09, 16) · [x] wire to the fin, whip behind the cabin (12, 24) · [x] red light on the fin (01, 23) · [x] streamlined direction finder housing under the nose (09, 15)
- [x] two pitot masts under the nose (22, 24) · [x] ventilators on the roof (22, 23) · [x] small round port and heater outlet behind the crew door (16, 23) · [x] drains
- [x] carburettor intake on the nacelle, oil cooler below, long exhaust pipe outboard, cooling flaps, cowl latches (01, 09, 15, 22) · [x] fourteen cylinders in two rows with pushrods and ignition ring (06, 07)
- [x] black de-icing boots, bright strap at the wing joint, landing lights in the leading edge (01, 07, 20) · [x] fabric covered control surfaces, trim tabs, hinge brackets of the rudder (16, 24)
- [x] crew door, passenger and freight door with hinges and handles, window frames, two slots in the rear fuselage (12, 16, 22) · [x] joints and rivets on frames and stringers (06, 23) · [x] soot behind the exhausts, oil on the nacelles, dirty belly
- [x] wheels half outside when retracted, twin shock legs, rear brace (06, 20, 24) · [x] fixed tail wheel (22, 24)

## Guessed or not checked
Exact spacing of the skin joints; places of small hatches and stencils; folding of the main legs (two links chosen so that both end positions agree with the photographs); size of the wing registration; the flight deck follows photographs 30 and 31 of other DC-3s in its general arrangement, the dials are the shared ones of the B-17; values marked est in `dc3_flight.js`.

## Photographs used for measuring (Wikimedia Commons, not contained)
01 Jjm2311, CC BY-SA 3.0 · 02, 03 Flickr, CC BY-SA 2.0 · 04 Gerwing, CC BY-SA 4.0 · 05, 15, 24 CC BY 2.0 · 06, 07, 08, 31 Flickr, CC BY-SA 2.0 · 09 Peter Ehrbar, CC BY-SA 2.5 · 10–12 Throttle_lever, CC BY-SA 4.0 · 13, 14 Anidaat, CC BY-SA 4.0 · 16 High Contrast, CC BY 3.0 de · 20 Huwyler, CC BY-SA 3.0 · 22 CC BY-SA 3.0 · 21, 23, 30 see the file pages of "HB-ISB" and "HB-ISC" and of the DC-3 cockpits on Commons

## Sound
No free recording of a Twin Wasp was found. The voices are the two CC0 loops of a "Proctor" already in `aircraft/sound/` (see `b17.md`), at the firing frequency of fourteen cylinders.
