// Minimal Mapbox Vector Tile decoder: returns { layerName: [{ type, props, rings: [[x,y,...]], extent }] }.
// Only the layers asked for are decoded. Coordinates stay in tile units (0..extent).

function Reader(buf) { this.b = buf; this.p = 0; }
Reader.prototype.varint = function () {
  let r = 0, s = 0, c;
  do { c = this.b[this.p++]; r += (c & 0x7f) * 2 ** s; s += 7; } while (c & 0x80);
  return r;
};
Reader.prototype.skip = function (wt) {
  if (wt === 0) this.varint(); else if (wt === 1) this.p += 8; else if (wt === 2) this.p += this.varint(); else if (wt === 5) this.p += 4;
};
const td = new TextDecoder();

function readValue(r, end) {
  let v = null;
  while (r.p < end) {
    const t = r.varint(), f = t >> 3, wt = t & 7;
    if (f === 1) { const n = r.varint(); v = td.decode(r.b.subarray(r.p, r.p + n)); r.p += n; }
    else if (f === 2) { v = new DataView(r.b.buffer, r.b.byteOffset + r.p, 4).getFloat32(0, true); r.p += 4; }
    else if (f === 3) { v = new DataView(r.b.buffer, r.b.byteOffset + r.p, 8).getFloat64(0, true); r.p += 8; }
    else if (f === 4 || f === 5) v = r.varint();
    else if (f === 6) { const z = r.varint(); v = (z >> 1) ^ -(z & 1); }
    else if (f === 7) v = !!r.varint();
    else r.skip(wt);
  }
  return v;
}

function decodeGeom(cmds) {
  const rings = []; let x = 0, y = 0, i = 0, cur = null;
  while (i < cmds.length) {
    const c = cmds[i++], id = c & 7, n = c >> 3;
    if (id === 1 || id === 2) {
      for (let k = 0; k < n; k++) {
        const dx = cmds[i++], dy = cmds[i++];
        x += (dx >> 1) ^ -(dx & 1); y += (dy >> 1) ^ -(dy & 1);
        if (id === 1) { cur = [x, y]; rings.push(cur); } else cur.push(x, y);
      }
    } else if (id === 7) { if (cur) cur.push(cur[0], cur[1]); }
  }
  return rings;
}

export function decodeMVT(buf, wanted) {
  const r = new Reader(new Uint8Array(buf)), out = {};
  while (r.p < r.b.length) {
    const t = r.varint(), f = t >> 3, wt = t & 7;
    if (f !== 3 || wt !== 2) { r.skip(wt); continue; }
    const len = r.varint(), end = r.p + len;
    let name = null, extent = 4096; const keys = [], vals = [], feats = [];
    while (r.p < end) {
      const t2 = r.varint(), f2 = t2 >> 3, w2 = t2 & 7;
      if (f2 === 1) { const n = r.varint(); name = td.decode(r.b.subarray(r.p, r.p + n)); r.p += n; if (!wanted.has(name)) { r.p = end; break; } }
      else if (f2 === 2) { const n = r.varint(); feats.push([r.p, r.p + n]); r.p += n; }
      else if (f2 === 3) { const n = r.varint(); keys.push(td.decode(r.b.subarray(r.p, r.p + n))); r.p += n; }
      else if (f2 === 4) { const n = r.varint(); vals.push(readValue(r, r.p + n)); }
      else if (f2 === 5) extent = r.varint();
      else r.skip(w2);
    }
    if (!name || !wanted.has(name)) continue;
    const list = out[name] = [];
    for (const [a, b] of feats) {
      r.p = a; let type = 0, tags = null, geom = null;
      while (r.p < b) {
        const t3 = r.varint(), f3 = t3 >> 3, w3 = t3 & 7;
        if (f3 === 2 || f3 === 4) {
          const n = r.varint(), e = r.p + n, arr = [];
          while (r.p < e) arr.push(r.varint());
          if (f3 === 2) tags = arr; else geom = arr;
        } else if (f3 === 3) type = r.varint();
        else r.skip(w3);
      }
      const props = {};
      if (tags) for (let k = 0; k < tags.length; k += 2) props[keys[tags[k]]] = vals[tags[k + 1]];
      list.push({ type, props, rings: geom ? decodeGeom(geom) : [], extent });
    }
    r.p = end;
  }
  return out;
}
