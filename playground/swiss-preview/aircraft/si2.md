# Solar Impulse 2, HB-SIB: sources, what is measured, what is guessed
Built by script: `tools/aircraft/si2.py` (with `si2_air.py`, `si2_cabin.py`, `si2_livery.py`), runtime `aircraft/si2.js`. No pixels of any photograph are used; lettering, flag and cells are drawn by code. The partner names on the skin follow the real aircraft in early 2015; they are redrawn from type and simple shapes, so their form is close, not exact.

## Published figures
Span 71.9 m, length 22.4 m, height 6.37 m, 2,300 kg, 17,248 cells (269.5 m², 66 kW peak), four motors of 13.0 kW, propellers 4.0 m, batteries 4 x 41 kWh (633 kg), 60 to 90 km/h, take-off 36 km/h, 140 km/h at most, 8,500 m (12,000 m reached): https://en.wikipedia.org/wiki/Solar_Impulse
Two-blade propellers at no more than 525 rpm, 140 ribs 50 cm apart, 70 km/h on average, take-off 44 km/h; gives the length as 21.85 m: https://www.airport-technology.com/projects/solar-impulse-2-hb-sib-solar-airplane/

## Photographs used for measuring and comparing (private, not in the repository)
- Wikimedia Commons: "Solar Impulse 2 Oahu Hawaii April 2016" and the pictures (25614148663), (26190887636), (26190888076), (26190889096), (26216813335), all CC BY 2.0; "Paige Kassalen SI Wing" (cells), CC BY-SA 4.0
- Wikimedia Commons hangar pictures of the same series for the motor housings, the pod and the leading edge
- Flickr, publicly readable pages with the tag hbsib, looked at only: photos 15112620488, 15113161296, 15113185826, 15133189271, 15298863262, 15299227975 (flights at Payerne, 2014), 16603269777, 16809449102, 16809451671, 16809566222, 16624432839, 16188328274 (hangar, 2015), 26581275346, 26767728682 (2016)

## Measured on them
The camera of each photograph was solved together with one physical unknown, the bend of the wing; then the outline of the model was laid over the aircraft in the picture (propellers, probe, poles and undercarriage left out of both). Share of common area:

| Photograph | View | Outline |
|---|---|---|
| Payerne 2014, side | from the right, slightly below | 0.953 (and 14 marked points: mean 0.27 % of the length) |
| flight 10 | below, left wing up | 0.963 |
| flight 11 | below, from behind | 0.964 |
| flight 23 | below, from the front | 0.970 |
| flight 68 | below, far away | 0.967 |
| flight 62 | front, low | 0.959 |

A seventh, almost level front view reaches only 0.74: the wing is a few pixels thick there, and tailplane and wing do not fit at the same time. Shape corrected by this: wing 17 cm lower on the body, half a metre more bend in level flight, trailing edge 17 cm further aft, motors on the line 9.84 / 14.7 m with the front drooping two degrees, tailplane, fin, truss and cabin by some centimetres. Height 6.4 m (published 6.37 m).

## Details, each seen on a photograph
Real geometry: probe on the nose with vane; blade aerial and round cover on the truss; red beacon; position lights, tail light, 18 lamps below the leading edge; poles below both outer motors and below the joint; tip blades that keep the wing off the ground; two arms with round covers on the pod; drain mast, step and small aerial under the nose; raised cover with warning sign on each motor housing, latches, controller boxes with ribs and cables below; air slots in the pylons; blade roots and screws of the spinners; clear hatch in the tailplane tips; dome and hinges on the fin; door on the undercarriage leg, two belly doors, mudguard, steerable tail wheel.
Painted or in the surface: joints of the pod, door with handles, screw rows, round covers, dark vents, dented foil behind the door; joints and screw rows of the housings; seams of the leading edge; ribs, inspection holes and panel gaps below the wing; cells with cut corners, modules; truss behind the film.
Not found on any photograph and therefore not built: static wicks, drain holes, stencils beyond those drawn.

## Guessed (est)
Wing section (13 % thick, moderate camber) and twist; width of the triangular fuselage; exact shape of the cabin section; stowage of the undercarriage (one leg folding back behind two doors); use of the arms on the cabin sides; cockpit layout (after two photographs of the open door, simplified), the content of its displays and the words on its switches; second and third leading edge lettering (seen on one side only); place of the lamps; how far the wing bends (tips 1.7 m lower without lift, 1.1 m higher per extra g). The wing area of the wing itself is not published separately; 269.5 m² is the area of the cells, the wing measured here is about as large.

## Flight data
`cd0`, `k`, `clMax` are estimates that fit together: 2,300 kg on 269.5 m² at 36 km/h needs a lift coefficient of 1.37; 52 kW x 0.8 then gives about 95 km/h at sea level and 1.3 m/s of climb; aspect ratio 19.2 gives a glide of about 33 to 1 at 45 km/h.

## Sound
Synthesised in `si2_sound.js` (hum, blade swish, wind); no recordings.

Crew: shared kit, see CREDITS.md. Lettering: outlines of the font Bahnschrift, drawn into `decal.png`.
