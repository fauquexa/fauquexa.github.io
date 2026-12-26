# SAAC-23: sources, what is documented and what is guessed

**Which aircraft**: the business jet that the Swiss American Aviation Corporation (SAAC, founded 1960) had designed at Altenrhein around the wing of the FFA P-16, in the form of the company's own model, artwork and wooden mock-up of about 1961. It was **never finished in Switzerland**: the project moved to Wichita in 1962 and flew there, redesigned, as the Learjet 23 on 7 October 1963.

**Where the Swiss design differs from the Learjet 23** (all seen on the company's pictures):
- the tailplane crosses the fin low down, as on the P-16; the Learjet has a T-tail,
- long pointed fillet ahead of the fin without the Learjet's air intake; one keel fin on the centreline,
- one large oval cabin window on each side; the Learjet has two on the starboard side,
- small flat fins outboard at the tail of the tip tanks,
- wire aerial from a T-shaped mast on the cabin roof to the fin.

**Sources** (looked at and measured, nothing copied): The Museum of Flight, Seattle, digital collections (digitalcollections.museumofflight.org), Lear papers: three photographs of the company's model, one artwork with the registration N63L, two colour paintings, photographs of the mock-up and of its cockpit. Learjet 23 photographs on Wikimedia Commons for structure and small parts. Figures: https://en.wikipedia.org/wiki/Learjet_23 .

**Alignment**: the cameras of four pictures were solved together (scale: span over the tanks 10.84 m), then the shape was corrected. Overlap of the outlines (intersection over union) and mean error of the model's landmarks in per cent of the length in the picture:

| picture | overlap, first round | overlap now | landmarks, all points: first round | now |
|---|---|---|---|---|
| model, front port (4926) | .947 | .9485 | .76 (18) | .69 |
| model from above, rear (4932) | .946 | .9505 | .58 (22) | .62 |
| model, front and above (4930) | .942 | .9455 | .92 (20) | .99 |
| artwork N63L (4931) | .932 | .922 | .90 (20) | .98 |

Measure: overlap of at least .95, or landmarks better than .4 per cent. **Only 4932 meets it, just; the other three do not.** In the second round sixteen shape parameters (nose length and height, tail, tip tanks, tail surfaces, pods) and the four cameras were fitted together to the outlines, with the artwork weighted at a quarter. So the overlap is the quantity that was optimised, not an independent test; the landmarks were not used in that fit, and they became better on one picture and slightly worse on three. No landmark is left out of the figures above. The largest single errors are the front corner of the fin tip (4930: 6.1 per cent), the pod's rear edge (4926: 4.2) and the foot of the windscreen (4932: 2.9).

The fit gave a nose 7 cm longer, a fin 5 cm lower and tanks about 6 per cent slimmer. The fit wanted the tanks 4 cm further out; 1.3 cm was taken, because the published span of 10.84 m comes first.

**Documented**: outline of body, wing, tanks, tail, engine pods; windscreen in two curved panes with one centre post; window, cabin door in two halves on the port side; twin main wheels, single nose wheel, long nose door on the port side; cockpit layout (arched panel, slim centre pedestal, high side consoles) from the mock-up.

**Derived**: aerofoil and flaps from the P-16 family; engines General Electric CJ610 and masses from the Learjet 23; wheel size between model and artwork.

**Guessed**: undercarriage kinematics and struts (shape of leg door and linkage after photographs of early Learjet 23s), panel joints, rivet rows, stencils, access doors, spoilers, instruments and their order, cabin furniture and colours, small probes and aerials below, wicks.

**Paint**: `painting` = blue, white and red of the two company paintings. `model` = the company's model with "SAAC 23" and N63L; its pictures are black and white, the dark blue is a guess.

**Flight data** `saac23_flight.js`: [L] Learjet 23, [M] measured on this model, `est` estimated. Built length 12.2 m, wing area with centre part 20.7 m² (Learjet 23: 21.5 m²).

**Sound**: recorded loops `jet_whine.wav` and `jet_roar.wav` (see CREDITS.md), not a recording of a CJ610.
