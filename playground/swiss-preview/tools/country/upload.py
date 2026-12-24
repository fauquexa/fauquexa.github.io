"""Uploads the finished map tiles to a Cloudflare R2 bucket (S3 interface), only new or changed files.

  set R2_ACCOUNT=...   set R2_KEY=...   set R2_SECRET=...        (an R2 API token limited to this one bucket; never write it into a file here)
  python upload.py --out <folder> --bucket <name> [--prefix v1/] [--jobs 16] [--dry]
Text-like files are stored gzip-compressed (Content-Encoding), so browsers unpack them by themselves. coverage.bin goes last, so the game never
asks for a tile that is not there yet. <folder>/uploaded.json remembers what is up."""
import sys, os, gzip, json, time, hashlib, hmac, argparse, threading, urllib.parse as Q
from concurrent.futures import ThreadPoolExecutor
import requests
LAST = ('coverage.bin', 'forest/blocks/index.json', 'far/index.json')      # what tells the game which files exist: sent last, never kept long
TYPE = dict(webp='image/webp', json='application/json', bin='application/octet-stream')

class R2:
    def __init__(s, account, key, secret, bucket): s.host = f'{account}.r2.cloudflarestorage.com'; s.key, s.secret, s.bucket = key, secret, bucket; s.t = threading.local()
    def put(s, name, body, head):
        path = '/' + s.bucket + '/' + Q.quote(name); now = time.gmtime(); day, ts = time.strftime('%Y%m%d', now), time.strftime('%Y%m%dT%H%M%SZ', now); h = hashlib.sha256(body).hexdigest()
        H = {**{k.lower(): v for k, v in head.items()}, 'host': s.host, 'x-amz-content-sha256': h, 'x-amz-date': ts}; names = ';'.join(sorted(H)); scope = f'{day}/auto/s3/aws4_request'
        canon = '\n'.join(['PUT', path, '', *(f'{k}:{H[k]}' for k in sorted(H)), '', names, h]); k = ('AWS4' + s.secret).encode()
        for v in (day, 'auto', 's3', 'aws4_request'): k = hmac.new(k, v.encode(), hashlib.sha256).digest()
        sig = hmac.new(k, '\n'.join(['AWS4-HMAC-SHA256', ts, scope, hashlib.sha256(canon.encode()).hexdigest()]).encode(), hashlib.sha256).hexdigest()
        H['authorization'] = f'AWS4-HMAC-SHA256 Credential={s.key}/{scope}, SignedHeaders={names}, Signature={sig}'; H.pop('host')
        if not hasattr(s.t, 's'): s.t.s = requests.Session()
        for a in range(5):
            try:
                r = s.t.s.put(f'https://{s.host}{path}', data=body, headers=H, timeout=60)
                if r.status_code == 200: return
                err = f'{r.status_code} {r.text[:200]}'
                if r.status_code in (400, 401, 403, 404): break
            except requests.RequestException as e: err = type(e).__name__
            time.sleep(2 ** a)
        raise RuntimeError(f'{name}: {err}')

def main():
    p = argparse.ArgumentParser(); p.add_argument('--out', required=True); p.add_argument('--bucket', default='swiss-map'); p.add_argument('--prefix', default='v1/'); p.add_argument('--jobs', type=int, default=16); p.add_argument('--dry', action='store_true'); o = p.parse_args()
    from coverage import main as cover; n = cover(o.out); up = os.path.join(o.out, 'uploaded.json'); have = json.load(open(up)) if os.path.exists(up) else {}; F = []
    for d, _, fs in os.walk(o.out):
        for f in fs:
            r = os.path.relpath(os.path.join(d, f), o.out).replace(os.sep, '/')
            if f.rsplit('.', 1)[-1] not in TYPE or f in ('uploaded.json', 'manifest.json', 'done.json') or r in ('relief/index.json', 'fields/index.json', 'forest/tiles/index.json', 'roads/index.json'): continue
            st = os.stat(os.path.join(d, f)); m = [st.st_size, int(st.st_mtime)]
            if have.get(r) != m: F.append((r, m))
    F.sort(key=lambda x: (x[0] == 'coverage.bin', x[0] == 'forest/blocks/index.json')); print(n, len(F), 'files to upload,', round(sum(m[0] for _, m in F) / 1e6, 1), 'MB before compression', flush=True)
    c = None if o.dry else R2(*(os.environ[k] for k in ('R2_ACCOUNT', 'R2_KEY', 'R2_SECRET')), o.bucket); tot = [0, 0]; bad = []; t0 = time.time(); lock = threading.Lock()
    def one(x):
        r, m = x; b = open(os.path.join(o.out, r), 'rb').read(); H = {'content-type': TYPE[r.rsplit('.', 1)[-1]], 'cache-control': 'public, max-age=300' if r in LAST else 'public, max-age=2592000'}
        if not r.endswith('.webp') and b[:2] != b'\x1f\x8b':
            z = gzip.compress(b, 9, mtime=0)
            if len(z) < .95 * len(b): b = z; H['content-encoding'] = 'gzip'
        try:
            if c: c.put(o.prefix + r, b, H)
            with lock:
                tot[0] += 1; tot[1] += len(b)
                if c: have[r] = m
                if tot[0] % 500 == 0: print(tot[0], 'of', len(F), round(tot[1] / 1e6), 'MB', round(time.time() - t0), 's', flush=True); c and json.dump(have, open(up, 'w'))
        except Exception as e: bad.append(str(e)); print(str(e)[:200], flush=True)
    tiles = [x for x in F if x[0] not in LAST]
    if c and tiles: one(tiles[0]); tiles = tiles[1:]            # wrong key or bucket: stop after one file, not after thousands
    if not bad: list(ThreadPoolExecutor(o.jobs).map(one, tiles))
    if not bad: [one(x) for x in F if x[0] in LAST]
    if c: json.dump(have, open(up, 'w'))
    print('stored' if c else 'would store', tot[0], 'files,', round(tot[1] / 1e6, 1), 'MB; failed', len(bad))
if __name__ == '__main__': main()
