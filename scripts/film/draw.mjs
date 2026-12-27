// Draws a short's frames on the graphics card and keeps them, so a stopped run carries on where it was.
//   node scripts/film/draw.mjs free-pawn shots/films/free-pawn 0 5     shots 0 to 4
// It stops by itself after MINUTES. HELD is how finished the still pictures are: 8, 32, 128 or 512 samples a pixel.
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { plan } from './timing.js';

const [, , id, out, first = 0, end = 99] = process.argv;
const film = (await import(resolve('films', `${id}.js`))).default, shots = plan(film).filter((s) => s.i >= +first && s.i < +end);
const { HELD = 32, MINUTES = 60, WIDTH = 1080, HEIGHT = 1920, ONLY } = process.env, site = resolve(out, 'page');
mkdirSync(out, { recursive: true });
if (!existsSync(join(site, 'page.html')) || process.env.BUILD) {
  const built = spawnSync('npx', ['vite', 'build', '-c', 'scripts/film/config.js'], { env: { ...process.env, OUT: site }, encoding: 'utf8' });
  if (built.status) throw new Error(built.stderr);
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.wasm': 'application/wasm', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const server = createServer((q, r) => {
  const path = decodeURIComponent(new URL(q.url, 'http://x').pathname), file = [join(site, path), join('public', path)].find((f) => existsSync(f) && extname(f));
  if (!file) { r.writeHead(404).end(); return; }
  r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file));
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

const name = (s, n) => join(out, `${String(s.i).padStart(2, '0')}-${n === s.motion ? 'held' : String(n).padStart(3, '0')}.png`);
const wanted = shots.flatMap((s) => Array.from({ length: s.motion + 1 }, (_, n) => [s, n])).filter(([s, n]) => !existsSync(name(s, n)) && (!ONLY || (ONLY === 'held') === (n === s.motion)));
console.log(`${wanted.length} frames to draw`);
let failed = null;
if (wanted.length) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: +WIDTH, height: +HEIGHT } });
    page.on('pageerror', (e) => console.log(e.stack));
    page.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
    page.setDefaultTimeout(120000);
    await page.goto(`http://127.0.0.1:${server.address().port}/page.html`);
    await page.waitForFunction(() => window.ready);
    await page.evaluate(([i, compact]) => film.open(i, { compact }), [id, !process.env.FULL]);
    const start = Date.now();
    for (const [k, [s, n]] of wanted.entries()) {
      if (performance.now() > MINUTES * 60000) { failed = new Error(`${wanted.length - k} frames left`); break; }
      const [samples, pixels] = n === s.motion ? [+HELD] : [8, 0.45 * WIDTH * HEIGHT];
      const url = await page.evaluate(async ([i, n, samples, pixels]) => { await film.frame(film.shots[i], n); return film.shoot(samples, pixels); }, [s.i, n, samples, pixels]);
      writeFileSync(`${name(s, n)}.part`, Buffer.from(url.split(',')[1], 'base64'));
      renameSync(`${name(s, n)}.part`, name(s, n));
      if (k % 10 === 0 || n === s.motion) console.log(`${((Date.now() - start) / 1000).toFixed(0)}s ${k + 1}/${wanted.length} ${name(s, n)}`);
    }
  } catch (e) { failed = e; }
  await browser.close();
}
server.close();
if (failed) { console.error(failed.message); process.exitCode = 1; } else console.log('drawn');
