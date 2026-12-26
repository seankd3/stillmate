// Drives the real game. node scripts/drive.mjs step...   where a step is shot:name, wait:ms, develop:samples, click:e2, key:Enter, css:selector, js:code
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('shots', { recursive: true });
const [W, H] = (process.env.SIZE || '1920x1080').split('x').map(Number);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--no-sandbox'] });
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: +(process.env.DPR || 1) });
await p.addInitScript(() => {
  // a ledger of live GPU memory by label: read it with js:gpu()
  const live = new Map(); let peak = 0;
  const bytes = (f) => /rgba32f|rgba32u/.test(f) ? 16 : /rgba16|rg32/.test(f) ? 8 : /r8|depth16/.test(f) ? 1 : 4;
  const note = (o, size, label) => { live.set(o, { size, label }); const d = o.destroy.bind(o); o.destroy = () => { live.delete(o); d(); }; let t = 0; for (const v of live.values()) t += v.size; peak = Math.max(peak, t); return o; };
  const D = GPUDevice.prototype, T = D.createTexture, B = D.createBuffer;
  D.createTexture = function (d) { const s = d.size, w = s.width ?? s[0], h = s.height ?? s[1] ?? 1, l = s.depthOrArrayLayers ?? s[2] ?? 1; return note(T.call(this, d), w * h * l * bytes(d.format) * (d.mipLevelCount > 1 ? 1.33 : 1), `tex ${d.label || '?'} ${w}x${h}x${l} ${d.format}`); };
  D.createBuffer = function (d) { return note(B.call(this, d), d.size, `buf ${d.label || '?'}`); };
  window.gpu = (n = 24) => { let t = 0; const by = {}; for (const { size, label } of live.values()) { t += size; by[label] = (by[label] || 0) + size; } return { liveMB: t / 1e6 | 0, peakMB: peak / 1e6 | 0, top: Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${(v / 1e6).toFixed(0)} ${k}`) }; };
});
const seen = new Set();
p.on('console', (m) => { const t = m.text().slice(0, 900); if (!seen.has(t) && !/deprecated/.test(t) && ['error', 'warning'].includes(m.type())) { seen.add(t); console.log(m.type(), t); } });
p.on('pageerror', (e) => console.log('PAGEERR', e.stack));
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
await p.goto((process.env.URL || 'http://127.0.0.1:4391/') + (process.env.Q || ''));
await p.waitForFunction('!document.body.classList.contains("loading") || !document.querySelector("#fault").hidden', null, { timeout: 90000 }).catch(() => log('still loading'));
log('loaded');
async function shot(v) {
    // canvas pixels cannot be read by the headless screenshotter, so lay the interface over a grab of the canvas
    const url = await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => { game.view.photograph(); r(document.querySelector('#view').toDataURL()); })));
    writeFileSync(`shots/${v}-gl.png`, Buffer.from(url.split(',')[1], 'base64'));
    await p.evaluate((u) => { const i = new Image(); i.id = 'grab'; i.src = u; i.style = 'position:fixed;inset:0;width:100%;height:100%'; document.querySelector('#view').after(i); return i.decode(); }, url);
    await p.screenshot({ path: `shots/${v}.png` });
    await p.evaluate(() => document.querySelector('#grab').remove());
    log('shot', v);
}
for (const step of process.argv.slice(2)) {
  const i = step.indexOf(':'), k = step.slice(0, i), v = step.slice(i + 1);
  if (k === 'wait') await p.waitForTimeout(+v);
  else if (k === 'develop') { await p.waitForFunction(`game.view.developed >= ${v} && game.view.fade === 1`, null, { timeout: 200000 }).catch(() => log('never developed', v)); log('developed', v); }
  else if (k === 'click') {
    const [x, y] = await p.evaluate(`(() => { const s='${v}'; const q=game.focus.clone().set((s.charCodeAt(0)-97-3.5)*0.05795, 1.0215, (3.5-(+s[1]-1))*0.05795).project(game.camera); return [(q.x+1)/2*innerWidth,(1-q.y)/2*innerHeight]; })()`);
    await p.mouse.click(x, y); log('clicked', v);
  } else if (k === 'drag') {
    const xy = (q) => p.evaluate(`(() => { const s='${q}'; const v=game.focus.clone().set((s.charCodeAt(0)-97-3.5)*0.05795, 1.0215, (3.5-(+s[1]-1))*0.05795).project(game.camera); return [(v.x+1)/2*innerWidth,(1-v.y)/2*innerHeight]; })()`);
    const [a, b] = v.split('-'), [x, y] = await xy(a), [x2, y2] = await xy(b);
    await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x2, y2, { steps: 12 }); await p.waitForTimeout(400);
    if (process.env.MIDDRAG) await shot(process.env.MIDDRAG);
    await p.mouse.up(); log('dragged', v);
  } else if (k === 'fps') {
    // swing the camera and time real frames
    log('fps', await p.evaluate((n) => new Promise((done) => { let i = 0; const t = [performance.now()]; const f = () => { game.camera.position.applyAxisAngle(game.camera.up, 0.004); game.camera.lookAt(game.focus); game.view.touch(); t.push(performance.now()); ++i < n ? requestAnimationFrame(f) : done({ average: 1000 * n / (t.at(-1) - t[0]), worstMs: Math.max(...t.slice(1).map((v, j) => v - t[j])) }); }; requestAnimationFrame(f); }), +v));
  } else if (k === 'key') await p.keyboard.press(v);
  else if (k === 'css') { await p.locator(v).first().click(); log('pressed', v); }
  else if (k === 'js') log(v.slice(0, 60), JSON.stringify(await p.evaluate(v), null, 1));
  else if (k === 'shot') await shot(v);
}
await b.close();
