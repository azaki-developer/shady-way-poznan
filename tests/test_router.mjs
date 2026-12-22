// Test the routing engine: node tests/test_router.mjs work/random_trips.json
import fs from 'fs'; import zlib from 'zlib'; import { Net } from '../docs/router.js';
const D = new URL('../docs/data/', import.meta.url), meta = JSON.parse(fs.readFileSync(new URL('city.json', D))), z = zlib.gunzipSync(fs.readFileSync(new URL('network.bin.gz', D)));
const sunOf = m => { const q = zlib.gunzipSync(fs.readFileSync(new URL(`sun_${m}.bin.gz`, D))); return q.buffer.slice(q.byteOffset, q.byteOffset + q.length); };
let t = performance.now(); const net = new Net(z.buffer.slice(z.byteOffset, z.byteOffset + z.length), meta); net.setSun(sunOf('06')); console.log('load', (performance.now() - t).toFixed(0), 'ms');
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; const sp = 75, med = a => a.sort((x, y) => x - y)[a.length >> 1];
const trips = []; while (trips.length < 300) { const a = Math.floor(rnd() * net.N), b = Math.floor(rnd() * net.N), d = Math.hypot(net.X[a] - net.X[b], net.Y[a] - net.Y[b]); if (d > 500 && d < 2000) trips.push([a, b]); }
const pair = (a, b, h, v, x, n) => { const r = net.tour([a, b], [], h, v, x, n); for (const w of [r.short, r.shade]) w.es = w.legs[0].es; return r; };
const dump = []; let bad = 0; const ms = [];
for (const [h, ex] of [[540, 2], [780, 2], [780, 5], [960, 2], [960, 5], [780, 0]]) {
  const save = [], pct = [], add = [], s0 = []; let gain = 0;
  for (const [a, b] of trips) {
    const q = performance.now(), r = pair(a, b, h, sp, ex, false); ms.push(performance.now() - q);
    if (r.shade.min > r.short.min + ex + 1e-6 || r.shade.sun > r.short.sun + 1e-9) bad++;
    let c = a; for (const e of r.shade.es) { if (net.u[e] === c) c = net.v[e]; else if (net.v[e] === c) c = net.u[e]; else bad++; } if (c !== b) bad++;
    save.push(r.short.sun - r.shade.sun); s0.push(r.short.sun); add.push(r.shade.min - r.short.min); if (r.short.sun > 0) pct.push((r.short.sun - r.shade.sun) / r.short.sun); if (r.short.sun - r.shade.sun >= 1) gain++;
    if (h === 780 && ex === 2) dump.push([a, b, r.short.m]);
  }
  const S = a => a.reduce((x, y) => x + y, 0);
  console.log(`${h / 60}:00 extra<=${ex}  sun on shortest ${(S(s0) / 300).toFixed(1)} min, saved mean ${(S(save) / 300).toFixed(1)} median ${med(save).toFixed(1)} min (${(100 * S(save) / S(s0)).toFixed(0)}% of all sun minutes), added mean ${(S(add) / 300).toFixed(1)} min, trips that save >=1 min: ${(gain / 3).toFixed(0)}%`);
}
// Is the quick search good enough? Compare with a slow search over 60 values of sun aversion.
let miss = 0, worst = 0; for (const [a, b] of trips.slice(0, 80)) { const r = pair(a, b, 960, sp, 5, false), sc = w => w.sun + .25 * w.min; let best = sc(r.short); for (let i = 0; i < 60; i++) { const w = net.measure(a, net.path(a, b, 960, sp, .2 * 1.1 ** i, false), 960, sp); if (w.min <= r.short.min + 5) best = Math.min(best, sc(w)); } const g = sc(r.shade) - best; miss += Math.max(0, g); worst = Math.max(worst, g); }
console.log(`against a slow search: ${(miss / 80).toFixed(2)} min worse on average, ${worst.toFixed(1)} min at most`);
console.log('broken rules', bad, '| one trip: median', med(ms).toFixed(0), 'ms, max', Math.max(...ms).toFixed(0), 'ms');
// Months, walks with stops, round walks, benches
for (const m of ['06', '07', '08']) { net.setSun(sunOf(m)); let a = 0, b = 0; for (const [p, q] of trips) { const r = pair(p, q, 960, sp, 2, false); a += r.short.sun; b += r.shade.sun; } console.log(`month ${m}, 16:00, extra<=2: sun ${(a / 300).toFixed(1)} -> ${(b / 300).toFixed(1)} min (${(100 * (1 - b / a)).toFixed(0)}% less)`); }
let tb = 0, tm = []; for (let i = 0; i + 4 < 200; i += 4) { const c = trips[i][0], p = [c]; while (p.length < 5) { const n = Math.floor(rnd() * net.N), d = Math.hypot(net.X[n] - net.X[c], net.Y[n] - net.Y[c]); if (d > 200 && d < 1500) p.push(n); } const q = performance.now(), r = net.tour([...p, p[0]], [0, 30, 60, 0, 10, 0], 780, sp, 5, false); tm.push(performance.now() - q);
  if (r.shade.min > r.short.min + 5.001 || r.shade.sun > r.short.sun + 1e-9 || r.shade.legs.length !== 5) tb++; const l = r.shade.legs; if (Math.abs(l[1].start - (l[0].start + l[0].min + 30)) > 1e-6 || Math.abs(l[2].start - (l[1].start + l[1].min + 60)) > 1e-6) tb++; }
console.log('4 stops and back: broken rules', tb, 'median', med(tm).toFixed(0), 'ms');
let rn = 0, off = 0, rep = 0, rs = 0, rm = 0; tm = []; for (const [a] of trips.slice(0, 60)) { const q = performance.now(), l = net.round(a, 30, 900, sp, false); tm.push(performance.now() - q); if (!l.length) continue; rn++; const w = l[0]; let c = a; for (const g of w.legs) for (const e of g.es) c = net.u[e] === c ? net.v[e] : net.u[e]; if (c !== a) tb++; off = Math.max(off, Math.abs(w.min - 30)); rep += w.same; rs += w.sun; rm += w.min; }
console.log(`round walks of 30 min: found for ${rn} of 60 starts, at most ${off.toFixed(1)} min off, ${(100 * rep / rn).toFixed(0)}% walked twice, ${(100 * rs / rm).toFixed(0)}% in sun, median ${med(tm).toFixed(0)} ms, not closed ${tb}`);
let sn = 0; for (const [a] of trips.slice(0, 60)) if (net.seats(a, 900, sp, 2, false).length) sn++; console.log('a shaded bench near the start:', sn, 'of 60');
if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(dump));
