// Shade routing for the walking network of Poznań. Runs fully in the browser (or in Node for tests).
// Cost of a path piece = walking time x (1 + aversion x share of the piece in direct sun when you get there).
const D2R = Math.PI / 180, MX = 111320 * Math.cos(52.41 * D2R), MY = 111250;

const WORTH = .25;   // a detour must be worth it: one more minute of walking has to save at least 15 seconds of sun

export class Net {
  constructor(buf, meta) {
    this.m = meta;
    const T = { int32: Int32Array, uint32: Uint32Array, uint16: Uint16Array, uint8: Uint8Array };
    for (const [k, [t, o, n]] of Object.entries(meta.parts)) this[k] = new T[t](buf, o, n);
    const E = this.E = meta.edges, N = this.N = meta.nodes;
    this.ps = new Uint32Array(E + 1); this.gs = new Uint32Array(E + 1);
    for (let e = 0; e < E; e++) { this.ps[e + 1] = this.ps[e] + this.npc[e]; this.gs[e + 1] = this.gs[e] + this.gn[e]; }
    this.row = Math.ceil(meta.pieces / 2); this.nb = meta.bench.length / 2; this.wide = this.row + this.nb; this.T0 = meta.times[0]; this.K = meta.times.length;
    this.deg = new Uint32Array(N + 1);
    for (let e = 0; e < E; e++) { this.deg[this.u[e] + 1]++; this.deg[this.v[e] + 1]++; }
    for (let i = 0; i < N; i++) this.deg[i + 1] += this.deg[i];
    const p = this.deg.slice(); this.adj = new Uint32Array(2 * E);
    for (let e = 0; e < E; e++) { this.adj[p[this.u[e]]++] = e; this.adj[p[this.v[e]]++] = e; }
    this.X = new Float64Array(N); this.Y = new Float64Array(N);
    for (let i = 0; i < N; i++) { this.X[i] = this.node[2 * i] / 1e6 * MX; this.Y[i] = this.node[2 * i + 1] / 1e6 * MY; }
    this.g = new Float64Array(N); this.t = new Float64Array(N); this.from = new Int32Array(N); this.seen = new Uint32Array(N); this.done = new Uint32Array(N); this.run = 0;
  }
  setSun(buf) { this.sun = new Uint8Array(buf); }         // the sun values of one month
  benchSun(i, k) { return this.sun[k * this.wide + this.row + i] === 1; }
  slice(min) { return Math.max(0, Math.min(this.K - 1, Math.round((min - this.T0) / 30))); }
  sunAt(p, k) { const b = this.sun[k * this.wide + (p >> 1)]; return (p & 1 ? b >> 4 : b & 15) / 9; }
  edgeSun(e, k) { let s = 0; for (let p = this.ps[e]; p < this.ps[e + 1]; p++) s += this.sunAt(p, k); return s / this.npc[e]; }
  // Nearest path first (measured to its line, not to its ends), then the closer end of that path.
  nearest(lon, lat) {
    const x = lon * MX, y = lat * MY, G = this.geom, S = 1e-6; let b = 0, d = Infinity;
    for (let e = 0; e < this.E; e++) {
      const i = this.u[e], r = this.len[e] / 10 + 5; if (Math.abs(this.X[i] - x) > r + 450 || Math.abs(this.Y[i] - y) > r + 450) continue;
      for (let k = this.gs[e]; k < this.gs[e + 1] - 1; k++) {
        const x1 = G[2 * k] * S * MX - x, y1 = G[2 * k + 1] * S * MY - y, dx = G[2 * k + 2] * S * MX - x - x1, dy = G[2 * k + 3] * S * MY - y - y1, l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, -(x1 * dx + y1 * dy) / l)) : 0, q = (x1 + t * dx) ** 2 + (y1 + t * dy) ** 2;
        if (q < d) { d = q; b = e; }
      }
    }
    const i = this.u[b], j = this.v[b]; return { node: (this.X[i] - x) ** 2 + (this.Y[i] - y) ** 2 <= (this.X[j] - x) ** 2 + (this.Y[j] - y) ** 2 ? i : j, dist: Math.sqrt(d) };
  }
  // A* search. speed in metres per minute.
  path(a, b, start, speed, av, noSteps, used) {
    const run = ++this.run, { g, t, from, seen, done, X, Y, adj, deg, u, v, len, flag } = this, bx = X[b], by = Y[b];
    const h = i => Math.hypot(X[i] - bx, Y[i] - by) / speed * .998;
    let H = [], n = 0;                                    // binary heap of [key, node]
    const push = (k, i) => { let c = n++; while (c) { const p = (c - 1) >> 1; if (H[p][0] <= k) break; H[c] = H[p]; c = p; } H[c] = [k, i]; };
    const pop = () => { const r = H[0], l = H[--n]; H.length = n; if (n) { let c = 0; for (;;) { let q = 2 * c + 1; if (q >= n) break; if (q + 1 < n && H[q + 1][0] < H[q][0]) q++; if (H[q][0] >= l[0]) break; H[c] = H[q]; c = q; } H[c] = l; } return r; };
    g[a] = 0; t[a] = 0; from[a] = -1; seen[a] = run; push(h(a), a);
    while (n) {
      const i = pop()[1]; if (done[i] === run) continue; done[i] = run;
      if (i === b) { const es = []; let c = b; while (from[c] >= 0) { const e = from[c]; es.push(e); c = u[e] === c ? v[e] : u[e]; } return es.reverse(); }
      const k = this.slice(start + t[i]);
      for (let q = deg[i]; q < deg[i + 1]; q++) {
        const e = adj[q], j = u[e] === i ? v[e] : u[e]; if (done[j] === run) continue;
        const w = len[e] / 10 / speed; let c = av ? w * (1 + av * this.edgeSun(e, k)) : w; if (noSteps && flag[e] & 1) c += 30; if (used && used.has(e)) c *= 3;
        const z = g[i] + c; if (seen[j] !== run || z < g[j]) { g[j] = z; t[j] = t[i] + w; from[j] = e; seen[j] = run; push(z + h(j), j); }
      }
    }
    return null;
  }
  measure(a, es, start, speed) {                          // minutes, minutes in sun, metres
    let i = a, m = 0, s = 0, steps = 0;
    for (const e of es) { const k = this.slice(start + m), w = this.len[e] / 10 / speed; s += w * this.edgeSun(e, k); m += w; if (this.flag[e] & 1) steps++; i = this.u[e] === i ? this.v[e] : this.u[e]; }
    return { es, min: m, sun: s, m: m * speed, steps };
  }
  // One walk through all points in the given order. stays[i] = minutes spent at point i, so the sun has moved when you go on.
  walk(pts, stays, start, speed, av, noSteps) {
    const legs = [], o = { legs, min: 0, sun: 0, m: 0, steps: 0, av }; let t = start;
    for (let i = 1; i < pts.length; i++) {
      t += i > 1 ? stays[i - 1] || 0 : 0; const es = this.path(pts[i - 1], pts[i], t, speed, av, noSteps); if (!es) return null;
      const r = this.measure(pts[i - 1], es, t, speed); r.a = pts[i - 1]; r.start = t; legs.push(r); t += r.min; for (const k of ['min', 'sun', 'm', 'steps']) o[k] += r[k];
    }
    return o;
  }
  // The shortest walk, and the walk with the least sun that is at most `extra` minutes longer in total.
  tour(pts, stays, start, speed, extra, noSteps, quick) {
    const short = this.walk(pts, stays, start, speed, 0, noSteps); if (!short) return null;
    let best = short, lo = 0, hi = 0; const max = short.min + extra + 1e-6;
    const one = av => { const r = this.walk(pts, stays, start, speed, av, noSteps), ok = r.min <= max; if (ok && r.sun < short.sun - 1e-9 && r.sun + WORTH * r.min < best.sun + WORTH * best.min) best = r; return ok; };
    for (const av of quick ? [.7, 3] : [.4, 1, 2.5, 6, 15, 40]) { if (one(av)) lo = av; else { hi = av; break; } }
    if (hi && !quick) for (let i = 0; i < 4; i++) { const c = lo ? Math.sqrt(lo * hi) : hi / 2; if (one(c)) lo = c; else hi = c; }
    return { short, shade: best };
  }
  // Round walks of about `goal` minutes that start and end at the same place: try 12 directions, keep the shady ones.
  round(a, goal, start, speed, noSteps) {
    const out = [], at = (deg, s) => { const n = this.nearest((this.X[a] + s * Math.sin(deg * D2R)) / MX, (this.Y[a] + s * Math.cos(deg * D2R)) / MY); return n.dist < 250 ? n.node : -1; };
    for (let d = 0; d < 360; d += 30) {
      let s = goal * speed / 3 / 1.35, r = null;
      for (let go = 0; go < 3; go++) {
        const p = [a, at(d, s), at(d + 60, s), a]; r = null; if (p[1] < 0 || p[2] < 0 || p[1] === p[2] || p[1] === a || p[2] === a) break;
        const used = new Set(), legs = []; let t = start, same = 0; r = { legs, min: 0, sun: 0, m: 0, steps: 0, dir: d };
        for (let i = 1; i < 4; i++) { const es = this.path(p[i - 1], p[i], t, speed, 3, noSteps, used), q = this.measure(p[i - 1], es, t, speed); q.a = p[i - 1]; q.start = t; for (const e of es) { if (used.has(e)) same += this.len[e] / 10 / speed; used.add(e); } legs.push(q); t += q.min; for (const k of ['min', 'sun', 'm', 'steps']) r[k] += q[k]; }
        r.same = same / r.min; const f = goal / r.min; if (f > .9 && f < 1.1) break; s *= f;
      }
      if (r && Math.abs(r.min / goal - 1) < .2) { r.score = r.sun / r.min + r.same * .8 + Math.abs(r.min / goal - 1); out.push(r); }
    }
    out.sort((p, q) => p.score - q.score); const keep = []; for (const r of out) if (keep.every(k => { const x = Math.abs(k.dir - r.dir); return Math.min(x, 360 - x) >= 60; })) keep.push(r);
    return keep.slice(0, 4);
  }
  line(a, r, start, speed) {                              // pieces for drawing: [[lon,lat]...], sun 0-1, name
    const out = []; let i = a, m = 0;
    for (const e of r.es) {
      const fw = this.u[e] === i, c = this.coords(e); if (!fw) c.reverse(); const k = this.slice(start + m), n = this.npc[e], cum = [0];
      for (let q = 1; q < c.length; q++) cum.push(cum[q - 1] + Math.hypot((c[q][0] - c[q - 1][0]) * MX, (c[q][1] - c[q - 1][1]) * MY));
      const L = cum[cum.length - 1] || 1e-9;
      for (let p = 0; p < n; p++) out.push({ c: cut(c, cum, L * p / n, L * (p + 1) / n), s: this.sunAt(this.ps[e] + (fw ? p : n - 1 - p), k), min: this.len[e] / 10 / speed / n, name: this.m.names[this.name[e]] });
      m += this.len[e] / 10 / speed; i = fw ? this.v[e] : this.u[e];
    }
    return out;
  }
  coords(e) {
    const f = i => [this.node[2 * i] / 1e6, this.node[2 * i + 1] / 1e6], o = [f(this.u[e])];
    for (let q = this.gs[e]; q < this.gs[e + 1]; q++) o.push([this.geom[2 * q] / 1e6, this.geom[2 * q + 1] / 1e6]);
    o.push(f(this.v[e])); return o;
  }
  // Shady green places that can be reached in `maxMin` minutes.
  cool(a, start, speed, maxMin, extra, noSteps) {
    const near = this.m.places.map((p, i) => [p, i]).filter(([p]) => p[1] === 'park' || p[1] === 'water').map(([p, i]) => ({ p, i, d: Math.hypot(p[2] / 1e6 * MX - this.X[a], p[3] / 1e6 * MY - this.Y[a]) / speed })).filter(o => o.d < maxMin && o.d > 1.5);
    const k = this.slice(start), res = [];
    for (const o of near) {
      const x = o.p[2] / 1e6 * MX, y = o.p[3] / 1e6 * MY; let s = 0, l = 0;
      for (let e = 0; e < this.E; e++) { const i = this.u[e]; if (Math.abs(this.X[i] - x) < 150 && Math.abs(this.Y[i] - y) < 150) { s += this.edgeSun(e, k) * this.len[e]; l += this.len[e]; } }
      if (l < 3000 || s / l > .5) continue;
      const r = this.tour([a, this.nearest(o.p[2] / 1e6, o.p[3] / 1e6).node], [], start, speed, extra, noSteps, true); if (r && r.shade.min <= maxMin) res.push({ i: o.i, sunHere: s / l, min: r.shade.min, sun: r.shade.sun });
    }
    return res.sort((p, q) => (p.sunHere * 20 + p.sun) - (q.sunHere * 20 + q.sun)).slice(0, 5);
  }
  // The nearest benches that are in shade when you arrive.
  seats(a, start, speed, extra, noSteps) {
    const B = this.m.bench, l = []; for (let i = 0; i < this.nb; i++) { const x = B[2 * i] / 1e6 * MX, y = B[2 * i + 1] / 1e6 * MY, d = Math.hypot(x - this.X[a], y - this.Y[a]); if (d < 900) l.push([d, i, x, y]); }
    l.sort((p, q) => p[0] - q[0]); const res = [];
    for (const [d, i, x, y] of l) {
      if (res.length > 5 || this.benchSun(i, this.slice(start + d * 1.3 / speed)) || res.some(r => Math.hypot(r.x - x, r.y - y) < 70)) continue;
      const n = this.nearest(B[2 * i] / 1e6, B[2 * i + 1] / 1e6).node; if (n === a) { res.push({ i, x, y, min: 0, sun: 0 }); continue; }
      const r = this.tour([a, n], [], start, speed, extra, noSteps, true); if (r && !this.benchSun(i, this.slice(start + r.shade.min))) res.push({ i, x, y, min: r.shade.min, sun: r.shade.sun });
    }
    return res.sort((p, q) => p.min + p.sun - q.min - q.sun).slice(0, 3);
  }
}
function cut(c, cum, a, b) {
  const at = d => { let q = 1; while (q < cum.length - 1 && cum[q] < d) q++; const w = cum[q] - cum[q - 1] || 1e-9, f = Math.max(0, Math.min(1, (d - cum[q - 1]) / w)); return [c[q - 1][0] + f * (c[q][0] - c[q - 1][0]), c[q - 1][1] + f * (c[q][1] - c[q - 1][1])]; };
  const o = [at(a)]; for (let q = 1; q < cum.length - 1; q++) if (cum[q] > a + .01 && cum[q] < b - .01) o.push(c[q]); o.push(at(b)); return o;
}
