import tifffile, numpy as np, io
from PIL import Image
def read_jpeg_cog(path, page=0):
    """Decode a JPEG-compressed tiled (YCbCr) GeoTIFF with PIL only. Returns (HxWx3 uint8, geotransform (x0, y0, res))."""
    t = tifffile.TiffFile(path); p = t.pages[page]
    H, W = p.shape[:2]; tw, th = p.tilewidth, p.tilelength
    out = np.zeros((H, W, 3), np.uint8)
    tables = p.jpegtables
    fh = t.filehandle
    nx = (W + tw - 1) // tw
    for i, (off, cnt) in enumerate(zip(p.dataoffsets, p.databytecounts)):
        if cnt == 0: continue
        fh.seek(off); data = fh.read(cnt)
        if tables: data = tables[:-2] + data[2:]
        im = Image.open(io.BytesIO(data)); im.draft('RGB', im.size)
        a = np.asarray(im.convert('RGB'))
        ty, tx = divmod(i, nx); y0, x0 = ty * th, tx * tw
        h = min(th, H - y0); w = min(tw, W - x0)
        out[y0:y0 + h, x0:x0 + w] = a[:h, :w]
    tp = t.pages[0].tags.get('ModelTiepointTag').value; sc = t.pages[0].tags.get('ModelPixelScaleTag').value
    return out, (tp[3], tp[4], sc[0])
def read_xyz_zip(path):
    import zipfile
    z = zipfile.ZipFile(path); name = z.namelist()[0]
    txt = z.read(name).decode()
    txt = txt[txt.index('\n') + 1:] if not txt[0].isdigit() else txt
    a = np.array(txt.split(), np.float64).reshape(-1, 3)
    xs = np.unique(a[:, 0]); ys = np.unique(a[:, 1]); res = xs[1] - xs[0]
    g = np.full((len(ys), len(xs)), np.nan, np.float32)
    ix = np.round((a[:, 0] - xs[0]) / res).astype(int); iy = np.round((ys[-1] - a[:, 1]) / res).astype(int)
    g[iy, ix] = a[:, 2]
    return g, (xs[0] - res / 2, ys[-1] + res / 2, res)   # north-up grid, top-left corner
