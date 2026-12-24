# All of Switzerland: making the map tiles and serving them from Cloudflare R2

The page itself stays on GitHub. Only the per-kilometre tiles (relief, forest, fields, roads) move to R2, because they grow to several GB.

## 1. Make tiles
```
python tools/country/region.py --out <folder> --work <folder> --jobs 8 266-121            one 10 x 10 km cell (LV95 / 10 km)
python tools/country/region.py --out <folder> --work <folder> --jobs 8 --minutes 480 --all   the country, middle first, resumable
python tools/country/finish.py <folder>                                                    far forest blocks + coverage.bin
```
`<work>/osm` holds the OpenStreetMap blocks (gen/roads_osm.py, roads_poi.py, roads_bus.py, roads_platform.py with the Geofabrik extract), `<work>/data/aero` the
airfields (gen/roads_aero.py). Needs numpy scipy shapely requests pillow tifffile osmium psutil. `<work>/STOP` ends a run. Houses need no tiles: shapes come
from swisstopo while flying, years and uses from data/gwr.

## 2. Cloudflare, once
1. Account on dash.cloudflare.com, then R2 Object Storage, activate (asks for a payment method; 10 GB are free, then 0.015 USD per GB and month, traffic is free).
2. Create bucket `swiss-map`.
3. Bucket, Settings, CORS policy:
```json
[{ "AllowedOrigins": ["https://fauquexa.github.io", "http://127.0.0.1:8768"], "AllowedMethods": ["GET", "HEAD"], "AllowedHeaders": ["*"], "MaxAgeSeconds": 86400 }]
```
4. Bucket, Settings, public access: connect an own domain (for example map.<your domain>; gives caching). Without a domain the r2.dev address works for testing.
5. R2, API tokens: a token with "Object Read & Write" for this bucket only. Put its three values into Windows user variables `R2_ACCOUNT`, `R2_KEY`, `R2_SECRET`
   (Start menu, "Edit environment variables for your account"). Never into a file here or a chat.

## 3. Upload and switch over
```
python tools/country/upload.py --out <folder> --bucket swiss-map --dry      only counts
python tools/country/upload.py --out <folder> --bucket swiss-map            new and changed files only
```
Then set `REMOTE` in `datahost.js` to the public address plus `/v1/`, bump the version tag, publish. Setting it back to '' returns to the tiles on GitHub.

## State since 24.12.2026: the live game reads the map from Cloudflare
`REMOTE` in `datahost.js` = https://map.swiss3d.workers.dev/v1/ . If it does not answer, `mapFetch` takes the copy in `./data/` (area around Grindelwald).
New squares: `finish.py <out>`, then `upload.py` (coverage.bin goes last, players see them within minutes). The service worker keeps map files for good:
when squares that are already online are recomputed, raise `DATA` in `playground/swiss-preview-sw.js`, or upload under a new prefix (v2/).
