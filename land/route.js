// Gets the road route: Google Routes API first, OpenStreetMap (OSRM) if the key is not allowed to use it.
const fs = require('fs');
const TRIP = require('./trip.json'), A = TRIP.from, B = TRIP.to;
function decode(s) { let i = 0, la = 0, lo = 0; const out = [], next = () => { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < s.length) { la += next(); lo += next(); out.push([la / 1e5, lo / 1e5]); } return out; }
(async () => {
  let res, key = process.env.GOOGLE_MAP_TILES_KEY;
  try {
    const r = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', { method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline' },
      body: JSON.stringify({ origin: { location: { latLng: { latitude: A.lat, longitude: A.lon } } }, destination: { location: { latLng: { latitude: B.lat, longitude: B.lon } } }, travelMode: 'DRIVE', polylineQuality: 'HIGH_QUALITY' }) });
    const j = await r.json(); if (!r.ok || !j.routes) throw new Error(`${r.status} ${j.error && j.error.status}`);
    const g = j.routes[0]; res = { source: 'google', km: g.distanceMeters / 1000, min: parseInt(g.duration) / 60, points: decode(g.polyline.encodedPolyline) };
  } catch (e) {
    console.log('::notice title=Routes API::Google Routes not available (' + e.message + '), using OpenStreetMap routing');
    let g;
    for (let n = 1; !g; n++) try { const r = await fetch(`https://router.project-osrm.org/route/v1/driving/${A.lon},${A.lat};${B.lon},${B.lat}?overview=full&geometries=geojson&steps=true`); g = (await r.json()).routes[0]; }
      catch (err) { if (n === 5) throw err; await new Promise(w => setTimeout(w, 20000)); } const st = (g.legs || []).flatMap(l => l.steps), tot = g.distance; let acc = 0, segs = [];
    for (const s of st) { const lab = (s.ref || s.name || '').split(';')[0].trim(); const a = acc / tot; acc += s.distance; if (!lab && segs.length) { segs[segs.length - 1].b = acc / tot; continue; } if (segs.length && segs[segs.length - 1].n === lab) segs[segs.length - 1].b = acc / tot; else segs.push({ n: lab || 'Local roads', a, b: acc / tot }); }
    while (segs.length > 7 || segs.some(s => s.b - s.a < .035)) { if (segs.length < 2) break; let k = 0; segs.forEach((s, i) => { if (s.b - s.a < segs[k].b - segs[k].a) k = i; }); const j = k ? k - 1 : 1, m = segs[j]; m.a = Math.min(m.a, segs[k].a); m.b = Math.max(m.b, segs[k].b); segs.splice(k, 1); for (let i = 1; i < segs.length; i++) { if (segs[i].n === segs[i - 1].n) { segs[i - 1].b = segs[i].b; segs.splice(i--, 1); } } }
    res = { source: 'osm', roads: segs, km: g.distance / 1000, min: g.duration / 60, points: g.geometry.coordinates.map(([lo, la]) => [la, lo]) };
  }
  fs.mkdirSync('out', { recursive: true }); fs.writeFileSync('out/route.json', JSON.stringify({ ...TRIP, ...res }));
  console.log('route', res.source, res.km.toFixed(1), 'km', Math.round(res.min), 'min', res.points.length, 'points');
})().catch(e => { console.error(e); process.exit(1); });
