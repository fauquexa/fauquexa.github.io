"""Far-forest overview: 4x4 km blocks aggregated from the 1 km forest tiles -> data/forest/blocks/EEEE-NNNN.bin (+ index.json)

  python forest_blocks.py            rebuild every block that has at least one finished tile (fast: local files only)

Used by forest.js beyond ~6 km so forests continue to the horizon with ~1 draw call per 16 km2.
File (gzip, little-endian): "FSB1" u16 E_km u16 N_km (SW corner, multiples of 4) u16 G(129) u16 C(128) f32 cell(31.25) i32 gmin(dm)
  i16 ground[G*G] (dm - gmin, delta along rows)  u8 canopy[G*G] (0.25 m; 255 = no data)  u8 cover[C*C]  u8 conifer[64*64]
  u8 rgb[64*64*3] (canopy photo colour)          row 0 = north
"""
import os, sys, gzip, struct, json
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
TILES = os.path.normpath(os.path.join(HERE, '..', 'data', 'forest', 'tiles'))
OUT = os.path.normpath(os.path.join(HERE, '..', 'data', 'forest', 'blocks'))
B, G, C = 4, 129, 128


def read_tile(path):
    b = gzip.decompress(open(path, 'rb').read())
    magic = b[:4]
    _, Ek, Nk, n, g, c, cell, gmin = struct.unpack('<4sHHIHHfi', b[:24])
    o = 24 + 128 + 5 * n + (2 * n if magic == b'FST4' else 0)
    gr = (np.cumsum(np.frombuffer(b[o:o + 2 * g * g], '<i2').reshape(g, g).astype(np.int32), axis=1) + gmin) / 10.0; o += 2 * g * g
    can = np.frombuffer(b[o:o + g * g], 'u1').reshape(g, g); o += g * g
    cov = np.frombuffer(b[o:o + c * c], 'u1').reshape(c, c); o += c * c
    con = np.frombuffer(b[o:o + (c // 2) ** 2], 'u1').reshape(c // 2, c // 2); o += (c // 2) ** 2
    rgb = np.frombuffer(b[o:o + 64 * 64 * 3], 'u1').reshape(64, 64, 3) if magic == b'FST4' else None
    return gr, can, cov, con, rgb


def build(Eb, Nb, have):
    gr = np.zeros((G, G)); can = np.full((G, G), 255, np.uint8)
    cov = np.zeros((C, C), np.uint8); con = np.full((64, 64), 128, np.uint8); rgb = np.zeros((64, 64, 3), np.uint8); rgb[:] = (45, 62, 40)
    gvalid = np.zeros((G, G), bool); anyc = False
    for dx in range(B):
        for dn in range(B):
            t = f'{Eb + dx}-{Nb + dn}'
            if t not in have: continue
            g1, c1, v1, n1, r1 = read_tile(os.path.join(TILES, t + '.bin'))
            r0 = (B - 1 - dn) * 32; c0 = dx * 32                      # block row 0 = north
            gr[r0:r0 + 33, c0:c0 + 33] = g1[::2, ::2]; gvalid[r0:r0 + 33, c0:c0 + 33] = True
            can[r0:r0 + 33, c0:c0 + 33] = np.minimum(c1[::2, ::2], 254)
            cov[(B - 1 - dn) * 32:(B - dn) * 32, dx * 32:(dx + 1) * 32] = v1.reshape(32, 4, 32, 4).mean(axis=(1, 3)).astype(np.uint8)
            con[(B - 1 - dn) * 16:(B - dn) * 16, dx * 16:(dx + 1) * 16] = n1.reshape(16, 4, 16, 4).mean(axis=(1, 3)).astype(np.uint8)
            if r1 is not None: rgb[(B - 1 - dn) * 16:(B - dn) * 16, dx * 16:(dx + 1) * 16] = r1.reshape(16, 4, 16, 4, 3).mean(axis=(1, 3)).astype(np.uint8)
            anyc |= bool(v1.max() > 90)
    if not anyc: return None
    gmin = int(np.floor(gr[gvalid].min() * 10))
    gi = np.where(gvalid, np.round(gr * 10) - gmin, 0).astype(np.int32)
    gdel = np.diff(gi, axis=1, prepend=0).astype('<i2')
    raw = b'FSB1' + struct.pack('<HHHHfi', Eb, Nb, G, C, 4000.0 / (G - 1), gmin) + gdel.tobytes() + can.tobytes() + cov.tobytes() + con.tobytes() + rgb.tobytes()
    return gzip.compress(raw, 9)


def main():
    os.makedirs(OUT, exist_ok=True)
    have = {f[:-4] for f in os.listdir(TILES) if f.endswith('.bin')}
    blocks = sorted({(int(t[:4]) // B * B, int(t[5:]) // B * B) for t in have})
    idx = {}
    for Eb, Nb in blocks:
        data = build(Eb, Nb, have)
        if data is None: continue
        name = f'{Eb}-{Nb}'
        with open(os.path.join(OUT, name + '.tmp'), 'wb') as f: f.write(data)
        os.replace(os.path.join(OUT, name + '.tmp'), os.path.join(OUT, name + '.bin')); idx[name] = len(data)
    with open(os.path.join(OUT, 'index.json'), 'w') as f: json.dump({'v': 1, 'blocks': idx}, f, separators=(',', ':'))
    print(len(idx), 'blocks', sum(idx.values()) // 1024, 'KB')


if __name__ == '__main__':
    main()
