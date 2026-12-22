import { Net } from './router.js';
let net, meta; const MX = 111320 * Math.cos(52.41 * Math.PI / 180), MY = 111250, months = {}; let now = '';
async function unzip(url) {
  const r = await fetch(url); if (!r.ok) throw Error(url); const buf = await r.arrayBuffer(), b = new Uint8Array(buf);   // some servers unpack .gz files by themselves
  return b[0] === 31 && b[1] === 139 ? new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : buf;
}
async function month(k) { if (k === now) return; months[k] ||= await unzip(`data/sun_${k}.bin.gz`); net.setSun(months[k]); now = k; }
const pack = (w, speed, start) => ({ min: w.min, sun: w.sun, m: w.m, steps: w.steps, legs: w.legs.map(l => ({ min: l.min, sun: l.sun, start: l.start, line: net.line(l.a, l, l.start, speed) })) });
function snap(list) { const n = []; for (let i = 0; i < list.length; i++) { const r = net.nearest(...list[i]); if (r.dist > 400) return { error: 'far' }; n.push(r.node); } return n; }
const F = {
  async load(k) {
    const [j, raw] = await Promise.all([fetch('data/city.json').then(r => r.json()), unzip('data/network.bin.gz')]); meta = j; net = new Net(raw, j); await month(k);
    return { places: j.places, times: j.times, months: j.months, km: j.km, osm: j.osm };
  },
  trip({ pts, stays, start, speed, extra, noSteps }) {
    const n = snap(pts); if (n.error) return n; if (n.some((q, i) => i && q === n[i - 1])) return { error: 'same' };
    const r = net.tour(n, stays, start, speed, extra, noSteps); if (!r) return { error: 'none' };
    const short = pack(r.short, speed), shade = pack(r.shade, speed), key = w => w.legs.map(l => l.es.join()).join('|');
    return { short, shade, same: key(r.short) === key(r.shade), rest: benches(shade) };
  },
  one({ pts, stays, start, speed, extra, noSteps }) { const n = snap(pts); if (n.error) return null; return net.tour(n, stays, start, speed, extra, noSteps, true)?.shade.sun; },
  round({ pts, goal, start, speed, noSteps }) { const n = snap(pts); if (n.error) return n; const l = net.round(n[0], goal, start, speed, noSteps); return l.length ? l.map(w => { const shade = pack(w, speed); return { shade, short: shade, same: true, round: true, rest: benches(shade) }; }) : { error: 'none' }; },
  near({ pts, start, speed, extra, noSteps, what }) {
    const n = snap(pts); if (n.error) return n; if (what === 'parks') return net.cool(n[0], start, speed, 25, extra, noSteps);
    return net.seats(n[0], start, speed, extra, noSteps).map(b => { const ll = [meta.bench[2 * b.i] / 1e6, meta.bench[2 * b.i + 1] / 1e6]; return { ll, min: b.min, sun: b.sun, street: F.street(ll) }; });
  },
  street([lon, lat]) {
    const x = lon * MX, y = lat * MY; let d = 80, n = '';
    for (let e = 0; e < net.E; e++) { const s = meta.names[net.name[e]]; if (!s) continue; const i = net.u[e], j = net.v[e]; for (const q of [[net.X[i], net.Y[i]], [(net.X[i] + net.X[j]) / 2, (net.Y[i] + net.Y[j]) / 2], [net.X[j], net.Y[j]]]) { const z = Math.hypot(q[0] - x, q[1] - y); if (z < d) { d = z; n = s; } } }
    return n;
  }
};
// Benches within 20 m of the walk: how many are in shade when you pass, and the longest part without a shaded one.
function benches(w) {
  const pts = [], at = []; let m = 0; const mids = w.legs.flatMap(l => { let t = l.start; return l.line.map(p => { const a = p.c[0], b = p.c[p.c.length - 1], r = [(a[0] + b[0]) / 2 * MX, (a[1] + b[1]) / 2 * MY, m, t]; m += p.min; t += p.min; return r; }); });
  for (let i = 0; i < net.nb; i++) { const x = meta.bench[2 * i] / 1e6 * MX, y = meta.bench[2 * i + 1] / 1e6 * MY; let d = 20, h = null; for (const q of mids) { if (Math.abs(q[0] - x) > 20) continue; const z = Math.hypot(q[0] - x, q[1] - y); if (z < d) { d = z; h = q; } } if (h) { const s = net.benchSun(i, net.slice(h[3])); pts.push([meta.bench[2 * i] / 1e6, meta.bench[2 * i + 1] / 1e6, s ? 1 : 0]); if (!s) at.push(h[2]); } }
  at.sort((p, q) => p - q); let gap = 0, last = 0; for (const t of [...at, w.min]) { gap = Math.max(gap, t - last); last = t; }
  return { n: pts.length, shade: at.length, gap: gap * w.m / w.min, pts };
}
let line = Promise.resolve();                                        // one question at a time, in order
onmessage = ({ data: [id, f, arg] }) => { line = line.then(async () => { try { if (arg?.month) await month(arg.month); postMessage([id, await F[f](arg)]); } catch (e) { postMessage([id, { error: 'fail', why: String(e) }]); } }); };
