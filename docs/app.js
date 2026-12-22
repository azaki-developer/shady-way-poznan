import { TEXT } from './text.js';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], hm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`, r0 = Math.round, ABC = 'ABCDE', MAX = 5;
const today = new Date(), mon = today.getMonth() + 1, summer = mon >= 6 && mon <= 8, nowT = Math.round((today.getHours() * 60 + today.getMinutes()) / 30) * 30;
const S = { lang: navigator.language?.startsWith('pl') ? 'pl' : 'en', mode: 'trip', pts: [null, null], back: false, goal: 30, month: mon === 6 ? '06' : mon === 8 || mon === 9 ? '08' : '07', t: summer && nowT >= 420 && nowT <= 1200 ? nowT : 900, extra: 2, speed: 75, noSteps: false, active: 0, res: null, rounds: [], ri: 0, day: null, near: null, msg: '' };
let META = { places: [], times: [] }, T = TEXT[S.lang], ready = false;

// ---- worker: all route maths runs beside the page, on this device
const W = new Worker('worker.js', { type: 'module' }), wait = new Map(); let wid = 0;
const ask = (f, a) => new Promise(ok => { wait.set(++wid, ok); W.postMessage([wid, f, a]); });
W.onmessage = ({ data: [i, r] }) => { wait.get(i)(r); wait.delete(i); };

// ---- map
const map = window.map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/positron', center: [16.921, 52.4065], zoom: 14.1, minZoom: 10.5, maxZoom: 18.5, maxBounds: [[16.5, 52.2], [17.3, 52.6]], attributionControl: { compact: true, customAttribution: 'Shadows: own model, heights GUGiK' }, dragRotate: false, pitchWithRotate: false });
map.touchZoomRotate.disableRotation(); map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
const FC = f => ({ type: 'FeatureCollection', features: f }), line = (c, p = {}) => ({ type: 'Feature', properties: p, geometry: { type: 'LineString', coordinates: c } }); let mapOK = false, label;
map.on('load', () => {
  label = map.getStyle().layers.find(l => l.type === 'symbol')?.id;
  for (const id of ['short', 'shade', 'rest']) map.addSource(id, { type: 'geojson', data: FC([]) });
  const w = (a, b, c) => ['interpolate', ['linear'], ['zoom'], 12, a, 15, b, 18, c], round = { 'line-cap': 'round', 'line-join': 'round' };
  map.addLayer({ id: 'short0', type: 'line', source: 'short', layout: round, paint: { 'line-color': '#fff', 'line-width': w(5, 8, 13), 'line-opacity': .9 } }, label);
  map.addLayer({ id: 'short1', type: 'line', source: 'short', paint: { 'line-color': '#14213D', 'line-width': w(2.5, 4, 6), 'line-dasharray': [1.6, 1] } }, label);
  map.addLayer({ id: 'shade0', type: 'line', source: 'shade', layout: round, paint: { 'line-color': '#14213D', 'line-width': w(7.5, 13, 20) } }, label);
  map.addLayer({ id: 'shade01', type: 'line', source: 'shade', layout: round, paint: { 'line-color': '#fff', 'line-width': w(6, 11, 17) } }, label);
  map.addLayer({ id: 'shade1', type: 'line', source: 'shade', layout: { 'line-join': 'round' }, paint: { 'line-color': ['case', ['>', ['get', 's'], .5], '#FFD60A', '#2F6FED'], 'line-width': w(4, 7.5, 12) } }, label);
  map.addLayer({ id: 'rest', type: 'circle', source: 'rest', minzoom: 14, paint: { 'circle-radius': 5, 'circle-color': ['case', ['==', ['get', 's'], 1], '#FFD60A', '#2F6FED'], 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } });
  if (innerWidth <= 820) $('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
  const pop = new maplibregl.Popup({ closeButton: false, offset: 10 });
  map.on('mousemove', 'rest', e => pop.setLngLat(e.features[0].geometry.coordinates).setText(e.features[0].properties.s ? T.benchSun : T.benchShade).addTo(map)); map.on('mouseleave', 'rest', () => pop.remove());
  mapOK = true; shadow(); draw(); fit();
});
map.on('click', e => { if (S.active !== null && ready) choose(S.active, { ll: [e.lngLat.lng, e.lngLat.lat] }); });

// ---- shadow layers: load the new half hour first, then swap, so the map never flashes
const used = [], sid = () => `sh${S.month}${hm(S.t).replace(':', '')}`;
function shadow() {
  if (!mapOK) return; const id = sid();
  if (!map.getSource(id)) {
    map.addSource(id, { type: 'raster', tiles: [new URL(`shade/${S.month}/${id.slice(4)}/`, location.href).href + '{z}/{x}/{y}.webp'], tileSize: 512, minzoom: 11, maxzoom: 14, bounds: [16.74, 52.30, 17.06, 52.50] });
    map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0, 'raster-opacity-transition': { duration: 200 }, 'raster-fade-duration': 0 } }, 'short0');
  }
  used.splice(0, used.length, ...used.filter(u => u !== id), id);
  const show = () => { if (sid() !== id || !map.getLayer(id)) return; for (const u of used) if (map.getLayer(u)) map.setPaintProperty(u, 'raster-opacity', u === id ? .72 : 0); while (used.length > 5) { const o = used.shift(); map.removeLayer(o); map.removeSource(o); } };
  const h = e => { if (e.sourceId === id && map.isSourceLoaded(id)) { map.off('sourcedata', h); show(); } }; map.on('sourcedata', h); setTimeout(() => { map.off('sourcedata', h); show(); }, 1200);
}

// ---- the list of stops
const pins = [], nameOf = p => !p ? '' : p.place ? p.place[0] + (p.place[4] && ['shop', 'bakery', 'pharmacy', 'gym', 'cafe', 'post'].includes(p.place[1]) ? `, ${p.place[4]}` : '') : p.here ? T.here : p.bench ? T.bench1 + (p.street ? `, ${p.street}` : '') : p.street ? T.near(p.street) : T.point;
const slots = () => S.mode === 'round' ? 1 : S.pts.length, chosen = () => S.pts.slice(0, slots()).filter(Boolean), full = () => chosen().length === slots();
function markers() {
  pins.forEach(p => p.remove()); pins.length = 0;
  S.pts.slice(0, slots()).forEach((p, i) => {
    if (!p) return; const el = document.createElement('div'); el.className = 'pin'; el.textContent = ABC[i];
    const m = new maplibregl.Marker({ element: el, anchor: 'bottom-left', draggable: true }).setLngLat(p.ll).addTo(map); m.on('dragend', () => { const l = m.getLngLat(); choose(i, { ll: [l.lng, l.lat] }, true); }); pins.push(m);
  });
}
const PIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.4"/></svg>';
function rows() {
  const box = $('#stops'), n = slots(); box.innerHTML = '';
  for (let i = 0; i < n; i++) {
    const p = S.pts[i], f = document.createElement('div'), last = i === n - 1 && !S.back; f.className = 'f'; f.dataset.i = i;
    f.innerHTML = `<label for="p${i}"><b>${ABC[i]}</b>${i === 0 ? T.from : n === 2 ? T.to : T.stopN}</label><input id="p${i}" role="combobox" aria-expanded="false" aria-controls="ls${i}" aria-autocomplete="list" placeholder="${T.ph}"><button type="button" class="m" aria-label="${T.pick}" title="${T.pick}">${PIN}</button><button type="button" class="x" aria-label="${T.clear}">×</button><ul id="ls${i}" role="listbox" hidden></ul>` +
      (i && !last && p ? `<div class="stay"><label for="st${i}">${T.stay}</label><select id="st${i}">${[0, 10, 20, 30, 45, 60, 90, 120].map(m => `<option value="${m}"${m === (p.stay || 0) ? ' selected' : ''}>${m} min</option>`).join('')}</select></div>` : '');
    f.querySelector('.x').hidden = !p && n < 3; f.querySelector('.m').classList.toggle('only', !p && n < 3); box.append(f); search(f, i); f.querySelector('input').value = nameOf(p);
    f.querySelector('.m').onclick = () => { S.active = i; hint(); };
    f.querySelector('.x').onclick = () => { if (S.mode === 'trip' && S.pts.length > 2) S.pts.splice(i, 1); else S.pts[i] = null; S.near = null; next(); all(true); };
    const st = f.querySelector('select'); if (st) st.onchange = () => { S.pts[i].stay = +st.value; go(true); };
  }
  $('#more').hidden = S.mode === 'round' || !S.pts.every(Boolean); $('#add').hidden = S.pts.length >= MAX; $('#backL').hidden = S.mode === 'round' || !full(); $('#goalF').hidden = S.mode !== 'round'; $('#ex').hidden = S.pts.some(Boolean); hint();
}
const next = () => { const i = S.pts.slice(0, slots()).findIndex(p => !p); S.active = i < 0 ? null : i; };
function hint() {
  const a = S.active; $$('.f').forEach((f, i) => f.classList.toggle('on', i === a)); map.getCanvas().style.cursor = a === null ? '' : 'crosshair';
  $('#hint').textContent = !ready || a === null ? '' : a === 0 ? T.hint[0] : a === 1 && S.pts.length === 2 ? T.hint[1] : T.hint[2];
}
function all(newTrip) { markers(); rows(); nearList(); return go(newTrip); }
async function choose(i, p, keep) {
  p.stay = S.pts[i]?.stay || 0; S.pts[i] = p; S.near = null; S.msg = ''; next(); markers(); rows();
  if (!p.place && !p.here) { p.street ||= await ask('street', p.ll); if (S.pts[i] !== p) return; const inp = $(`#p${i}`); if (inp && document.activeElement !== inp) inp.value = nameOf(p); }
  nearList(); await go(true); if (!keep && (S.res || p.place || p.here)) fit();   // after the first tap the map stays still, so the next place is still in view
}
$('#add').onclick = () => { S.pts.push(null); S.active = S.pts.length - 1; rows(); go(true); };
$('#swap').onclick = () => { S.pts.reverse(); S.near = null; all(true); };
$('#back').onchange = e => { S.back = e.target.checked; rows(); go(true).then(fit); };
$('#mode').onchange = e => { S.mode = e.target.value; S.res = null; S.ri = 0; next(); all(true).then(fit); };
$('#goal').onchange = e => { S.goal = +e.target.value; S.ri = 0; go(true).then(fit); };
$('#other').onclick = () => { S.ri = (S.ri + 1) % S.rounds.length; S.res = S.rounds[S.ri]; paint(); fit(); };

