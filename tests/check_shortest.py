"""Independent check: shortest distances from the browser engine against SciPy Dijkstra."""
import sys, json, gzip, numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import dijkstra
m = json.load(open('docs/data/city.json', encoding='utf8')); z = gzip.open('docs/data/network.bin.gz').read(); g = lambda k: np.frombuffer(z, m['parts'][k][0], m['parts'][k][2], m['parts'][k][1])
u, v, l = g('u'), g('v'), g('len') / 10; o = np.lexsort((l, v, u)); a, b = np.minimum(u, v), np.maximum(u, v); o = np.lexsort((l, b, a)); a, b, l = a[o], b[o], l[o]; k = np.r_[True, (a[1:] != a[:-1]) | (b[1:] != b[:-1])]
A = coo_matrix((l[k], (a[k], b[k])), shape=(m['nodes'],) * 2).tocsr(); t = json.load(open(sys.argv[1]))[:100]
D = dijkstra(A, directed=False, indices=[q[0] for q in t], limit=9000); e = np.array([abs(D[i, q[1]] - q[2]) for i, q in enumerate(t)]); print('trips', len(t), 'largest difference', e.max().round(3), 'm')
