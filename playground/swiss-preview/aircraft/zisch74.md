# Zisch 74

Planing-foil boat designed by Felix Wankel, built by the Pilatus works in 1974; one made. A boat, not an aircraft.

## Sources
- German Wikipedia, "Gleitkufenboot": https://de.wikipedia.org/wiki/Gleitkufenboot (builder, year, slotted planing foils, air fin at the rear, 250 PS, over 100 km/h, self-righting, Lake Lucerne)
- der-wankelmotor.de, page "Zisch 74": https://der-wankelmotor.de/Wasserfahrzeuge/TES/Zisch-74/zisch-74.html (Daimler-Benz four-rotor M950 KE409 throttled to 250 PS, Lake Constance trials; also shows Wankel's own arrangement drawing no. 3.3136, 1:25)
- Photographs, used for measuring and comparison only; no pixel of them is in the model or its paint:
  - "Zisch 74 im Technoseum" by Torana, CC BY-SA 3.0, https://commons.wikimedia.org/wiki/File:Zisch_74_im_Technoseum.jpg
  - "Zisch-74.jpg" (Lindau harbour, 16 July 2006) by HDP, own work, CC BY-SA 2.5, https://commons.wikimedia.org/wiki/File:Zisch-74.jpg

  - Lake photograph at speed (author and rights not stated on the page), page "Zisch 74" of der-wankelmotor.de: looked at for the spray only
- Wankel's arrangement drawing no. 3.3136: rights status unknown (author Felix Wankel, died 1988, so treated as protected). Dimensions and outline were measured from it; the drawing itself is not in the project and must not be published.

## Outline check (intersection over union)
| view | value | reference |
|---|---|---|
| side | 0.944 | drawing, hull, canopy and fin only |
| top | 0.917 | drawing |
| front | 0.801 | drawing; the foils of the real boat sit about 7 cm lower than drawn, the photographs were followed |
| museum | 0.914 | photograph (0.928 with the picture centre moved by 10 px) |
| Lindau | 0.950 | photograph, area below the hull ends left out |

Photograph outlines were traced by hand, about 0.01 to 0.02 uncertain.

## Documented
Length 6.90 m, height 1.58 m, foils 1600 x 90 mm, three at each corner, 5.00 m apart, track 2.12 m (drawing). Shape, frames, fittings, paint, badge and lettering: photographs. Where drawing and photographs differ (foils 7 cm lower, air fin 4 cm lower, keel fin instead of a long centre skid, canopy slightly fuller, tail slightly lower) the photographs win.

## Estimated
Mass, draught, lift-off speed, drag, turning circle, propeller speed and pitch, steering angle. Marked "est" in `zisch74_flight.js`.

## Invented
Instrument panel, floor, cover over the engine, seat cushions, the people and their clothing (shared kit `accrew2.py`, `crew.js`: other people on every trip), the shape of the shutters in the air intake (their existence is documented), underside details of the drive.

## Sound
No recording of this boat, nor one with a confirmed rotary engine under a publishable licence, was found. The loops are made by `tools/aircraft/rotaryloops.py`:
- `sound/zisch_low.wav`, `sound/zisch_high.wav`: from "Drift race car, Donut" by OroborosNZ, https://freesound.org/s/662820/, CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/); changed: pitch evened out, looped. Recorded at a drift event known for rotary cars; the recordist does not name the car, so the rotary engine is likely but NOT confirmed.
- `sound/zisch_water.wav`: from "outboard motor boat onboard high speed" by kyles, https://freesound.org/s/637744/, CC0; changed: engine tones removed, looped.