// ---- ask for the walk. Only one question is open at a time; when the slider moves fast, the steps in between are skipped.
const query = t => { const p = S.pts.slice(0, slots()); if (S.back && S.mode === 'trip') p.push(p[0]); return { month: S.month, pts: p.map(q => q.ll), stays: p.map((q, i) => i ? q.stay || 0 : 0), start: t ?? S.t, speed: S.speed, extra: S.extra, noSteps: S.noSteps, goal: S.goal }; };
let busy = null, again = false, dayRun = 0;
function go(newTrip) { hash(); if (newTrip) { S.day = null; dayRun++; } if (busy) { again = true; return busy; } busy = (async () => { do { again = false; await once(); } while (again); busy = null; if (!S.day) day(); })(); return busy; }
async function once() {
  if (!ready || !full()) { S.res = null; S.rounds = []; return paint(); }
  const mode = S.mode, r = await ask(mode, query()); if (mode !== S.mode || !full()) { again = true; return; }
  if (r.error) { S.res = null; S.msg = { far: 'far', same: 'same', none: 'noway' }[r.error] || 'fail'; return paint(); }
  S.msg = ''; if (mode === 'round') { S.rounds = r; S.ri = Math.min(S.ri, r.length - 1); S.res = r[S.ri]; } else S.res = r; paint();
}
async function day() {
  if (!S.res || S.mode === 'round') return; const n = ++dayRun, q = query(), out = [];
  for (const t of META.times) { const s = await ask('one', { ...q, start: t }); if (n !== dayRun) return; out.push({ t, shade: s ?? 0 }); } S.day = out; days();
}

