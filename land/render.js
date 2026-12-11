const http = require('http'), fs = require('fs'), path = require('path'), { spawnSync } = require('child_process'), { chromium } = require('playwright');
const KEY = process.env.GOOGLE_MAP_TILES_KEY || '', FPS = 30, DUR = 60, root = path.join(__dirname, '..');
const route = JSON.parse(fs.readFileSync('out/route.json'));
const cache = new Map(); let session = '';
async function openSession() {
  const r = await fetch(`https://tile.googleapis.com/v1/createSession?key=${KEY}`, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mapType: 'satellite', language: 'en-US', region: 'PH', layerTypes: ['layerRoadmap'], overlay: false, scale: 'scaleFactor2x', highDpi: true }) });
  const j = await r.json(); if (!r.ok) throw new Error('createSession ' + r.status); session = j.session;
}
const server = http.createServer(async (req, res) => {
  const m = req.url.match(/^\/tile\/(\d+)\/(\d+)\/(\d+)$/);
  if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(fs.readFileSync(path.join(__dirname, 'view.html'))); }
  if (req.url === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(fs.readFileSync(path.join(root, 'assets/logo.png'))); }
  if (m && KEY) {
    if (!cache.has(req.url)) cache.set(req.url, fetch(`https://tile.googleapis.com/v1/2dtiles/${m[1]}/${m[2]}/${m[3]}?session=${session}&key=${KEY}`).then(async r => ({ s: r.status, b: Buffer.from(await r.arrayBuffer()) })));
    const t = await cache.get(req.url); res.writeHead(t.s, { 'content-type': 'image/jpeg' }); return res.end(t.b);
  }
  res.writeHead(404); res.end();
});
(async () => {
  let attr = 'Test map';
  if (KEY) {
    await openSession();
    const la = route.points.map(p => p[0]), lo = route.points.map(p => p[1]);
    const v = await (await fetch(`https://tile.googleapis.com/tile/v1/viewport?session=${session}&key=${KEY}&zoom=13&north=${Math.max(...la)}&south=${Math.min(...la)}&east=${Math.max(...lo)}&west=${Math.min(...lo)}`)).json();
    attr = 'Google • ' + (v.copyright || 'Map data © Google') + (route.source === 'osm' ? ' • Route © OpenStreetMap contributors' : '');
  }
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', e => { console.error(e.message); process.exit(1); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.evaluate(([r, a]) => window.init(r, a), [route, attr]);
  const stills = process.argv[2];
  if (stills) { for (const s of stills.split(',')) { await page.evaluate(t => window.setTime(t), +s); await page.screenshot({ path: `out/still_${s}.png` }); } }
  else {
    const music = fs.readdirSync(path.join(root, 'assets/music-local')).filter(f => /\.(mp3|m4a|wav)$/.test(f)).sort()[0];
    const dir = 'out/frames'; fs.mkdirSync(dir, { recursive: true });
    for (let n = 0; n < FPS * DUR; n++) { await page.evaluate(t => window.setTime(t), n / FPS); await page.screenshot({ path: `${dir}/f${String(n).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 90 }); if (n % 150 === 0) console.log('frame', n); }
    const f = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', '30', '-i', `${dir}/f%05d.jpg`, ...(music ? ['-stream_loop', '-1', '-i', path.join(root, 'assets/music-local', music), '-af', `afade=t=out:st=${DUR - 2.5}:d=2.5`] : []),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '26', '-maxrate', '5M', '-bufsize', '10M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-t', String(DUR), '-movflags', '+faststart', 'out/manila-baguio.mp4'], { stdio: 'inherit' });
    if (f.status) process.exit(f.status);
  }
  console.log('map tiles requested:', cache.size);
  await browser.close(); server.close();
})().catch(e => { console.error(e.message); process.exit(1); });
