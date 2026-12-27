// Puts words and sound on drawn frames and writes an mp4.
//   node scripts/film/cut.mjs free-pawn shots/films/free-pawn free-pawn.mp4
//   node scripts/film/cut.mjs free-pawn shots/films/free-pawn stills.jpg     one picture per shot on a sheet, or the ones
//                                                                         asked for: 5:8 is shot 5, 8 frames in
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { FPS } from './timing.js';

const [, , id, from, to, ...asked] = process.argv, { WIDTH = 1080, HEIGHT = 1920 } = process.env, site = resolve(from, 'cut');
const built = spawnSync('npx', ['vite', 'build', '-c', 'scripts/film/config.js'], { env: { ...process.env, OUT: site }, encoding: 'utf8' });
if (built.status) throw new Error(built.stderr);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = createServer((q, r) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), file = path.startsWith('/frames/') ? join(from, path.slice(8)) : join(site, path);
  if (!extname(file) || !existsSync(file)) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}).listen(0, '127.0.0.1');
await once(server, 'listening');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--no-sandbox', '--disable-gpu'] });
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.log(e.stack));
  await page.goto(`http://127.0.0.1:${server.address().port}/cut.html`);
  await page.waitForFunction(() => window.ready);
  const frames = await page.evaluate(([i, w, h]) => cut.open(i, w, h), [id, +WIDTH, +HEIGHT]);
  const draw = async (f) => { const url = await page.evaluate((n) => cut.frame(n), f); return url && Buffer.from(url.split(',')[1], 'base64'); };
  if (to.endsWith('.jpg')) {
    const at = await page.evaluate((asked) => (asked.length ? asked.map((a) => a.split(':').map(Number)).map(([i, n]) => cut.shots[i].start + n) : cut.shots.map((s) => s.start + s.motion + Math.round(s.hold / 2))), asked);
    const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-i', '-', '-vf', `scale=360:-1,tile=5x${Math.ceil(at.length / 5)}:padding=6`, '-frames:v', '1', '-q:v', '3', to], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (const f of at) ff.stdin.write(await draw(f));
    ff.stdin.end();
    await once(ff, 'close');
  } else {
    const wav = join(from, 'sound.f32');
    writeFileSync(wav, Buffer.from(await page.evaluate(() => cut.sound()), 'base64'));
    const ff = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS), '-i', '-', '-f', 'f32le', '-ar', '48000', '-ac', '1', '-i', wav,
      '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-threads', '3', '-preset', 'medium', '-crf', '17', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', to], { stdio: ['pipe', 'inherit', 'inherit'] });
    let last;
    for (let f = 0; f < frames; f++) {
      last = (await draw(f)) ?? last;
      if (!ff.stdin.write(last)) await once(ff.stdin, 'drain');
    }
    ff.stdin.end();
    const [code] = await once(ff, 'close');
    if (code) throw new Error('ffmpeg failed');
  }
  console.log(`wrote ${to}, ${(frames / FPS).toFixed(1)}s`);
} finally { await browser.close(); server.close(); }
