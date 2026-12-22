"""Step 1. Sun and shade on every walking line of Poznań, every 30 minutes of one clear summer day.

For each ~25 m piece of path we take 9 points (3 along the line, on the line and 2 m to each side)
and look from each point towards the sun. If a building or a tree crown is in the way, it is shade.
The 2 m corridor follows Zaki's paper: trees near a path do not always shade the path itself.

Input : walking graph (OSM), ground, buildings and tree heights from airborne laser scanning (2 m / 1 m)
Output: one .npz file per date
Usage : SHADE_DATA=<data folder> SHADE_DATE=2026-07-15 python 1_sun_on_paths.py work/sun_07.npz work/osm_places.json
"""
import math, os, time, sys, json
import numpy as np, rasterio, networkx as nx, shapely
from numba import njit, prange

P = os.environ['SHADE_DATA'].rstrip('/') + '/'
U = P + 'nDSM/Poznan_nDSM/UMEP_inputs/'
DATE = tuple(map(int, os.environ.get('SHADE_DATE', '2026-06-28').split('-')))
TIMES = [7 * 60 + 30 * i for i in range(27)]      # 07:00-20:00 summer time (UTC+2)
LAT, LON = 52.41, 16.93
PIECE, SIDE = 25.0, 2.0
TRUNK = 0.25                                       # lower 25 % of a tree lets light through (as in UMEP run)


def sun(minutes_cest):
    """Sun height and azimuth (degrees, from true north), NOAA formulas."""
    y, m, d = DATE
    doy = (np.datetime64(f'{y}-{m:02d}-{d:02d}') - np.datetime64(f'{y}-01-01')).astype(int) + 1
    ut = minutes_cest / 60 - 2
    g = 2 * math.pi / 365 * (doy - 1 + (ut - 12) / 24)
    eq = 229.18 * (0.000075 + 0.001868 * math.cos(g) - 0.032077 * math.sin(g) - 0.014615 * math.cos(2 * g) - 0.040849 * math.sin(2 * g))
    de = 0.006918 - 0.399912 * math.cos(g) + 0.070257 * math.sin(g) - 0.006758 * math.cos(2 * g) + 0.000907 * math.sin(2 * g) - 0.002697 * math.cos(3 * g) + 0.00148 * math.sin(3 * g)
    ha = math.radians((ut * 60 + eq + 4 * LON) / 4 - 180)
    la = math.radians(LAT)
    alt = math.asin(math.sin(la) * math.sin(de) + math.cos(la) * math.cos(de) * math.cos(ha))
    az = math.atan2(math.sin(ha), math.cos(ha) * math.sin(la) - math.tan(de) * math.cos(la)) + math.pi
    return math.degrees(alt), math.degrees(az)


@njit(cache=True)
def ray(x, y, z0, dsm, veg, x0, y0, res, sx, sy, tan, top):
    """1 = the point sees the sun, 0 = a building or a tree crown is in the way."""
    H, W = dsm.shape
    d = 1.0
    while True:
        z = z0 + 1.0 + d * tan                        # the ray starts 1 m above the ground
        if z > top: return 1
        c = int((x + sx * d - x0) / res); r = int((y0 - (y + sy * d)) / res)
        if c < 0 or r < 0 or c >= W or r >= H: return 1
        g = dsm[r, c]; v = veg[r, c]
        if g > z: return 0
        if v > 0 and z > g + TRUNK * v and z < g + v: return 0
        d += 1.0


@njit(parallel=True, cache=True)
def cast(x, y, z0, dsm, veg, x0, y0, res, sx, sy, tan, top):
    out = np.zeros(len(x), np.uint8)
    for i in prange(len(x)):
        out[i] = ray(x[i], y[i], z0[i], dsm, veg, x0, y0, res, sx, sy, tan, top)
    return out