// ---- show the walk
const flatL = w => w.legs.flatMap(l => l.line), join = w => w.legs.map(l => line(l.line.flatMap((p, i) => i ? p.c.slice(1) : p.c)));
function draw() {
  if (!mapOK) return; const r = S.res;
  map.getSource('shade').setData(FC(r ? flatL(r.shade).map(p => line(p.c, { s: p.s })) : [])); map.getSource('short').setData(FC(r && !r.same ? join(r.short) : []));
  const pts = r ? r.rest.pts : (S.near?.list || []).filter(o => o.ll).map(o => [...o.ll, 0]); map.getSource('rest').setData(FC(pts.map(c => ({ type: 'Feature', properties: { s: c[2] }, geometry: { type: 'Point', coordinates: c.slice(0, 2) } }))));
}
function fit() {
  const b = new maplibregl.LngLatBounds(), sm = innerWidth <= 820, calm = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 600;
  if (S.res) for (const w of ['short', 'shade']) for (const p of flatL(S.res[w])) p.c.forEach(c => b.extend(c)); else { chosen().forEach(p => b.extend(p.ll)); S.near?.list?.forEach(o => o.ll && b.extend(o.ll)); }
  if (b.isEmpty()) return; map.fitBounds(b, { padding: sm ? { top: 60, bottom: 84, left: 36, right: 52 } : { top: 80, bottom: 130, left: 70, right: 80 }, maxZoom: S.res ? 16.5 : 15.5, duration: calm });
}
// The strip: one walk from left to right, minute by minute. Both strips share one time scale. A gap is a stop.
function strip(w, max) { let x = 0, o = ''; w.legs.forEach((l, i) => { if (i) x += 7; for (const p of l.line) { const u = p.min / max * (1000 - 7 * (w.legs.length - 1)); o += `<rect x="${x.toFixed(2)}" width="${(u + .6).toFixed(2)}" height="20" fill="${p.s > .5 ? '#FFD60A' : '#2F6FED'}"/>`; x += u; } }); return `<svg viewBox="0 0 1000 20" preserveAspectRatio="none" aria-hidden="true">${o}</svg>`; }
const row = (w, m, s) => `<b>${m} ${T.min}</b><span><b>${s} ${T.min}</b> ${T.sun}</span><span>${w.m < 950 ? r0(w.m / 10) * 10 + ' m' : (w.m / 1000).toLocaleString(S.lang, { maximumFractionDigits: 1, minimumFractionDigits: 1 }) + ' km'}</span>`;
function plan(w) {                                                   // the timetable for a trip with stops
  const ol = $('#plan'); ol.innerHTML = ''; const pts = S.pts.slice(0, slots()); if (S.back) pts.push({ ...pts[0], home: 1 }); ol.hidden = S.mode === 'round' || pts.length < 3; if (ol.hidden) return;
  pts.forEach((p, i) => { const l = w.legs[i - 1], li = document.createElement('li'), b = document.createElement('b'), s = document.createElement('small'); li.append(hm(i ? l.start + l.min : w.legs[0].start), b, s); b.textContent = p.home ? T.startAgain : `${ABC[i]}  ${nameOf(p)}`; s.textContent = !i ? T.leave : T.plan(r0(l.min), r0(l.sun)) + (p.stay && i < pts.length - 1 ? `; ${T.stayed(p.stay)}` : ''); ol.append(li); });
}
function paint() {
  const r = S.res; $('#msg').textContent = S.msg ? T[S.msg] : ''; for (const s of ['#res', '#opt', '#share']) $(s).hidden = !r; $('#day').hidden = !r || !S.day || S.mode === 'round'; draw(); if (!r) return;
  const save = r.short.sun - r.shade.sun, less = r0(save), more = r0(r.shade.min - r.short.min), m0 = r0(r.short.min), s0 = r0(r.short.sun);   // round the difference itself, so it is never hidden
  $('#win').textContent = r.round ? T.roundWin(m0, s0) : r.same || save < .05 ? T.sameT : less < 1 ? T.little : T.win(less, more);
  const max = Math.max(r.short.min, r.shade.min); $('#shN').innerHTML = row(r.shade, m0 + more, Math.max(0, s0 - less)); $('#soN').innerHTML = row(r.short, m0, s0); $('#shS').innerHTML = strip(r.shade, max); $('#soS').innerHTML = strip(r.short, max);
  $$('.walk')[1].hidden = r.same; $$('.walk h3')[0].hidden = !!r.round; $('#extraF').hidden = !!r.round; $('#other').hidden = !r.round || S.rounds.length < 2; plan(r.shade);
  const L = flatL(r.shade), by = {}; for (const p of L) if (p.name) by[p.name] = (by[p.name] || 0) + p.min; const order = [...new Set(L.map(p => p.name).filter(n => by[n] > .8))].slice(0, 6);
  $('#via').textContent = order.length ? `${T.via}: ${order.join(', ')}.` : ''; $('#rest').textContent = T.bench(r.rest.n, r.rest.shade, r0(r.rest.gap / 10) * 10) + (r.shade.steps ? ' ' + T.hasSteps : ''); days();
}
function days() {
  const d = S.day; $('#day').hidden = !d || !S.res || S.mode === 'round'; if ($('#day').hidden) return; const mx = Math.max(...d.map(q => q.shade), 5), b = $('#bars'); b.setAttribute('aria-label', T.dayB);
  b.innerHTML = d.map((q, i) => { const s = `${hm(q.t)}: ${r0(q.shade)} ${T.min} ${T.sun}`; return `<button type="button" data-m="${q.t}" aria-pressed="${q.t === S.t}" aria-label="${s}" title="${s}"><i style="height:${q.shade / mx * 82}%">${q.t === S.t ? `<em>${r0(q.shade)} ${T.min}</em>` : ''}</i>${i % 4 ? '' : `<span>${q.t / 60}</span>`}</button>`; }).join('');
  const now = d.find(q => q.t === S.t), soon = d.filter(q => q.t > S.t && q.t <= S.t + 180).sort((p, q) => p.shade - q.shade)[0], g = soon ? r0(now.shade) - r0(soon.shade) : 0; $('#tip').textContent = g >= 2 ? T.wait(hm(soon.t), g) : T.best;
}
// ---- near the start: benches in the shade, shady parks
$('#near').onclick = async e => {
  const b = e.target.closest('[data-near]'), c = e.target.closest('#cool button'); if (c) { const o = S.near.list[c.dataset.i]; if (o.ll && o.min < 1) return map.flyTo({ center: o.ll, zoom: 17.5 }); const p = S.near.what === 'parks' ? at(META.places[o.i]) : { ll: o.ll, bench: 1, street: o.street }; S.mode = 'trip'; sync(); const i = S.pts.findIndex(q => !q); $('#side').scrollTo({ top: 0, behavior: 'smooth' }); return choose(i < 0 ? S.pts.length - 1 : Math.max(i, 1), p); }
  if (!b) return; if (!S.pts[0]) { S.msg = 'coolFirst'; S.active = 0; hint(); paint(); $('#side').scrollTo({ top: 0 }); return; }
  const what = b.dataset.near, r = await ask('near', { ...query(), pts: [S.pts[0].ll], what }); S.near = { what, list: r.error ? null : r }; nearList(); if (!S.res) { draw(); fit(); }
};
function nearList() {
  const c = S.near, el = $('#cool'); el.innerHTML = ''; if (!c) return; if (!c.list?.length) { el.textContent = !c.list ? T.far : c.what === 'parks' ? T.coolNone : T.benchNone; return; }
  const h = document.createElement('h2'); h.textContent = c.what === 'parks' ? T.coolT : T.benchT; el.append(h);
  c.list.forEach((o, i) => { const q = document.createElement('button'), n = document.createElement('b'); q.type = 'button'; q.dataset.i = i; n.textContent = c.what === 'parks' ? META.places[o.i][0] : T.bench1 + (o.street ? `, ${o.street}` : ''); q.append(n, c.what === 'parks' ? T.coolRow(r0(o.min), r0(o.sun), r0(100 * (1 - o.sunHere))) : T.benchRow(r0(o.min), r0(o.sun))); el.append(q); });
}

