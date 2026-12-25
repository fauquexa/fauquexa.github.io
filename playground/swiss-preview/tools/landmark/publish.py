"""Puts finished landmarks into the game: copies <work>/<id>/out/<id>.lm (and its .webp decal) to landmarks/ and writes landmarks/index.js from the file headers.
  python publish.py <work folder> <id> [<id> ...]     landmarks that are already in the game stay"""
import sys, os, gzip, json, struct, shutil, hashlib
L = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../landmarks')
def head(f):
    b = gzip.open(f).read(); assert b[:4] == b'LMK1', f; n = struct.unpack('<I', b[4:8])[0]; return json.loads(b[8:8 + n])
def clean(t):     # a name that a builder read with the wrong character set ('ZÃ¼rich')
    try: return t.encode('cp1252').decode('utf8') if 'Ã' in t else t
    except UnicodeError: return t
def main(work, *ids):
    for i in ids:
        o = f'{work}/{i}/out/{i}'; J = head(o + '.lm'); assert J['id'] == i
        shutil.copyfile(o + '.lm', f'{L}/{i}.lm')
        if J['decal']: shutil.copyfile(o + '.webp', f'{L}/{i}.webp')
    rows = []; own = {}
    for f in sorted(x for x in os.listdir(L) if x.endswith('.lm')):
        J = head(f'{L}/{f}'); h = hashlib.sha1(open(f'{L}/{f}', 'rb').read())
        if J['decal']: h.update(open(f'{L}/{f[:-3]}.webp', 'rb').read())
        for r in J['replaces']: k = tuple(r); assert k not in own, (k, own.get(k), f); own[k] = f     # one building, one landmark
        rows.append('  ' + json.dumps(dict(id=J['id'], name=clean(J['name']), E=J['E'], N=J['N'], r=round(J['r'], 1), v=h.hexdigest()[:8], hide=J['replaces'], at=J['at'], credits=clean(J['credits'])), ensure_ascii=False, separators=(',', ':')))
    p = f'{L}/index.js'; t = open(p, encoding='utf8').read(); a = t.index('export const LANDMARKS'); b = t.index('export const HIDE')
    open(p, 'w', encoding='utf8', newline='\n').write(t[:a] + 'export const LANDMARKS = [\n' + ',\n'.join(rows) + (',\n' if rows else '') + '];\n' + t[b:]); print(len(rows), 'landmarks,', sum(os.path.getsize(f'{L}/{x}') for x in os.listdir(L)) // 1024, 'kB')
main(*sys.argv[1:])