def main():
    t0 = time.time()
    G = nx.read_graphml(P + 'OSM/walk_graph_v3.graphml', force_multigraph=True)
    seen, U_, V_, geo, L, flag, name = set(), [], [], [], [], [], []
    nid = {n: i for i, n in enumerate(G.nodes)}
    XY = np.array([[float(d['x']), float(d['y'])] for _, d in G.nodes(data=True)])
    names = {'': 0}
    for u, v, d in G.edges(data=True):
        g = shapely.from_wkt(d['geometry']); l = g.length
        key = (min(nid[u], nid[v]), max(nid[u], nid[v]), round(l, 1))
        if key in seen or u == v or l < .05: continue
        seen.add(key)
        c = np.asarray(g.coords)
        if np.hypot(*(c[0] - XY[nid[u]])) > np.hypot(*(c[-1] - XY[nid[u]])): c = c[::-1]
        a, h, tn = d['access'], d['highway'], d['tunnel']
        f = (1 if 'steps' in h else 0) | (2 if ('private' in a or a in ('no', 'military')) else 0) | (4 if tn not in ('nan', 'culvert') else 0) | (8 if 'crossing' in d['footway'] else 0)
        nm = d['name'] if d['name'] != 'nan' and not d['name'].startswith('[') else ''
        U_.append(nid[u]); V_.append(nid[v]); geo.append(c); L.append(l); flag.append(f); name.append(names.setdefault(nm, len(names)))
    L = np.array(L); npc = np.maximum(1, np.ceil(L / PIECE)).astype(int); start = np.r_[0, np.cumsum(npc)]
    print(f'{len(L)} edges, {L.sum()/1000:.0f} km, {start[-1]} pieces, {time.time()-t0:.0f} s', flush=True)

    ln = shapely.linestrings(np.concatenate(geo), indices=np.repeat(np.arange(len(geo)), [len(c) for c in geo]))
    e = np.repeat(np.arange(len(L)), npc); j = np.arange(start[-1]) - start[e]
    px, py = [], []
    for q in (1 / 6, .5, 5 / 6):
        s = (j + q) / npc[e] * L[e]
        a = shapely.get_coordinates(shapely.line_interpolate_point(ln[e], np.maximum(s - .5, 0)))
        b = shapely.get_coordinates(shapely.line_interpolate_point(ln[e], np.minimum(s + .5, L[e])))
        m, t = (a + b) / 2, b - a
        t /= np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-6)[:, None]
        for o in (-SIDE, 0, SIDE): px.append(m[:, 0] - t[:, 1] * o); py.append(m[:, 1] + t[:, 0] * o)
    x, y = np.array(px).T.ravel(), np.array(py).T.ravel()

    # Benches: 9 points in a 2 x 2 m square, so we also know which benches are in shade
    from pyproj import Transformer
    B = [q for q in json.load(open(sys.argv[2], encoding='utf8'))['elements'] if q['tags'].get('amenity') == 'bench' and q['tags'].get('access') not in ('private', 'no')]
    bx, by = Transformer.from_crs(4326, 2180, always_xy=True).transform([q['lon'] for q in B], [q['lat'] for q in B]); n0 = len(x)
    x = np.r_[x, np.array([np.array(bx) + i for i in (-1, 0, 1) for j in (-1, 0, 1)]).T.ravel()]; y = np.r_[y, np.array([np.array(by) + j for i in (-1, 0, 1) for j in (-1, 0, 1)]).T.ravel()]

    with rasterio.open(U + 'DSM_bldg_2m.tif') as r: dsm = r.read(1); T = r.transform
    with rasterio.open(U + 'CDSM_2m.tif') as r: veg = r.read(1)
    dsm[~np.isfinite(dsm)] = -9999; veg = np.where(np.isfinite(veg) & (veg >= 2.5), veg, 0).astype('float32')
    with rasterio.open(U + 'DEM.tif') as r:          # bare ground, so points under a roof edge start on the ground
        dem = r.read(1); D = r.transform; dn = r.nodata
    c = np.clip(((x - D.c) / D.a).astype(int), 0, dem.shape[1] - 1); w = np.clip(((D.f - y) / D.a).astype(int), 0, dem.shape[0] - 1)
    z0 = dem[w, c].astype('float32'); bad = ~np.isfinite(z0) | (z0 < 20) | (z0 > 250)
    del dem
    cc = np.clip(((x - T.c) / 2).astype(int), 0, dsm.shape[1] - 1); rr = np.clip(((T.f - y) / 2).astype(int), 0, dsm.shape[0] - 1)
    z0[bad] = dsm[rr, cc][bad]
    top = float((dsm + veg).max()) + 1
    print(f'{len(x)} points, ground missing {bad.sum()}, highest point {top:.0f} m, {time.time()-t0:.0f} s', flush=True)

    conv = (LON - 19) * math.sin(math.radians(LAT))   # map north vs true north
    sunlit = np.zeros((start[-1], len(TIMES)), 'uint8'); bench = np.zeros((len(B), len(TIMES)), 'uint8'); S = []
    for k, m in enumerate(TIMES):
        alt, az = sun(m); S.append((round(alt, 1), round(az, 1))); a = math.radians(az - conv)
        o = cast(x, y, z0, dsm, veg, T.c, T.f, 2.0, math.sin(a), math.cos(a), math.tan(math.radians(alt)), top)
        sunlit[:, k] = o[:n0].reshape(-1, 9).sum(1); bench[:, k] = o[n0:].reshape(-1, 9).sum(1)
        print(f'{m//60:02d}:{m%60:02d} sun {alt:.1f} deg, {az:.0f}: {o.mean():.3f} sunlit, {time.time()-t0:.0f} s', flush=True)
    tun = (np.array(flag)[e] & 4) > 0; sunlit[tun] = 0
    np.savez_compressed(sys.argv[1], u=U_, v=V_, L=L, flag=flag, name=name, names=np.array(list(names)), start=start, sunlit=sunlit,
        xy=XY, gx=np.concatenate(geo), gn=[len(c) for c in geo], sun=S, times=TIMES, mid=np.c_[x, y][:n0][4::9], bench=bench, bxy=np.c_[bx, by], date='-'.join(f'{q:02d}' for q in DATE))

if __name__ == '__main__': main()
