# Morane-Saulnier D-3801: sources, credits, what is documented and what is guessed

Swiss development of the French M.S.406, built by the Dornier works at Altenrhein (Doflug) and by SWS at Schlieren; 207 aircraft by 1945 and 17 more from spares in 1947-48, engine Hispano-Suiza 12Y-51 built by Saurer. Out of service in 1959.

## Figures
Span 10.61 m, length 8.17 m, wing area 17.1 m2, 2124 / 2725 kg, 535 km/h, 1200 km: https://all-aero.com/2025/02/20/morane-saulnier-ms-412-d-3801 , https://www.historyofwar.org/articles/weapons_morane_saulnier_MS412_D3801.html ; 1,060 hp, ceiling 10,800 m, stalling speeds (those of the M.S.406), tail wheel instead of the first two aircraft's skid: https://en.wikipedia.org/wiki/Morane-Saulnier_M.S.406 , https://de.wikipedia.org/wiki/Morane-Saulnier_MS.406 . One source gives 1,050 hp and 523 km/h. Values marked `est` in `morane_flight.js` are estimates.

## Shape
Outlines were measured on "Morane-Saulnier M.S.406 C1 3-view.svg" by Kaboldy (Wikimedia Commons, CC BY-SA 3.0) and corrected for the Swiss version on photographs. The drawing has the retractable radiator of the French aircraft; the fixed duct here, the six ejector stubs a side, side intakes, scoops, ribbed oil cooler and the three-blade propeller with two white bands follow the photographs. Dihedral (measured lower than drawn), compressed legs, tail wheel and propeller diameter (3.1 m) were read off fitted photographs, to a few centimetres.

Photographs looked at and measured (Wikimedia Commons, not copied into the model): J-276 at Dübendorf, André Gerwing Collection, CC BY-SA 4.0; HB-RCF / J-143 by Julian Herzog, CC BY 4.0, Alan Wilson, CC BY-SA 2.0, Stefan Krause, FAL, Kogo, GFDL, Tony Hisgett, CC BY 2.0; SDASM Archives; ETH Library, Ans 05035-081, CC0. Also https://afterburner.com.pl/?p=5652 .

## Paint, drawn by code
- J-276: neutrality markings of autumn 1944 (white nose, red and white bands round rear fuselage and wings, white tips) as the aircraft wears them in the museum.
- J-143: aircraft HB-RCF, flying again since 2000, in olive green over grey-blue. Its sponsor sticker is left out.

## Guessed
Cockpit layout and instruments, inside of the wheel bays, underside panel joints, stencil texts, wear, blade twist, rib and stringer spacing. Guns are closed shapes only.

## Sound
No free recording of a Hispano-Suiza 12Y was found. `morane_sound.js` plays the CC0 loops `sound/v8_low.wav` and `sound/v8_high.wav` (six-cylinder Proctor recordings by craigsmith, see p1.md) at the firing frequency of one bank and of both banks, with synthetic propeller and wind.

## Checked
Triangles near / middle / far: about 119,600 / 39,100 / 7,600 without pilot. Overlap with the drawing: side 0.94 (radiator left out), top 0.98, front 0.77 (dihedral follows the photographs, not the drawing). Overlap with fitted photographs: 0.963, 0.970, 0.950.
