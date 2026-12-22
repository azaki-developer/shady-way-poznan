"""Step 3. Draw the real shadows of buildings and trees as map tiles, one set per half hour.
Usage: SHADE_DATE=2026-07-15 python 3_shadow_tiles.py ../docs/shade/07 14"""
import sys, os, math, importlib, time, numpy as np, rasterio, shapely, geopandas as gpd
from numba import njit, prange
from pyproj import Transformer
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
S = importlib.import_module('1_sun_on_paths'); out, Z = sys.argv[1], int(sys.argv[2]); N = 512; R = 20037508.342789244
city = gpd.read_file(S.P + 'Parks/Poznan/Processed/Boundary.shp').set_crs(2180, allow_override=True).geometry.union_all(); shapely.prepare(city)
to = Transformer.from_crs(3857, 2180, always_xy=True); fr = Transformer.from_crs(2180, 3857, always_xy=True)
with rasterio.open(S.U + 'DSM_bldg_2m.tif') as r: dsm = r.read(1); T = r.transform
with rasterio.open(S.U + 'CDSM_2m.tif') as r: veg = r.read(1)
dsm[~np.isfinite(dsm)] = -9999; veg = np.where(np.isfinite(veg) & (veg >= 2.5), veg, 0).astype('float32'); top = float((dsm + veg).max()) + 1
w = 2 * R / 2 ** Z; b = shapely.transform(shapely.segmentize(city, 200), lambda a: np.c_[fr.transform(a[:, 0], a[:, 1])]); x0, y0, x1, y1 = b.bounds; shapely.prepare(b)
tiles = [(i, j) for i in range(int((x0 + R) // w), int((x1 + R) // w) + 1) for j in range(int((R - y1) // w), int((R - y0) // w) + 1) if b.intersects(shapely.box(i * w - R, R - (j + 1) * w, (i + 1) * w - R, R - j * w))]
o = (np.arange(N) + .5) / N * w
print(len(tiles), 'tiles per time', flush=True); t0 = time.time(); conv = (S.LON - 19) * math.sin(math.radians(S.LAT))
sun = [S.sun(m) for m in S.TIMES]; LUT = np.array([[0, 0, 0, 0], [22, 38, 84, 150]], 'uint8')

def one(a):
    k, i, j, im = a; p = Image.fromarray(LUT[im], 'RGBA'); f = f'{out}/{S.TIMES[k]//60:02d}{S.TIMES[k]%60:02d}/{Z}/{i}'; os.makedirs(f, exist_ok=True)
    p.save(f'{f}/{j}.webp', lossless=True, quality=60, method=4)

with ThreadPoolExecutor(6) as ex:
    for n, (i, j) in enumerate(tiles):
        X, Y = np.meshgrid(i * w - R + o, R - j * w - o); x, y = to.transform(X.ravel(), Y.ravel()); x = np.asarray(x); y = np.asarray(y)
        c = np.clip(((x - T.c) / 2).astype(int), 0, dsm.shape[1] - 1); r = np.clip(((T.f - y) / 2).astype(int), 0, dsm.shape[0] - 1); z = dsm[r, c]
        inside = shapely.contains_xy(city, x, y)
        for k, (alt, az) in enumerate(sun):
            a = math.radians(az - conv); q = S.cast(x, y, z, dsm, veg, T.c, T.f, 2., math.sin(a), math.cos(a), math.tan(math.radians(alt)), top)
            im = np.where((q == 0) & inside, 1, 0).astype('uint8').reshape(N, N)
            ex.submit(one, (k, i, j, im))
        if n % 20 == 0: print(n, f'{time.time()-t0:.0f} s', flush=True)
print('done', f'{time.time()-t0:.0f} s')
