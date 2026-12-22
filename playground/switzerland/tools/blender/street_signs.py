"""SSV sign table shared by street_atlas.py (system Python) and build_street_kit.py (Blender). Pure data.

name: (shape, W, H, SSV number, title, SVG diagram (Wikimedia Commons, public domain; None = procedural), mirror, OSM / rule)
Sizes: Normalformat innerorts (SSV Anhang 1): triangles side 90 cm, discs 60 cm, STOP 60 cm, 3.03 50 cm square
(diagonal 70.7), info squares 50 cm, rectangles 50 x 70, zone 50 x 70 / 70 x 50.
"""
import math

T90 = 0.90 * math.sqrt(3) / 2
SIGNS = {
    # 1. danger (Gefahrensignale)
    'curve_r': ('tri', 0.90, T90, '1.01', 'Rechtskurve', 'CH-Gefahrensignal-Linkskurve', True, 'rule: bend radius < 80 m ausserorts'),
    'curve_l': ('tri', 0.90, T90, '1.02', 'Linkskurve', 'CH-Gefahrensignal-Linkskurve', False, 'rule: bend radius < 80 m ausserorts'),
    'slippery': ('tri', 0.90, T90, '1.05', 'Schleudergefahr', 'CH-Gefahrensignal-Schleudergefahr', False, 'hazard=slippery'),
    'descent': ('tri', 0.90, T90, '1.10', 'Gefaehrliches Gefaelle', 'CH-Gefahrensignal-Gefaehrliches_Gefaelle', False, 'incline <= -10 %'),
    'ascent': ('tri', 0.90, T90, '1.11', 'Starke Steigung', 'CH-Gefahrensignal-Starke_Steigung', False, 'incline >= 10 %'),
    'rockfall': ('tri', 0.90, T90, '1.13', 'Steinschlag', 'CH-Gefahrensignal-Steinschlag_(1)', False, 'hazard=falling_rocks; rule: road under a cliff'),
    'roadworks': ('tri', 0.90, T90, '1.14', 'Baustelle', 'CH-Gefahrensignal-Baustelle', False, 'highway=construction (events)'),
    'crossing_ahead': ('tri', 0.90, T90, '1.22', 'Fussgaengerstreifen', 'CH-Gefahrensignal-Fussgaengerstreifen', False, 'zebra ausserorts / > 50 km/h'),
    'children': ('tri', 0.90, T90, '1.23', 'Kinder', 'CH-Gefahrensignal-Kinder', False, 'amenity=school / kindergarten within 100 m of the road'),
    'cattle': ('tri', 0.90, T90, '1.25', 'Tiere', 'CH-Gefahrensignal-Tiere', False, 'hazard=animal_crossing / cattle; rule: alp roads, cattle grids'),
    'wildlife': ('tri', 0.90, T90, '1.24', 'Wildwechsel', 'CH-Gefahrensignal-Wildwechsel', False, 'hazard=animal_crossing (deer); rule: forest edge ausserorts'),
    'twoway': ('tri', 0.90, T90, '1.26', 'Gegenverkehr', 'CH-Gefahrensignal-Gegenverkehr', False, 'oneway ends into two-way'),
    'signals_ahead': ('tri', 0.90, T90, '1.27', 'Lichtsignale', 'CH-Gefahrensignal-Lichtsignale', False, 'traffic_signals behind a bend ausserorts'),
    'danger': ('tri', 0.90, T90, '1.30', 'Andere Gefahren', 'CH-Gefahrensignal-andere_Gefahren', False, 'with a Zusatztafel'),
    # 2. regulatory (Vorschriftssignale)
    'novehicles': ('disc', 0.60, 0.60, '2.01', 'Allgemeines Fahrverbot', 'CH-Vorschriftssignal-Allgemeines_Fahrverbot', False, 'motor_vehicle=no + vehicle=no (+ sub_zubringer)'),
    'noentry': ('disc', 0.60, 0.60, '2.02', 'Einfahrt verboten', 'CH-Vorschriftssignal-Einfahrt_verboten', False, 'oneway exit end'),
    'nomotor': ('disc', 0.60, 0.60, '2.13', 'Verbot fuer Motorwagen und Motorraeder', 'CH-Vorschriftssignal-Verbot_für_Motorwagen_und_Motorräder', False, 'motor_vehicle=no (alp / forest roads)'),
    'notrucks': ('disc', 0.60, 0.60, '2.07', 'Verbot fuer Lastwagen', 'CH-Vorschriftssignal-Verbot_für_Lastwagen', False, 'hgv=no'),
    'speed30': ('disc', 0.60, 0.60, '2.30', 'Hoechstgeschwindigkeit 30', 'CH-Vorschriftssignal-Höchstgeschwindigkeit', False, 'maxspeed change -> 30'),
    'speed50': ('disc', 0.60, 0.60, '2.30', 'Hoechstgeschwindigkeit 50', 'CH-Vorschriftssignal-Höchstgeschwindigkeit', False, 'maxspeed change -> 50'),
    'speed60': ('disc', 0.60, 0.60, '2.30', 'Hoechstgeschwindigkeit 60', 'CH-Vorschriftssignal-Höchstgeschwindigkeit', False, 'maxspeed change -> 60'),
    'speed80': ('disc', 0.60, 0.60, '2.30', 'Hoechstgeschwindigkeit 80', 'CH-Vorschriftssignal-Höchstgeschwindigkeit', False, 'maxspeed change -> 80'),
    'speed_end': ('disc', 0.60, 0.60, '2.53', 'Ende der Hoechstgeschwindigkeit', 'CH-Vorschriftssignal-Ende_der_Höchstgeschwindigkeit', False, 'end of a lowered limit'),
    'noovertaking': ('disc', 0.60, 0.60, '2.44', 'Ueberholen verboten', 'CH-Vorschriftssignal-Überholen_verboten', False, 'overtaking=no'),
    'nostopping': ('disc', 0.60, 0.60, '2.49', 'Halten verboten', 'CH-Vorschriftssignal-Halten_verboten', False, 'parking:condition=no_stopping'),
    'noparking': ('disc', 0.60, 0.60, '2.50', 'Parkieren verboten', 'CH-Vorschriftssignal-Parkieren_verboten', False, 'parking:lane=no_parking'),
    'keepright': ('disc', 0.60, 0.60, '2.34', 'Hindernis rechts umfahren', 'CH-Vorschriftssignal-Hindernis_rechts_umfahren', False, 'traffic islands'),
    'roundabout': ('disc', 0.60, 0.60, '2.41.1', 'Kreisverkehrsplatz', 'CH-Vorschriftssignal-Kreisverkehrsplatz', False, 'junction=roundabout entries (under 3.02)'),
    'cycle': ('disc', 0.60, 0.60, '2.60', 'Radweg', 'CH-Vorschriftssignal-Radweg', False, 'highway=cycleway'),
    'footpath': ('disc', 0.60, 0.60, '2.61', 'Fussweg', 'CH-Vorschriftssignal-Fussweg', False, 'highway=footway / path with foot=designated'),
    'footcycle': ('disc', 0.60, 0.60, '2.63.1', 'Gemeinsamer Rad- und Fussweg', 'CH-Vorschriftssignal-Gemeinsamer_Rad-_und_Fussweg', False, 'foot=designated + bicycle=designated'),
    'buslane': ('disc', 0.60, 0.60, '2.64', 'Busfahrbahn', 'CH-Vorschriftssignal-Busfahrbahn', False, 'busway / lanes:bus'),
    'zone30': ('rect', 0.50, 0.70, '2.59.1', 'Zonensignal (30)', 'CH-Vorschriftssignal-Zonensignal-1', False, 'zone:maxspeed=CH:30 entry'),
    'zone30_end': ('rect', 0.50, 0.70, '2.59.2', 'Ende Zonensignal (30)', 'CH-Vorschriftssignal-Ende-Zonensignal-1', False, 'zone exit'),
    'zone20': ('rect', 0.70, 0.50, '2.59.5', 'Begegnungszone', 'CH-Vorschriftssignal-Begegnungszone-1', False, 'highway=living_street / zone 20'),
    # 3. priority (Vortrittssignale)
    'stop': ('oct', 0.60, 0.60, '3.01', 'Stop', 'CH-Vortrittssignal-Stop', False, 'highway=stop'),
    'giveway': ('tri_down', 0.90, T90, '3.02', 'Kein Vortritt', 'CH-Vortrittssignal-Kein_Vortritt', False, 'highway=give_way'),
    'mainroad': ('dia', 0.50 * math.sqrt(2), 0.50 * math.sqrt(2), '3.03', 'Hauptstrasse', 'CH-Vortrittssignal-Hauptstrasse', False, 'priority road after junctions'),
    'mainroad_end': ('dia', 0.50 * math.sqrt(2), 0.50 * math.sqrt(2), '3.04', 'Ende der Hauptstrasse', 'CH-Vortrittssignal-Ende_der_Hauptstrasse', False, 'priority road ends'),
    'side_road': ('tri', 0.90, T90, '3.05', 'Verzweigung mit Strasse ohne Vortritt', 'CH-Vortrittssignal-Verzweigung_mit_Strasse_ohne_Vortritt', False, 'side road joins ausserorts'),
    'prio_right': ('tri', 0.90, T90, '3.06', 'Verzweigung mit Rechtsvortritt', 'CH-Vortrittssignal-Verzweigung_mit_Rechtsvortritt', False, 'uncontrolled junction ausserorts'),
    # 4. information (Hinweissignale)
    'oneway': ('rect', 0.50, 0.57, '4.08', 'Einbahnstrasse', 'CH-Hinweissignal-Einbahnstrasse', False, 'oneway entry'),
    'deadend': ('rect', 0.50, 0.50, '4.09', 'Sackgasse', 'CH-Hinweissignal-Sackgasse', False, 'dead end entry'),
    'tunnel': ('rect', 0.50, 0.70, '4.07', 'Tunnel', 'CH-Hinweissignal-Tunnel', False, 'tunnel=yes, 150 m before'),
    'crossing': ('rect', 0.50, 0.70, '4.11', 'Standort eines Fussgaengerstreifens', 'CH-Hinweissignal-Standort_eines_Fussgängerstreifens', False, 'highway=crossing + crossing=marked/zebra'),
    'parking': ('rect', 0.50, 0.50, '4.17', 'Parkieren gestattet', 'CH-Hinweissignal-Parkieren_gestattet', False, 'amenity=parking entrance'),
    'hospital': ('rect', 0.50, 0.50, '4.14', 'Spital', 'CH-Hinweissignal-Spital', False, 'amenity=hospital access'),
    'motorway': ('rect', 0.50, 0.70, '4.01', 'Autobahn', 'CH-Hinweissignal-Autobahn', False, 'motorway entry'),
    # 5. additional panel
    'sub_zubringer': ('rect', 0.60, 0.20, '5.xx (Art. 63)', 'Zusatztafel Zubringerdienst gestattet', None, False, 'with 2.01 / 2.13: access=destination'),
}

# dynamic (runtime-text) faces: geometry + blank default cell; the app draws the real text with signface rules
DYN = {
    # part: (family, scheme, dir, lines)
    **{f'wegweiser_{sc}_{d}{n}': ('wegweiser', sc, d, n) for sc in ('blue', 'white', 'green') for d in ('R', 'L') for n in (1, 2)},
    **{f'streetname_{sc}': ('streetname', sc, None, 1) for sc in ('blue', 'brown', 'white')},
    **{f'business_{sc}_{d}': ('business', sc, d, 1) for sc in ('white', 'brown') for d in ('R', 'L')},
    **{f'advance_{sc}': ('advance', sc, None, 0) for sc in ('blue', 'white')},
}
