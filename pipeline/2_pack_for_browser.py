"""Step 2. Make small files for the browser: walking network, sun values, places, benches.
Usage: SHADE_DATA=<data folder> python 2_pack_for_browser.py ../docs/data work/osm_places.json work/osm_daily.json work/sun_06.npz work/sun_07.npz work/sun_08.npz
Private ways are left out. Only the largest connected part of the network is kept."""
import sys, json, gzip, os, numpy as np, shapely, geopandas as gpd, networkx as nx
from pyproj import Transformer
from scipy.spatial import cKDTree
sys.stdout.reconfigure(encoding='utf-8')
out, osm, daily, *src = sys.argv[1:]; os.makedirs(out, exist_ok=True)
P = os.environ['SHADE_DATA'].rstrip('/') + '/'
M = [np.load(f) for f in src]; d = M[0]; tr = Transformer.from_crs(2180, 4326, always_xy=True); back = Transformer.from_crs(4326, 2180, always_xy=True)
u, v, L, flag, name, start = (d[k] for k in ('u', 'v', 'L', 'flag', 'name', 'start')); names = [str(n) for n in d['names']]
npc = np.diff(start); g0 = np.r_[0, np.cumsum(d['gn'])]; xy = d['gx']

ok = (flag & 2) == 0
G = nx.Graph(); G.add_edges_from(zip(u[ok], v[ok])); big = max(nx.connected_components(G), key=len)
ok &= np.array([a in big for a in u]); E = np.where(ok)[0]
nodes = np.unique(np.r_[u[E], v[E]]); new = np.full(len(d['xy']), -1); new[nodes] = np.arange(len(nodes))
NXY = d['xy'][nodes]
print(f'kept {len(E)} of {len(u)} edges, {L[E].sum()/1000:.0f} of {L.sum()/1000:.0f} km, {len(nodes)} nodes')

# Pavements have no name in OSM: give them the name of the parallel street next to them (within 25 m)
mk = lambda i: shapely.LineString(xy[g0[i]:g0[i + 1]]); ln = np.array([mk(i) for i in E]); name = name.copy()
c0 = np.array([l.coords[0] for l in ln]); c1 = np.array([l.coords[-1] for l in ln]); ang = np.degrees(np.arctan2(*(c1 - c0).T)) % 180
has = name[E] > 0; T_ = shapely.STRtree(ln[has]); hi = np.where(has)[0]; no = np.where(~has & (L[E] > 8))[0]
a_, b_ = T_.query(shapely.line_interpolate_point(ln[no], .5, normalized=True), predicate='dwithin', distance=25)
df = np.abs(ang[no[a_]] - ang[hi[b_]]); df = np.minimum(df, 180 - df); dd = shapely.distance(shapely.line_interpolate_point(ln[no[a_]], .5, normalized=True), ln[hi[b_]])
o_ = np.lexsort((dd, a_)); o_ = o_[df[o_] < 20]; f_ = np.unique(a_[o_], return_index=True)[1]; near = E[no[a_[o_][f_]]]; name[near] = name[E[hi[b_[o_][f_]]]]
print(f'street names: {has.sum()} edges had one, {len(near)} pavements got one')

def q(a):
    lo, la = tr.transform(a[:, 0], a[:, 1]); return np.round(np.c_[lo, la] * 1e6).astype('int32')
nq = q(NXY); gc, inner = [], []
for i in E:                                              # inner points only; ends come from the nodes
    s = shapely.simplify(shapely.LineString(xy[g0[i]:g0[i + 1]]), .7); c = np.asarray(s.coords)[1:-1]; gc.append(len(c)); inner.append(c)
inner = np.concatenate(inner); iq = q(inner)
pcs = np.concatenate([np.arange(start[i], start[i + 1]) for i in E])
used = sorted({name[i] for i in E}); nmap = {a: j for j, a in enumerate(used)}
parts = dict(node=nq.ravel(), u=new[u[E]].astype('uint32'), v=new[v[E]].astype('uint32'), len=np.maximum(1, np.round(L[E] * 10)).astype('uint32'),
    npc=npc[E].astype('uint16'), name=np.array([nmap[name[i]] for i in E], 'uint16'), gn=np.array(gc, 'uint16'), flag=flag[E].astype('uint8'), geom=iq.ravel())
head, blob, o = {}, b'', 0
for k, a in sorted(parts.items(), key=lambda t: -t[1].itemsize):
    b = a.tobytes(); head[k] = [a.dtype.name, o, len(a)]; b += b'\0' * (-len(b) % 4); blob += b; o += len(b)
z = gzip.compress(blob, 9, mtime=0); open(out + '/network.bin.gz', 'wb').write(z)

city = gpd.read_file(P + 'Parks/Poznan/Processed/Boundary.shp').set_crs(2180, allow_override=True).geometry.union_all()
tree = cKDTree(NXY); J = json.load(open(osm, encoding='utf8')); D = json.load(open(daily, encoding='utf8'))
nmi = [i for i in E if names[name[i]]]; mids = np.array([shapely.LineString(xy[g0[i]:g0[i + 1]]).interpolate(.5, True).coords[0] for i in nmi]); st = cKDTree(mids)
def street(x, y):
    q_, i = st.query([x, y]); return names[name[nmi[i]]] if q_ < 120 else ''
