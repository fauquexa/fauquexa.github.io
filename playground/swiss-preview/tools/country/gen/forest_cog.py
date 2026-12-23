"""Minimal Cloud-Optimized GeoTIFF window reader over HTTP range requests (no GDAL needed).

Reads only the internal tiles a window touches, from any overview level. Classic TIFF and BigTIFF,
compression none / deflate / LZW / JPEG, predictor 1-3. Used by forest_tile.py to read
  * the 1 m overview of swissSURFACE3D 0.5 m tiles (about 1/4 of the file instead of all of it)
  * a 1 km window of country-wide rasters (BAFU forest mixture rate) without downloading 170 MB.
"""
import io, struct, zlib, threading
import numpy as np
import requests
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
_TYPES = {1: ('B', 1), 2: ('c', 1), 3: ('H', 2), 4: ('I', 4), 6: ('b', 1), 7: ('B', 1), 8: ('h', 2), 9: ('i', 4),
          11: ('f', 4), 12: ('d', 8), 16: ('Q', 8), 17: ('q', 8)}


class COG:
    def __init__(self, url, session=None, head=65536):
        self.url, self.s = url, session or requests.Session()
        self.lock = threading.Lock()
        self.buf = self._get(0, head)
        self.tile_cache = {}
        bo = self.buf[:2]
        assert bo == b'II', 'big-endian TIFF not supported'
        magic = struct.unpack('<H', self.buf[2:4])[0]
        self.big = magic == 43
        off = struct.unpack('<Q', self.buf[8:16])[0] if self.big else struct.unpack('<I', self.buf[4:8])[0]
        self.levels = []
        while off:
            ifd, off = self._ifd(off)
            if ifd.get(254, [0])[0] & 4: continue      # mask IFDs
            self.levels.append(ifd)
        L0 = self.levels[0]
        self.W, self.H = L0[256][0], L0[257][0]
        sc, tp = L0.get(33550), L0.get(33922)
        self.res = sc[0] if sc else 1.0
        self.x0, self.y0 = (tp[3], tp[4]) if tp else (0.0, 0.0)
        nd = L0.get(42113)
        self.nodata = float(nd.strip('\x00')) if isinstance(nd, str) and nd.strip('\x00') else None

    def _get(self, a, n):
        r = self.s.get(self.url, headers={'Range': f'bytes={a}-{a + n - 1}'}, timeout=120)
        r.raise_for_status()
        return r.content

    def _bytes(self, a, n):
        if a + n <= len(self.buf): return self.buf[a:a + n]
        return self._get(a, n)

    def _ifd(self, off):
        if self.big:
            n = struct.unpack('<Q', self._bytes(off, 8))[0]; es, p, cnt_fmt, vsz = 20, off + 8, '<Q', 8
        else:
            n = struct.unpack('<H', self._bytes(off, 2))[0]; es, p, cnt_fmt, vsz = 12, off + 2, '<I', 4
        raw = self._bytes(p, n * es + vsz)
        tags = {}
        for i in range(n):
            e = raw[i * es:(i + 1) * es]
            tag, typ = struct.unpack('<HH', e[:4])
            cnt = struct.unpack(cnt_fmt, e[4:4 + vsz])[0]
            fmt, sz = _TYPES.get(typ, ('B', 1))
            data = e[4 + vsz:]
            if cnt * sz > vsz: data = self._bytes(struct.unpack(cnt_fmt, data)[0], cnt * sz)
            if typ == 2: tags[tag] = data[:cnt].decode('latin1')
            elif typ in (5, 10): tags[tag] = list(struct.unpack(f'<{2 * cnt}{"I" if typ == 5 else "i"}', data[:8 * cnt]))
            elif typ == 7: tags[tag] = data[:cnt]
            else: tags[tag] = list(struct.unpack(f'<{cnt}{fmt}', data[:cnt * sz]))
        nxt = struct.unpack(cnt_fmt, raw[n * es:n * es + vsz])[0]
        return tags, nxt

    def level_res(self, k):
        return self.res * self.W / self.levels[k][256][0]

    def _dtype(self, L):
        bps, sf = L[258][0], L.get(339, [1])[0]
        return np.dtype({(8, 1): 'u1', (8, 2): 'i1', (16, 1): '<u2', (16, 2): '<i2', (32, 1): '<u4', (32, 2): '<i4',
                         (32, 3): '<f4', (64, 3): '<f8'}[(bps, sf)])

    def _decode(self, L, raw):
        tw, th, spp = L[322][0], L[323][0], L.get(277, [1])[0]
        comp, pred, dt = L.get(259, [1])[0], L.get(317, [1])[0], self._dtype(L)
        if comp in (5, 7):         # LZW / JPEG: wrap the tile in a one-strip TIFF and let PIL (libtiff) decode it
            ents = [(256, 3, 1, tw), (257, 3, 1, th), (258, 3, 1, L[258][0]), (259, 3, 1, comp),
                    (262, 3, 1, L.get(262, [1])[0]), (273, 4, 1, 0), (277, 3, 1, spp), (278, 3, 1, th), (279, 4, 1, len(raw)),
                    (284, 3, 1, 1), (317, 3, 1, pred), (339, 3, 1, L.get(339, [1])[0])]
            extra = b''
            if 347 in L: ents.append((347, 7, len(L[347]), None)); extra = L[347]
            ents.sort()
            hdr = 8; ifd_sz = 2 + 12 * len(ents) + 4
            ext_off = hdr + ifd_sz; data_off = ext_off + len(extra)
            out = bytearray(b'II*\x00' + struct.pack('<I', 8) + struct.pack('<H', len(ents)))
            for tag, typ, cnt, val in ents:
                if tag == 273: val = data_off
                if tag == 347: out += struct.pack('<HHII', tag, typ, cnt, ext_off); continue
                out += struct.pack('<HHI', tag, typ, cnt) + (struct.pack('<HH', val, 0) if typ == 3 else struct.pack('<I', val))
            out += b'\x00\x00\x00\x00' + extra + raw
            im = Image.open(io.BytesIO(bytes(out)))
            if comp == 7 and spp == 3: im.draft('RGB', im.size)
            a = np.array(im)
            if a.dtype != dt and comp != 7: a = a.astype(dt)
            return a.reshape(th, tw, spp) if spp > 1 else a.reshape(th, tw)
        if comp == 1: b = raw
        elif comp in (8, 32946): b = zlib.decompress(raw)
        else: raise ValueError(f'compression {comp} not supported')
        if pred == 3:              # floating-point predictor: byte-wise diff, then bytes shuffled MSB first
            sz = dt.itemsize
            a = np.frombuffer(b, np.uint8).reshape(th, tw * spp * sz)
            a = np.cumsum(a, axis=1, dtype=np.uint8)
            a = a.reshape(th, sz, tw * spp)[:, ::-1, :].transpose(0, 2, 1).copy()
            return a.view(dt).reshape(th, tw, spp)[..., 0] if spp == 1 else a.view(dt).reshape(th, tw, spp)
        a = np.frombuffer(b, dt).reshape(th, tw, spp)
        if pred == 2: a = np.cumsum(a, axis=1, dtype=dt)
        return a[..., 0] if spp == 1 else a

    def read(self, k, x0, y0, w, h, fill=0):
        """pixels [y0:y0+h, x0:x0+w] of level k (outside the raster -> fill)."""
        L = self.levels[k]; tw, th = L[322][0], L[323][0]; W, H = L[256][0], L[257][0]
        spp = L.get(277, [1])[0]; dt = self._dtype(L) if L.get(259, [1])[0] != 7 else np.dtype('u1')
        out = np.full((h, w, spp) if spp > 1 else (h, w), fill, dtype=dt)
        nx = (W + tw - 1) // tw
        tx0, tx1 = max(0, x0 // tw), min(nx - 1, (x0 + w - 1) // tw)
        ty0, ty1 = max(0, y0 // th), min((H + th - 1) // th - 1, (y0 + h - 1) // th)
        want = [(ty, tx) for ty in range(ty0, ty1 + 1) for tx in range(tx0, tx1 + 1)]
        offs, cnts = L[324], L[325]
        need = [(ty, tx) for ty, tx in want if (k, ty, tx) not in self.tile_cache and cnts[ty * nx + tx] > 0]
        # one request per run of tiles that are contiguous in the file
        need.sort(key=lambda t: offs[t[0] * nx + t[1]])
        i = 0
        while i < len(need):
            j = i; a = offs[need[i][0] * nx + need[i][1]]; e = a + cnts[need[i][0] * nx + need[i][1]]
            while j + 1 < len(need) and offs[need[j + 1][0] * nx + need[j + 1][1]] - e < 16384:
                j += 1; t = need[j]; e = max(e, offs[t[0] * nx + t[1]] + cnts[t[0] * nx + t[1]])
            blob = self._get(a, e - a)
            for t in need[i:j + 1]:
                o = offs[t[0] * nx + t[1]] - a
                self.tile_cache[(k, *t)] = self._decode(L, blob[o:o + cnts[t[0] * nx + t[1]]])
            i = j + 1
        for ty, tx in want:
            t = self.tile_cache.get((k, ty, tx))
            if t is None: continue
            gx0, gy0 = tx * tw, ty * th
            ax0, ay0 = max(x0, gx0), max(y0, gy0)
            ax1, ay1 = min(x0 + w, gx0 + tw, W), min(y0 + h, gy0 + th, H)
            if ax1 <= ax0 or ay1 <= ay0: continue
            out[ay0 - y0:ay1 - y0, ax0 - x0:ax1 - x0] = t[ay0 - gy0:ay1 - gy0, ax0 - gx0:ax1 - gx0]
        if len(self.tile_cache) > 64: self.tile_cache.clear()
        return out

    def read_lv95(self, E0, N0, E1, N1, k):
        """window covering LV95 [E0,E1]x[N0,N1] at level k, row 0 = north. Returns (array, pixel size)."""
        r = self.level_res(k)
        x0 = int(round((E0 - self.x0) / r)); y0 = int(round((self.y0 - N1) / r))
        w = int(round((E1 - E0) / r)); h = int(round((N1 - N0) / r))
        return self.read(k, x0, y0, w, h, fill=self.nodata if self.nodata is not None else 0), r