// ---- search inside the page's own list of places (nothing is sent anywhere)
const flat = s => s.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, ''), at = p => ({ ll: [p[2] / 1e6, p[3] / 1e6], place: p }); let idx = [];
const rank = { street: 0, square: 0, dorm: 1, park: 1, station: 1, stop: 2, area: 1, market: 1, uni: 2, health: 2, culture: 2, water: 2 };
const WORDS = { shop: 'groceries supermarket shop sklep zakupy spozywczy', gym: 'gym fitness sport silownia basen', pharmacy: 'pharmacy apteka lek', bakery: 'bakery piekarnia chleb', cafe: 'cafe coffee kawiarnia kawa', club: 'club senior klub seniora dom kultury', post: 'post office poczta', park: 'park', health: 'doctor hospital lekarz przychodnia szpital', stop: 'tram przystanek tramwaj', market: 'market rynek targ' };
const km = (p, q) => Math.hypot((p[2] / 1e6 - q[0]) * 67.9, (p[3] / 1e6 - q[1]) * 111.2);
function find(q, i) {
  q = flat(q.trim()).replace(/^(ul\.?|ulica)\s+/, ''); if (q.length < 2) return []; const c = map.getCenter(), ref = (S.pts.slice(0, i).reverse().find(Boolean) || S.pts.find(Boolean))?.ll || [c.lng, c.lat], w = q.split(/\s+/), o = [];
  const cat = q.length > 2 ? Object.keys(WORDS).filter(k => WORDS[k].split(' ').some(v => v.startsWith(q)) || WORDS[k].includes(q)) : [];
  for (const [n, p, st] of idx) { const all = n + ' ' + st, hit = w.every(v => all.includes(v)), k = cat.includes(p[1]); if (!hit && !k) continue; const j = n.indexOf(w[0]); o.push([(hit && j === 0 ? 0 : hit && j > 0 && n[j - 1] === ' ' ? 1 : k ? .8 : 3) + (rank[p[1]] ?? .5) * .4 + n.length / 200 + Math.min(km(p, ref), 8) * .35, p]); }
  return o.sort((a, b) => a[0] - b[0]).slice(0, 8).map(a => ({ p: a[1], n: nameOf(at(a[1])), k: T.kinds[a[1][1]], d: km(a[1], ref) }));
}
function closeAll() { $$('.f ul').forEach(u => u.hidden = true); $$('.f>input').forEach(i => { i.setAttribute('aria-expanded', false); i.removeAttribute('aria-activedescendant'); }); }
function search(f, k) {
  const inp = f.querySelector('input'), ul = f.querySelector('ul'); let hits = [], sel = -1;
  const open = () => {
    hits = find(inp.value === nameOf(S.pts[k]) ? '' : inp.value, k); if (k === 0 && navigator.geolocation && !inp.value.trim()) hits.unshift({ here: 1, n: T.here, k: '' });
    ul.innerHTML = ''; hits.forEach((h, i) => { const li = document.createElement('li'); li.id = `o${k}-${i}`; li.role = 'option'; li.append(h.n); const s = document.createElement('span'); s.textContent = h.k + (h.d && h.d < 20 && h.p[1] !== 'street' ? `, ${h.d.toLocaleString(S.lang, { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km` : ''); li.append(s); li.onpointerdown = e => { e.preventDefault(); take(i); }; ul.append(li); }); sel = -1; ul.hidden = !hits.length; inp.setAttribute('aria-expanded', !!hits.length);
  };
  const mark = () => { [...ul.children].forEach((l, i) => l.setAttribute('aria-selected', i === sel)); ul.children[sel]?.scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', sel < 0 ? '' : `o${k}-${sel}`); };
  const take = i => { const h = hits[i]; if (!h) return; inp.blur(); if (h.here) return navigator.geolocation.getCurrentPosition(g => choose(k, { ll: [g.coords.longitude, g.coords.latitude], here: 1 }), () => { S.msg = 'noloc'; paint(); }, { timeout: 9000 }); choose(k, at(h.p)); };
  inp.onfocus = () => { S.active = k; hint(); inp.select(); closeAll(); open(); }; inp.oninput = open; inp.onblur = () => { closeAll(); setTimeout(() => { if (document.activeElement !== inp) { inp.value = nameOf(S.pts[k]); if (S.active === k && S.pts[k]) { next(); hint(); } } }, 250); };
  inp.onkeydown = e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : hits.length - (sel < 0 ? 0 : 1))) % (hits.length || 1); mark(); } else if (e.key === 'Enter') { e.preventDefault(); take(Math.max(sel, 0)); } else if (e.key === 'Escape') closeAll(); };
}