binside = shapely.contains_xy(city, *d['bxy'].T) & (tree.query(d['bxy'])[0] < 100)       # benches inside the city and near a path
months = {}
for q_ in M:                                              # one small file per month: paths first, then benches
    S = np.minimum(q_['sunlit'][pcs], 9); S = S if S.shape[0] % 2 == 0 else np.r_[S, np.zeros((1, S.shape[1]), 'uint8')]
    by = np.c_[(S[0::2] | (S[1::2] << 4)).T.astype('uint8'), (q_['bench'][binside] > 4).T.astype('uint8')]; k = str(q_['date'])[5:7]
    z_ = gzip.compress(by.tobytes(), 9, mtime=0); open(f'{out}/sun_{k}.bin.gz', 'wb').write(z_); months[k] = str(q_['date']); print('sun', k, f'{len(z_)/1e6:.2f} MB', f'mean sun {S.mean()/9:.3f}, benches in shade 15:00 {(q_["bench"][binside][:, 16] <= 4).mean():.2f}')
places = {}
KIND = [('amenity', {'university': 'uni', 'hospital': 'health', 'clinic': 'health', 'library': 'culture', 'theatre': 'culture', 'marketplace': 'market', 'bench': 0, 'drinking_water': 0, 'toilets': 0}),
        ('building', {'dormitory': 'dorm'}), ('leisure', {'park': 'park'}), ('tourism', {'attraction': 'culture', 'museum': 'culture', 'zoo': 'park'}), ('shop', {'mall': 'market'}),
        ('railway', {'tram_stop': 'stop', 'station': 'station'}), ('place', dict.fromkeys(('suburb', 'neighbourhood', 'quarter'), 'area') | {'square': 'square'}), ('natural', {'water': 'water'})]
shapely.prepare(city)
for e in J['elements']:
    t = e['tags']; p = e.get('center', e); x, y = back.transform(p['lon'], p['lat'])
    if not shapely.contains_xy(city, x, y): continue
    a = t.get('amenity')
    if a in ('bench', 'drinking_water', 'toilets'): continue
    k = next((m[t[q_]] for q_, m in KIND if t.get(q_) in m), None)
    if not k or 'name' not in t: continue
    n = t['name'].split(';')[0].strip(); dist, i = tree.query([x, y])
    if dist > 250: continue
    if k == 'dorm' and not n.lower().startswith(('dom', 'bursa', 'student', 'ds')): n = n
    places.setdefault((n, k), []).append((x, y, int(i)))
rows = []
for (n, k), l in places.items():
    x, y, _ = np.mean(l, 0)
    if k in ('stop',) or max(abs(l[0][0] - a[0]) + abs(l[0][1] - a[1]) for a in l) < 600: l = [(x, y, 0)]
    for x, y, _ in l[:3]: rows.append([n, k, *q(np.array([[x, y]]))[0].tolist(), '' if k in ('area', 'water', 'park') else street(x, y)])
mid = {}
for i in E:
    if names[name[i]]: mid.setdefault(name[i], []).append((L[i], *xy[g0[i]:g0[i + 1]].mean(0)))
for k, l in mid.items():
    l = np.array(l); c = np.average(l[:, 1:], axis=0, weights=l[:, 0]); j = np.argmin(np.hypot(*(l[:, 1:] - c).T)); rows.append([names[k], 'street', *q(l[j:j + 1, 1:])[0].tolist(), ''])
KD = {'supermarket': 'shop', 'convenience': 'shop', 'greengrocer': 'shop', 'bakery': 'bakery', 'fitness_centre': 'gym', 'sports_centre': 'gym', 'swimming_pool': 'gym', 'fitness_station': 'gym', 'track': 'gym',
      'pharmacy': 'pharmacy', 'doctors': 'health', 'post_office': 'post', 'cafe': 'cafe', 'community_centre': 'club', 'social_centre': 'club'}
for e in D['elements']:                                   # shops, gyms, clubs: keep every branch, with its street
    t = e['tags']; p = e.get('center', e); x, y = back.transform(p['lon'], p['lat']); k = next((KD[t[q_]] for q_ in ('shop', 'leisure', 'amenity') if t.get(q_) in KD), None)
    if k == 'gym' and t.get('sport', '') in ('billiards', 'karting', 'shooting', 'laser_tag', 'paintball', 'bowling', '10pin') or 'gokart' in t['name'].lower(): continue
    if t.get('amenity') == 'social_facility' and ('senior' in str(t).lower() or 'klub' in t['name'].lower()): k = 'club'
    if k and shapely.contains_xy(city, x, y) and tree.query([x, y])[0] < 250: rows.append([t['name'].split(';')[0].strip(), k, *q(np.array([[x, y]]))[0].tolist(), street(x, y)])
rows.sort(key=lambda r: r[0])
def pts(a): return q(np.array(a)).ravel().tolist()
json.dump(dict(months=months, times=d['times'].tolist(), parts=head, nodes=len(nodes), edges=len(E), pieces=int(npc[E].sum()), km=round(L[E].sum() / 1000),
    names=[names[i] for i in used], osm=J['osm3s']['timestamp_osm_base'][:10], places=rows, bench=pts(d['bxy'][binside])), open(out + '/city.json', 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
print(f'network.bin.gz {len(z)/1e6:.2f} MB, city.json {os.path.getsize(out+"/city.json")/1e6:.2f} MB; places {len(rows)}, benches {binside.sum()}')
