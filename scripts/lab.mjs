// node scripts/lab.mjs name "query" ...  -> shots/name.png
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const [W, H] = (process.env.SIZE || '1280x720').split('x').map(Number);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--no-sandbox'] });
for (let i = 2; i < process.argv.length; i += 2) {
  const p = await b.newPage({ viewport: { width: W, height: H } });
  const seen = new Set();
  p.on('console', (m) => { const t = m.text().slice(0, 600); if (!seen.has(t) && !/deprecated|404/.test(t) && ['error', 'warning'].includes(m.type())) { seen.add(t); console.log(m.type(), t); } });
  p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:4391/lab.html?' + process.argv[i + 1]);
  await p.waitForFunction('window.done', null, { timeout: +(process.env.T || 240000) }).catch(async () => console.log('timeout', await p.evaluate('JSON.stringify(window.prog)')));
  console.log(process.argv[i], JSON.stringify(await p.evaluate('window.done')));
  await p.waitForTimeout(400);
  writeFileSync(`shots/${process.argv[i]}.png`, Buffer.from((await p.evaluate('window.grab()')).split(',')[1], 'base64'));
  await p.close();
}
await b.close();
