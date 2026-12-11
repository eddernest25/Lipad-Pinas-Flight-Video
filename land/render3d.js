// node land/render3d.js stills            -> frames at several points along the route
// node land/render3d.js clip START SECS   -> video clip starting START km before the destination
const http = require('http'), fs = require('fs'), path = require('path'), { spawnSync } = require('child_process'), { chromium } = require('playwright');
const KEY = process.env.GOOGLE_MAP_TILES_KEY, route = JSON.parse(fs.readFileSync('out/route.json')), [mode, startArg, secsArg] = process.argv.slice(2);
const CES = path.join(__dirname, '..', 'node_modules/cesium/Build/Cesium'), TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/') { r.writeHead(200, { 'content-type': 'text/html' }); return r.end(fs.readFileSync(path.join(__dirname, 'view3d.html'))); }
  const f = path.join(CES, u.replace(/^\/cesium\//, ''));
  if (u.startsWith('/cesium/') && f.startsWith(CES) && fs.existsSync(f)) { r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); return fs.createReadStream(f).pipe(r); }
  r.writeHead(404); r.end();
});
(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', e => console.log('[page]', e.message.slice(0, 200)));
  page.on('console', m => { if (m.type() === 'error') console.log('[console]', m.text().replace(KEY, '***').slice(0, 200)); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => window.Cesium, null, { timeout: 60000 });
  await page.evaluate(([k, r]) => window.init(k, r), [KEY, route]);
  const total = await page.evaluate(() => window.total());
  if (mode === 'stills') {
    for (const [name, km] of [['1_manila', .3], ['2_plains', total * .45], ['3_foothills', total - 30], ['4_mountains', total - 14], ['5_baguio', total - .6]]) {
      await page.evaluate(() => { H = null; });
      const t = Date.now(), r = await page.evaluate(k => window.view(k, 60000), km);
      await page.screenshot({ path: `out/${name}.png` }); console.log(name, JSON.stringify(r), Date.now() - t, 'ms');
    }
  } else {
    const fps = 24, n = fps * +secsArg, from = total - +startArg, speed = .35;   // km driven per video second
    fs.mkdirSync('out/frames', { recursive: true }); const t = Date.now();
    for (let i = 0; i < n; i++) {
      await page.evaluate(k => window.view(k, i ? 12000 : 60000), from + speed * i / fps);
      await page.screenshot({ path: `out/frames/f${String(i).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 90 });
      if (i % 24 === 0) console.log('frame', i, ((Date.now() - t) / 1000).toFixed(0) + 's');
    }
    const dir = path.join(__dirname, '..', 'assets/music-local'), music = path.join(dir, fs.readdirSync(dir).filter(f => f.endsWith('.mp3')).sort()[0]);
    const f = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', 'out/frames/f%05d.jpg', '-stream_loop', '-1', '-i', music, '-af', `afade=t=out:st=${+secsArg - 2}:d=2`,
      '-c:v', 'libx264', '-crf', '25', '-maxrate', '6M', '-bufsize', '12M', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-t', secsArg, '-movflags', '+faststart', 'out/manila-baguio-3d.mp4'], { stdio: 'inherit' });
    if (f.status) process.exit(f.status);
  }
  await browser.close(); server.close();
})().catch(e => { console.error(String(e.message).replace(KEY, '***').slice(0, 400)); process.exit(1); });
