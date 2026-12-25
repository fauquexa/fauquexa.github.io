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
`extras.ground` holds the points where the tyres touch the ground (common tangent of main and tail wheel, tyres pressed in 22 and 10 mm): main (-3.468, 5.676), tail (-1.260, 16.849), nose up 11.18 degrees.

## Flight deck windows
Each side has a wide forward pane beside the centre post, a narrow second pane in the same plane and a separate side window in the hull (`WS`, `WQ`, `WSIDE` in `dc3_air.py`). The corners were measured on photographs 01, 10, 13, 16 and 20 with solved cameras. The two windscreen planes meet at the centre post and slope back 0.745 m per metre of width and 0.50 m per metre of height; the brow over them rolls over into the roof. The panes were enlarged by about 1 cm all round and their frames made narrower after a comparison with 01 from the same camera; the outer upper corner of the narrow pane is limited by the hull. A narrow rounded strip covers the edge between the forward panes. Under the side window nose and flight deck run into each other in a soft corner, not a crease (01, 06, 10). The pilots sit with the eye at z = 2.05 m, so their heads stand behind the side window as in 06; seen from the ground in front, the instrument panel hides them as on the real aircraft.

## Textures
Two sheets of 4096 pixels for each paint: `livery_<name>.webp` with `detail.webp` (wings, tail, nacelles; material `paint`) and `livery_body_<name>.webp` with `detail_body.webp` (fuselage; material `deck`), 270 pixels per metre on the fuselage. The first 7 cm of the nose have a field of their own, projected from the front (`bodyTL`, `bodyTR`). The script on the nose follows photograph 10, its place and size photographs 01 and 16 (HB-IRN; HB-ISB and HB-ISC carry it larger); its "w" is drawn a little clearer than the original.

## Details, and where they come from
- [x] T-shaped aerial and bent mast behind the flight deck (01, 09, 16) · [x] wire to the fin, whip behind the cabin (12, 24) · [x] red light on the fin (01, 23) · [x] streamlined direction finder housing under the nose (09, 15)
- [x] two pitot masts under the nose (22, 24) · [x] ventilators on the roof (22, 23) · [x] flared outlet behind the crew door, fairing and small round port before the first window (01, 16, 23) · [x] drains
- [x] carburettor intake on the nacelle, oil cooler below, long exhaust pipe outboard, cooling flaps, cowl latches (01, 09, 15, 22) · [x] fourteen cylinders in two rows with pushrods and ignition ring (06, 07)
- [x] black de-icing boots, bright strap at the wing joint, landing lights in the leading edge (01, 07, 20) · [x] fabric covered control surfaces, trim tabs, hinge brackets of the rudder (16, 24)
- [x] crew door, passenger and freight door with hinges and handles, window frames, two slots in the rear fuselage (12, 16, 22) · [x] joints and rivets on frames and stringers (06, 23) · [x] soot behind the exhausts, oil on the nacelles, dirty belly
- [x] wheels half outside when retracted, twin shock legs, rear brace (06, 20, 24) · [x] fixed tail wheel (22, 24)

## Guessed or not checked
Exact spacing of the skin joints; places of small hatches and stencils; folding of the main legs (two links chosen so that both end positions agree with the photographs); size of the wing registration; the flight deck follows photographs 30 and 31 of other DC-3s in its general arrangement, the dials are the shared ones of the B-17; values marked est in `dc3_flight.js`.

## Photographs used for measuring (Wikimedia Commons, not contained)
01 Jjm2311, CC BY-SA 3.0 · 02, 03 Flickr, CC BY-SA 2.0 · 04 Gerwing, CC BY-SA 4.0 · 05, 15, 24 CC BY 2.0 · 06, 07, 08, 31 Flickr, CC BY-SA 2.0 · 09 Peter Ehrbar, CC BY-SA 2.5 · 10–12 Lothar Weber, CC BY-SA 4.0 · 13, 14 Anidaat, CC BY-SA 4.0 · 16 High Contrast, CC BY 3.0 de · 20 Huwyler, CC BY-SA 3.0 · 22 CC BY-SA 3.0 · 21, 23, 30 see the file pages of "HB-ISB" and "HB-ISC" and of the DC-3 cockpits on Commons

## Sound
No free recording of a Twin Wasp was found. The voices are the two CC0 loops of a "Proctor" already in `aircraft/sound/` (see `b17.md`), at the firing frequency of fourteen cylinders.

## Tail, tail wheel and stance (round 3)
Photographs 01, 12, 16 and 23 were laid flat on the plane of symmetry with their solved cameras and measured there. The rudder ends at y = 0.85 m (`YSH`); below it the fuselage carries a thin upright stern that runs out into the tail tip (`FYL`, `_ft`). The front edge of the rudder (`zr`) slants below 1.86 m, is upright above and is cut off aft at the top. The rudder turns about an upright axis at z = 17.53 m (estimated). The tail wheel hangs on a long raked fork; the hub of the flying aircraft (12, 23) lies about 14 cm lower than in the first version. The tyres are pressed 22 mm (main) and 10 mm (tail) into the ground when parked (estimated). The rear brace of the main gear is one tube, forked round the tyre. The housing of the direction finder under the nose (node `finder`) is shown on the white aircraft only (09, 15); the polished aircraft in 01, 12, 16 and 23 have none. HB-IRN on the fuselage is 3.2 m long (16).

SWISS AIR LINES has its own letters (`TIT`, `titles` in `dc3_livery.py`), measured on 01 and 16 laid flat: bars 0.21 and stems 0.32 of the height, 27 cm high.