// ---- controls
function setT(t) { S.t = t; $('#t').value = t; $('#now').textContent = hm(t); $('#t').setAttribute('aria-valuetext', hm(t)); shadow(); S.near = null; nearList(); if (S.day) days(); go(false); }
$('#t').oninput = e => { stop(); setT(+e.target.value); }; $('#bars').onclick = e => { const b = e.target.closest('button'); if (b) { stop(); setT(+b.dataset.m); } };
$('#month').onchange = e => { S.month = e.target.value; S.near = null; nearList(); shadow(); go(true); };
let timer; const stop = () => { clearInterval(timer); timer = 0; $('#play').setAttribute('aria-pressed', false); $('#play').setAttribute('aria-label', T.play); };
$('#play').onclick = () => { if (timer) return stop(); $('#play').setAttribute('aria-pressed', true); $('#play').setAttribute('aria-label', T.stop); if (S.t >= 1200) setT(420); timer = setInterval(() => S.t >= 1200 ? stop() : setT(S.t + 30), 900); };
$('#extra').onchange = e => { S.extra = +e.target.value; go(true); }; $('#pace').onchange = e => { S.speed = +e.target.value; go(true); }; $('#steps').onchange = e => { S.noSteps = e.target.checked; go(true); };
const place = (n, k) => META.places.find(p => p[0] === n && p[1] === k) || META.places.find(p => p[0].startsWith(n)), close = (k, ll, a = 0) => META.places.filter(p => p[1] === k && km(p, ll) > a).sort((p, q) => km(p, ll) - km(q, ll))[0];
async function example(i) {
  Object.assign(S, { mode: 'trip', back: false, extra: 2, speed: 75, noSteps: false, active: null, ri: 0, near: null });
  if (i === 0) S.pts = [at(place('Dom Studencki Jowita', 'dorm')), at(place('Rynek Wildecki', 'square'))];
  if (i === 1) { const h = at(place('Rynek Jeżycki', 'stop')), g = { ...at(place('Gym SPOT', 'gym')), stay: 60 }, s = { ...at(close('shop', h.ll, .4)), stay: 20 }; S.pts = [h, g, s]; S.back = true; S.extra = 5; }
  if (i === 2) { S.pts = [at(place('Rynek Łazarski', 'square')), at(place('Dworzec Zachodni', 'stop'))]; S.speed = 50; S.extra = 5; }
  if (i === 3) { S.pts = [at(place('Park Cytadela', 'park')), null]; S.mode = 'round'; S.goal = 30; S.speed = 133; }
  sync(); await all(true); fit();
}
function sync() { for (const [n, v] of [['x', S.extra], ['p', S.speed], ['mode', S.mode], ['g', S.goal]]) $(`[name=${n}][value="${v}"]`).checked = true; $('#steps').checked = S.noSteps; $('#back').checked = S.back; }
function hash() { const h = [['p', S.pts.slice(0, slots()).map(p => p ? p.ll.map(v => v.toFixed(5)).join(',') + (p.stay ? ',' + p.stay : '') : '').join('~').replace(/~+$/, '')], ['m', S.month], ['t', S.t], ['x', S.extra], ['v', S.speed], ['s', S.noSteps ? 1 : ''], ['k', S.back ? 1 : ''], ['r', S.mode === 'round' ? S.goal : ''], ['l', S.lang]].filter(q => q[1] !== '').map(q => q.join('=')).join('&'); history.replaceState(null, '', '#' + h); }
$('#share').onclick = async () => { try { await navigator.clipboard.writeText(location.href); $('#share').textContent = T.copied; setTimeout(() => $('#share').textContent = T.share, 2500); } catch { prompt(T.share, location.href); } };
$('#aboutb').onclick = () => { $('#about').showModal(); $('#about').scrollTop = 0; $('#about>div').focus({ preventScroll: true }); }; $('#about>button').onclick = () => $('#about').close(); $('#about').onclick = e => { if (e.target.id === 'about') $('#about').close(); };
$$('#lang button').forEach(b => b.onclick = () => { S.lang = b.dataset.l; say(); hash(); });
function say() {
  T = TEXT[S.lang]; document.documentElement.lang = S.lang; document.title = T.title; $$('[data-t]').forEach(e => e.textContent = T[e.dataset.t]); $$('#lang button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === S.lang));
  $('#about>div').innerHTML = T.aboutH; $('#ex ul').innerHTML = T.ex.map((x, i) => `<li><button type="button" data-e="${i}">${x}</button></li>`).join(''); $('#play').setAttribute('aria-label', timer ? T.stop : T.play); $('#month').setAttribute('aria-label', T.month); $('#month').innerHTML = Object.entries(T.months).sort().map(([k, n]) => `<option value="${k}"${k === S.month ? ' selected' : ''}>${n}</option>`).join('');
  if (!ready) $('#load').textContent = T.load; rows(); nearList(); paint();
}
$('#ex').onclick = e => { const b = e.target.closest('button'); if (b && ready) example(+b.dataset.e); };

// ---- start: read a shared link, load the data
const H = Object.fromEntries(location.hash.slice(1).split('&').map(q => q.split('='))), num = (v, l) => l.includes(+v) ? +v : null;
if (TEXT[H.l]) S.lang = H.l; if (['06', '07', '08'].includes(H.m)) S.month = H.m; S.extra = num(H.x, [0, 2, 5, 10]) ?? 2; S.speed = num(H.v, [50, 75, 133]) ?? 75; S.noSteps = H.s === '1'; S.back = H.k === '1'; if (num(H.r, [20, 30, 45, 60])) { S.mode = 'round'; S.goal = +H.r; } if (H.t % 30 === 0 && H.t >= 420 && H.t <= 1200) S.t = +H.t;
$('#t').value = S.t; $('#now').textContent = hm(S.t); sync(); say();
const m = await ask('load', S.month); if (m.error) $('#load').textContent = T.fail; else {
  META = m; idx = m.places.map(p => [flat(p[0]), p, flat(p[4] || '')]); ready = true; $('#load').textContent = '';
  const read = s => { const l = s.split(',').map(Number); if (l.length < 2 || !l.every(isFinite)) return null; const p = m.places.find(p => Math.abs(p[2] / 1e6 - l[0]) < 6e-6 && Math.abs(p[3] / 1e6 - l[1]) < 6e-6); return { ...(p ? at(p) : { ll: l.slice(0, 2) }), stay: num(l[2], [10, 20, 30, 45, 60, 90, 120]) || 0 }; };
  if (H.p) { S.pts = H.p.split('~').slice(0, MAX).map(read); while (S.pts.length < 2) S.pts.push(null); for (const p of S.pts) if (p && !p.place) p.street = await ask('street', p.ll); }
  next(); await all(true); if (S.pts.some(Boolean)) fit();
}
