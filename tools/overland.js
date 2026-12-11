// Prints "yes" for a short flight (under 2000 km) that is mostly over land: those get a closer cruise zoom and more town names.
const P = require('../data/countries-poly.json'), p = JSON.parse(require('fs').readFileSync(process.argv[2], 'utf8')).points;
const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const onLand = q => { const x = ((q.lon + 540) % 360) - 180; return P.some(c => c.p.some(poly => inRing(poly[0], x, q.lat))); };
const rad = Math.PI / 180, a = p[0], b = p[p.length - 1];
const km = 6371 * Math.acos(Math.min(1, Math.sin(a.lat * rad) * Math.sin(b.lat * rad) + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad)));
const share = p.filter(onLand).length / p.length;
console.error(`distance ${Math.round(km)} km, ${Math.round(share * 100)}% over land`);
console.log(km < 2000 && share >= 0.7 ? 'yes' : 'no');
