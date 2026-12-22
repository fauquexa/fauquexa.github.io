"""Snapshot the current Swiss map into an unlinked preview page: playground/swiss-preview.html + playground/swiss-preview/.

Only the area that the current algorithm fully covers goes online (BOX, LV95 metres): full detail inside, a coarse z12
terrain backdrop outside (lab-box mode), data tiles clipped to the box, the camera kept near it. Adds the comment tool.
Re-run to refresh the snapshot. Usage: python make_preview.py
"""
import json, os, re, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.dirname(HERE)                                   # playground/switzerland
PG = os.path.dirname(SRC)                                     # playground
DST = os.path.join(PG, 'swiss-preview')
BOX = [2634000, 1157000, 2650000, 1170000]                    # Grindelwald, First, Eiger, Ischmeer: relief + v2 buildings + fields
KM = [BOX[0] // 1000, BOX[1] // 1000, BOX[2] // 1000, BOX[3] // 1000]
CLAMP = 2000                                                  # camera may leave the box by this much (m)

def in_box(e, n, size=1):
    return e + size > KM[0] and e < KM[2] and n + size > KM[1] and n < KM[3]

def key_en(name):
    m = re.match(r'^(\d{4})[-_](\d{4})', name)
    return (int(m.group(1)), int(m.group(2))) if m else None

def copy_tiles(sub, size=1, index=None, idx_kind=None):
    """copy one tile folder, keeping only tiles in the box; rewrite its index the same way"""
    s, d = os.path.join(SRC, 'data', sub), os.path.join(DST, 'data', sub)
    os.makedirs(d, exist_ok=True)
    kept = 0
    for f in os.listdir(s):
        p = os.path.join(s, f)
        if os.path.isdir(p):
            continue
        k = key_en(f)
        if k is None:
            continue                                          # index files are rewritten below
        if in_box(*k, size):
            shutil.copy2(p, os.path.join(d, f)); kept += 1
    if index:
        ip = os.path.join(s, index)
        if os.path.exists(ip):
            j = json.load(open(ip))
            def keep(k):
                kk = key_en(k); return kk is not None and in_box(*kk, size)
            if isinstance(j, list):
                j = [k for k in j if keep(k)]
            elif idx_kind and isinstance(j.get(idx_kind), dict):
                j[idx_kind] = {k: v for k, v in j[idx_kind].items() if keep(k)}
            elif idx_kind and isinstance(j.get(idx_kind), list):
                j[idx_kind] = [k for k in j[idx_kind] if keep(k)]
            else:
                j = {k: v for k, v in j.items() if keep(k)}
            json.dump(j, open(os.path.join(d, index), 'w'), separators=(',', ':'))
    return kept

def main():
    if os.path.exists(DST):                                   # clear contents (the folder itself may be held open by a shell)
        for f in os.listdir(DST):
            q = os.path.join(DST, f)
            shutil.rmtree(q) if os.path.isdir(q) else os.remove(q)
    os.makedirs(os.path.join(DST, 'data'), exist_ok=True)
    for f in os.listdir(SRC):                                 # all modules (not tools/, not data/)
        if f.endswith('.js'):
            shutil.copy2(os.path.join(SRC, f), os.path.join(DST, f))
    shutil.copy2(os.path.join(HERE, 'preview_comments.js'), os.path.join(DST, 'comments.js'))
    if os.path.isdir(os.path.join(SRC, 'vendor')):
        shutil.copytree(os.path.join(SRC, 'vendor'), os.path.join(DST, 'vendor'))

    n = {}
    n['relief'] = copy_tiles('relief', 1, 'index.json')
    n['bldg'] = copy_tiles('bldg', 1)
    for extra in ('manifest.json',):
        p = os.path.join(SRC, 'data', 'bldg', extra)
        if os.path.exists(p):
            shutil.copy2(p, os.path.join(DST, 'data', 'bldg', extra))
    n['fields'] = copy_tiles('fields', 1, 'index.json')
    n['forest'] = copy_tiles('forest/tiles', 1, 'index.json', 'tiles')
    n['forestblocks'] = copy_tiles('forest/blocks', 4, 'index.json', 'blocks')
    n['roads'] = copy_tiles('roads/r', 1)
    n['roadsg'] = copy_tiles('roads/g', 1)
    if os.path.isdir(os.path.join(SRC, 'data', 'roads', 's')):
        n['roadss'] = copy_tiles('roads/s', 1)
    for f in ('index.json', 'manifest.json'):
        p = os.path.join(SRC, 'data', 'roads', f)
        if os.path.exists(p):
            j = json.load(open(p))
            if f == 'index.json' and isinstance(j.get('tiles'), list):
                j['tiles'] = [k for k in j['tiles'] if key_en(k) and in_box(*key_en(k))]
            json.dump(j, open(os.path.join(DST, 'data', 'roads', f), 'w'), separators=(',', ':'))
    shutil.copytree(os.path.join(SRC, 'data', 'labels'), os.path.join(DST, 'data', 'labels'))
    if os.path.isdir(os.path.join(SRC, 'data', 'tex')):              # CC0 ground/rock + forest atlases
        shutil.copytree(os.path.join(SRC, 'data', 'tex'), os.path.join(DST, 'data', 'tex'))
    kd = os.path.join(SRC, 'data', 'kit')                            # Blender kits (bridges, chalet, street); icons not ready yet
    if os.path.isdir(kd):
        shutil.copytree(kd, os.path.join(DST, 'data', 'kit'),
                        ignore=lambda d, fs: [f for f in fs if f in ('icons', '__pycache__') or f.endswith(('.bak', '.blend', '.blend1'))])
    for f in ('bldg_index.json',):
        p = os.path.join(SRC, 'data', f)
        if os.path.exists(p):
            shutil.copy2(p, os.path.join(DST, 'data', f))

    # ---- app.js: preview box by default, no far presets, clamp the camera, typing-safe keys ----
    ap = os.path.join(DST, 'app.js'); a = open(ap, encoding='utf-8').read()
    cams = ("  preview: { box: [%d, %d, %d, %d], cams: [\n"
            "    { name: 'Grindelwald · Eiger, Mönch, Jungfrau', p: [2647850, 1169490, 2430], a: [2643300, 1158700, 1650] },\n"
            "    { name: 'Eiger north face', p: [2644600, 1162100, 2500], a: [2643300, 1158700, 3150] },\n"
            "    { name: 'Ischmeer', p: [2649100, 1164200, 2300], a: [2649500, 1159500, 1700] },\n"
            "    { name: 'Wengen · Lauterbrunnen', p: [2634500, 1163600, 650], a: [2636900, 1161300, 0], rel: 1 },\n"
            "    { name: 'Grindelwald village', p: [2646700, 1163200, 150], a: [2646000, 1163900, 0], rel: 1 },\n"
            "    { name: 'Fields', p: [2647600, 1163300, 200], a: [2647900, 1163900, 0], rel: 1 },\n"
            "    { name: 'Meadow', p: [2647800, 1164300, 20], a: [2647780, 1164328, 0], rel: 1 },\n"
            "    { name: 'Valley from above', p: [2648800, 1160800, 2550], a: [2645600, 1164600, 1050] } ] },\n") % tuple(BOX)
    reps = [
        ("const LABS = {\n", "const LABS = {\n" + cams),
        ("const LAB = MICRO || LABS[Q.get('lab')] || null;", "const LAB = MICRO || LABS[Q.get('lab')] || LABS.preview;   // preview snapshot: current-algorithm area only"),
        ("(MICRO ? MICRO.layers : LAB ? 'terrain,meadow,fields,forest,buildings,roads' :", "(MICRO ? MICRO.layers : false ? '' :"),
        ("  if (e.target.tagName === 'INPUT') return;", "  if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;"),
        ("addEventListener('keydown', (e) => { if (e.key >= '1' && e.key <= '9'", "addEventListener('keydown', (e) => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; if (e.key >= '1' && e.key <= '9'"),
        ("  if (mir?.on) mir.step(dt); else if (fly.on) stepFly(dt); else controls.update();   // [mirage]",
         "  if (mir?.on) mir.step(dt); else if (fly.on) stepFly(dt); else controls.update();   // [mirage]\n"
         "  camera.position.y = Math.min(30000, camera.position.y);   // fly anywhere (2026-12-19); only a height cap"),
    ]
    for old, new in reps:
        if old not in a:
            sys.exit(f'app.js patch failed, anchor not found: {old[:70]!r}')
        a = a.replace(old, new, 1)
    # presets panel: only the preview cameras (the old presets point outside the area)
    a = re.sub(r"for \(const k in PRESETS\) \{[^\n]*\n",
               "LAB.cams.forEach((c, i) => { const b = document.createElement('button'); b.textContent = c.name; b.onclick = () => goCam(i); pres.appendChild(b); });\n", a, count=1)
    a = a.replace("goPreset(Q.get('view') || 'hero');", "// preview: start at the first preview camera (goCam below)", 1)
    if "import { geo" in a:
        pass
    open(ap, 'w', encoding='utf-8').write(a)

    # ---- terrain.js: coarse terrain over all of Switzerland, so the camera can fly anywhere (2026-12-19) ----
    tp = os.path.join(DST, 'terrain.js'); t = open(tp, encoding='utf-8').read()
    old = "const OUTER = { lon0: 6.9, lat0: 46.05, lon1: 8.95, lat1: 47.25 };"
    if old not in t:
        sys.exit('terrain.js patch failed: OUTER not found')
    open(tp, 'w', encoding='utf-8').write(t.replace(old, "const OUTER = { lon0: 5.9, lat0: 45.8, lon1: 10.5, lat1: 47.85 };   // preview: all of Switzerland", 1))

    # ---- page ----
    h = open(os.path.join(PG, 'switzerland.html'), encoding='utf-8').read()
    h = re.sub(r"<script>\n// \?lab=<area>.*?</script>\n", '', h, count=1, flags=re.S)      # no local tile-cache proxy online
    h = h.replace('./switzerland/app.js', './swiss-preview/app.js')
    h = re.sub(r'<title>.*?</title>', '<title>Switzerland 3D · preview (Grindelwald)</title>\n<meta name="robots" content="noindex">', h, count=1)
    h = h.replace('<p>Streaming swisstopo terrain, SWISSIMAGE and buildings around the Jungfrau…</p>', '<p>Loading Grindelwald, Wengen and the Eiger…</p>', 1)
    h = re.sub(r'<p class="sub">.*?</p>', '<p class="sub">Work-in-progress preview of Grindelwald, Wengen, Lauterbrunnen, First, the Eiger and the Ischmeer, generated automatically from swisstopo and other open data: rock, fields, forest, roads and buildings are all made by rules, with no aerial photo draped. Press <kbd>C</kbd> to comment on a view.</p>', h, count=1, flags=re.S)
    h = h.replace('Data © swisstopo (terrain 3D, SWISSIMAGE, base vector tiles, swissBUILDINGS3D), streamed from geo.admin.ch.', 'Data © swisstopo (swissALTI3D, terrain 3D, swissBUILDINGS3D, vector tiles; SWISSIMAGE only as a blurred colour hint), Federal Office for Agriculture field data, © OpenStreetMap contributors.', 1)
    css = open(os.path.join(HERE, 'preview_comments.css'), encoding='utf-8').read()
    html_ui = open(os.path.join(HERE, 'preview_comments.html'), encoding='utf-8').read()
    h = h.replace('</style>', css + '\n</style>', 1)
    h = h.replace('</body>', html_ui + '\n<script type="module" src="./swiss-preview/comments.js?v=3"></script>\n</body>', 1)
    open(os.path.join(PG, 'swiss-preview.html'), 'w', encoding='utf-8').write(h)

    for f in os.listdir(DST):                                  # the dev folder is not on the site: no module may point into it
        if f.endswith('.js') and ('./switzerland/' in open(os.path.join(DST, f), encoding='utf-8').read()):
            sys.exit(f'{f} references ./switzerland/ (not published); use new URL(..., import.meta.url)')
    size = sum(os.path.getsize(os.path.join(r, f)) for r, _, fs in os.walk(DST) for f in fs)
    print('tiles kept:', n, f'| snapshot {size / 1e6:.1f} MB')

if __name__ == '__main__':
    main()
