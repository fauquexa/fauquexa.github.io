# kits/*.json (facade styles of a town or region, made from photos) -> citykits.js.   python tools/citykits.py   (checks every value)
import json, glob, os, sys
BASE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
NUM = dict(SH=(2.2, 5.5), ww=(.4, 6), wh=(.4, 4.5), sill=(0, 2), base=(0, 99), bay=(1.6, 7), maxG=(1, 5), shut=(0, 1), ov=(0, 2.5), balc=(0, 3), rail=(0, 3), wp=(0, 10), gf=(0, 4), sur=(0, .35), head=(0, 3), band=(0, 2), corn=(0, 1.2), quoin=(0, 1),
  bar=(0, 3), strip=(0, 1), blind=(0, 1), top=(.5, 1), w=(.1, 10), y0=(0, 2100), y1=(0, 2100), bl=(1.5, 10), bs=(1, 20), flowers=(0, 1), gdeco=(0, 3), flat=(0, 1), shop=(0, 1), pairs=(0, 1))
COL = ['plaster', 'wood', 'sc', 'frame', 'trim', 'gfc', 'spc']
hx = lambda c: int(c.lstrip('#'), 16)
def build(extra={}):
    """all kits (extra: {tag: file} instead of or besides kits/<tag>.json); stops with a list of mistakes"""
    out = {}; bad = []; F = {os.path.basename(f)[:-5]: f for f in glob.glob(BASE + '/kits/*.json')}; F.update(extra)
    for tag, f in sorted(F.items()):
        for row in json.load(open(f, encoding='utf8'))['styles']:
            o = {'ck': tag}; t = row.get('type'); nm = f"{tag} {row.get('name')}"
            if t not in (0, 1, 2, 3, 6, 7, 9): bad.append(f'{nm}: type {t}'); continue
            for k, v in row.items():
                if k in ('type', 'name', 'ref'): continue
                try:
                    if k in NUM: a, b = NUM[k]; assert a <= v <= b, f'allowed {a}..{b}'; o[k] = v
                    elif k in COL: o[k] = hx(v)
                    elif k == 'pal': assert 1 <= len(v) <= 8, '1..8 colours'; o[k] = [hx(c) for c in v]
                    elif k == 'roofs': o[k] = [[int(m), [hx(c) >> 16, hx(c) >> 8 & 255, hx(c) & 255]] for m, c in v]; assert all(0 <= q[0] <= 6 for q in o[k]), 'roof material 0..6'
                    elif k == 'fl': assert len(v) == 2; o[k] = v
                    else: raise AssertionError('unknown property')
                except Exception as e: bad.append(f'{nm}: {k} = {v}: {e}')
            if o.get('ww', 1) * 1.1 > o.get('bay', 3) - .2: bad.append(f'{nm}: ww too wide for bay (ww * 1.1 must be under bay - 0.2)')
            if o.get('sill', .95) + o.get('wh', 1) * 1.08 > o.get('SH', 2.7) - .25: bad.append(f'{nm}: sill + wh too high for the storey SH')
            o.setdefault('base', 99); o.setdefault('plaster', o.get('pal', [0xd8d2c2])[0]); out.setdefault(t, []).append([row['name'], o])
    for t, l in out.items():
        if len(l) > 230: bad.append(f'type {t} has {len(l)} styles, at most 230 (256 rows per type, up to 23 built in)')
    if bad: sys.exit('\n'.join(bad))
    return '// made by tools/citykits.py from kits/*.json, do not edit\nexport const CITYKITS = {\n' + ''.join(f'  {t}: [\n' + ''.join('    ' + json.dumps(q, ensure_ascii=False, separators=(',', ':')) + ',\n' for q in l) + '  ],\n' for t, l in sorted(out.items())) + '};\n'
if __name__ == '__main__': s = build(); open(BASE + '/citykits.js', 'w', encoding='utf8', newline='\n').write(s); print(s.count('"ck"'), 'styles')
