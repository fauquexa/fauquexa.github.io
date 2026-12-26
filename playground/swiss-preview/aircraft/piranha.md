# ALR Piranha 6 (never built)

Light single-engine fighter with canard wings, designed around 1980 by the Zurich group ALR. Only drawings, wind tunnel models, a flying model and a cockpit mock-up existed.

**Version chosen: Piranha 6 with one Turbo-Union RB199 Mk 104.** It is the best documented one: side view with inside layout (drawing 4-0-70), top view (4-0-71) and a three-view with front view, all on the group's own site alr-aerospace.ch (addresses in the private reference folder). Piranha 2 is only used where noted.

Build: `python tools/aircraft/piranha.py`, `python tools/aircraft/piranha_livery.py`. Shape: `piranha_air.py`. Runtime: `piranha.js`, `piranha_flight.js`. One pixel of the drawings is 3.4236 mm.

## Documented
- Table of the company for this version: thrust 4,050 / 7,300 kgf, length 11.57 m, span 6.5 m, wing area 16 m2, empty 4,337 kg, internal fuel 2,014 kg, take-off 6,896 kg, Mach 1.9 at 11 km. The model measures span 6.44 m, wing area 16.1 m2, length 11.30 m to the nozzle lip.
- Drawings: outline from the side and from above, sections of the front view, canopy frame, place and shape of the intakes, saw tooth, flaperons, canard and its trailing-edge flap, fin, rudder, tube at the foot of the fin, wheels (size, track, base), the nose wheel to starboard of the centre line, wheel bays, arrester hook, laser window on the nose, air brakes at the rear.
- Cockpit mock-up photograph: large screen in the middle with keys below, round reserve instruments left, warning lights right, broad head-up display.
- White paint, black nose and Swiss cross on the fin: photograph of the flying model (Piranha 2).
- Light grey: title photograph of a display model.

## Derived
- Legs, doors, struts and the way the legs fold: from the positions of wheels and bays in the drawings; the build script prints how many points of the folded gear lie outside the bay.
- Nozzle: petals of the RB199 inside the drawn outline.
- Skin joints and rivets: as the Swiss works of the time built aluminium aircraft, laid along the frames and spars of the layout drawing.

## Free guess
- Lower colour edge, crosses on the wing and the number P-6 of the grey paint; all small stencils.
- Pilot's clothing, side consoles, warning panel texts, aerials, probes, position lights, fuel cap places.
- Speeds other than Mach 1.9, drag and handling figures in `piranha_flight.js` marked est.

The real design had a gun and wing tip rails for missiles. The model carries no weapons: the gun bulge is a closed fairing without a muzzle, the rails are plain.

## Alignment
Measured on the drawings, scale from the drawing sheets, legs, arrester hook, missiles and the sketched open air brake left out. Side view 4-0-70: overlap of the outlines .975. Top view 4-0-71: .981. The shape was built from these same drawings, so this shows how exactly they were followed and is not an independent test. The two drawings disagree about the tail: the nozzle ends 15 cm further forward in the top view than in the side view. The model follows the top view. The front view of the three-view sheet was only compared by eye. Published length 11.57 m, built 11.30 m as in the top view.
