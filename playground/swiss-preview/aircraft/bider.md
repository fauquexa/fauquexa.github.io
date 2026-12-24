# Blériot XI of Oskar Bider, 13 July 1913: sources, measurements, guesses

## Which machine
Bider flew the Alps in a tandem two-seat Blériot of the XI-2 pattern ("Langenbruck"), lost on 10 September 1913 at Kirchlindach. The Blériot XI-b in the
Swiss Museum of Transport (VHS-499) is the replacement he fetched from Paris in December 1913. The engine of the Alpine flight survives there (VHS-494): Gnome
seven-cylinder no. 2381, 80 hp, which Bider had fitted in April 1913 in place of the 70 hp one. The model therefore has the 80 hp engine.
- Aircraft record: https://sammlung.verkehrshaus.ch/en/collection/item/118258/ (840 x 1100 x 287 cm, 22.64 m2, 320 / 530 kg, 105 km/h, 3500 m, 250 km)
- Engine record: https://sammlung.verkehrshaus.ch/en/collection/item/119548/ (80 hp, 1200 rpm, 86.6 kg)

## Photographs (private comparison only; no pixel of them is in the model)
Bider's own machine:
- Oskar Bider 1913 Bern.jpg, Wikimedia Commons, public domain: in flight from below (gear, wing plan, crosses under the wing, tail)
- 25. April 1913, Oskar Bider landet auf dem Gitterli, Liestal, Arnold Seiler-Rudin, Commons, CC BY-SA 4.0: side (body, cabane, rudder cross, skid)
- Oskar Bider oskar-bider flug-g; Oscar Bider et son avion a Neuchatel (69PHO-4.1), E. Chiffelle, 1 Aug 1913; UBH Portr BS Bider O 1891 1, 4, 5, 6, 7; Pau - Ecole Bleriot - L'Aviateur Bider au volant: Commons, public domain
Other machines, only for construction: Replica Bleriot XI-2 "Pegoud" F-AZPG (Commons, three pictures, CC BY-SA 2.0); 1914 Bleriot XI-2, Musee de l'air (CC BY-SA 2.0);
Bleriot XI-2.JPG, Mikael Restoux (CC BY 2.5); Bleriot XI Thulin A, Mikael Carlson, OTT 2013, Julian Herzog (CC BY 4.0); Guillaux 1914 (public domain); Flugzeugsternmotor Berliot XI, Erkaha (CC BY-SA 4.0).

## Measured on the photographs (bundle adjustment over five pictures, length 8.4 m as scale)
Half span 5.45 m, chord 2.13 m, propeller 2.55 m, wheels 0.69 m, track 1.56 m, body stations at 3.63, 4.38, 5.20, 6.00, 6.71, 7.46 m behind the hub.
Mean error of the landmarks, as a share of the aircraft's longer dimension in the picture: Bern 0.39 % (22 points), Liestal 0.45 % (11), replica 0.33 % (32), 0.26 % (28), 0.35 % (30).
Left out: Bern, wing and body crossing (no real point) and one wire end; Liestal, upper beam end (hidden); replica, points of the deflected rudder. With them: 0.64 % (Bern), 0.73 % (Liestal).

## Detail list
- [x] open ash lattice behind the rear seat with crossed wires; cover only in front, sheet metal to the front seat, linen behind
- [x] translucent linen, ribs and spars show against the sun; tapes, water marks, castor oil
- [x] wing warping: the skin twists behind the front spar, the lower wires go with it; no ailerons
- [x] one-piece fixed tailplane with elevator flap and raked tips (Bern photograph; NOT the turning tips of the early XI)
- [x] four-legged cabane, lower pylon, wires with constant screen width at distance
- [x] castoring wheels on sliding sleeves with rubber cords, pressed square frame before the engine, curved tail skid
- [x] rotary engine turns with the propeller; laminated wooden propeller; tank behind the engine
- [x] white cross on a disc on both rudder sides and under both wings
- [x] pilot in front seat, rear seat empty; cloche wheel, foot bar, revolution counter, altimeter, watch, compass, map

## Deduced or invented
Red of the discs and all colours (the photographs are black and white); arrangement and faces of the instruments and the map; everything inside the cockpit apart from wheel
and rim; wire diameters; the linen's seams; stains; drag, power curve, roll rate, stall speed (see bider_flight.js). The pilot is an ordinary aviator of 1913 from the shared figures, no portrait.

## Sound
Firing: loops v8_low.wav and v8_high.wav (CC0, see p1.md) at the firing frequency of seven cylinders; turning cylinders, propeller, blip switch and wind are synthesis.

## Round 2 corrections (from photographs of Bider in his seat, Pau 1913, and of the 80 hp machine)
Dark leather hood with a window each side, front cabane legs through the deck in leather boots, rear legs on a bolted bracket outside the seam, sheet metal beside the engine swelling out in one piece with the side, slender front frame with rounded corners, soft cap with round goggles and moustache (own meshes, no portrait), wood strip along the rear cloth. The boots and the shape of the bracket are inferred, not legible in the photographs.

Round 3: cowling deck laps over the side sheet and is riveted through; bolted fork at the rear cabane feet; dull, oil-streaked sheet with riveted joints; softer cap; fingers round the control wheel; rudder faces rebuilt flat; hood with its own levels of detail.

Unexplained remainder: in the Bern overlay the wing tip on the left and the rudder outline of the model lie visibly outside the photograph. Wing bend, warping and the lens are possible causes, none is proven; the points measured there are inside the figures given above.

Round 4: battens over the joints deck/side and side/belly (no light through the seams from inside), rim and window bindings as a part of their own with finer levels, cap with its own lining, one-piece flying suit in one colour, thicker scarf, leather band painted to the deck edge. The joints were checked from the pilot's eye against a green background with wings, wires and pilot hidden.

Round 5: leather closed from the hood's rear corners to the rim and the longeron, the inner binding runs to the longeron, the flying suit is one closed surface without the kit's zip, belt and pockets (kit functions replaced at run time in bider.py, shared file unchanged), plainer lettering on the map.

Round 6: the pilot wears a knee-length leather flying coat of its own (tools/aircraft/bider_coat.py: one closed surface, buttoned front, collar, belt, cuffs) over trousers in a second tone; it replaces the crew kit's cloth and the round 5 suit for this aircraft only. The clothing is assumed: the reference photographs at hand are too coarse to show it. Leather has its own shading in bider.js. The rim tube's joint has a leather wrap, the hood's rear corner a rolled edge.

Round 7: pinhole at the hood's rear lower corners closed (the leather runs on behind the hood sheet), ends of the rim wraps straight, near level's triangle budget 106,000 before the shared parts.
