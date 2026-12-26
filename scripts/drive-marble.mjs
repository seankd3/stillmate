// Checks the photoreal board, which needs a graphics card and a build made with NODE_ENV=development.
//   node scripts/drive-marble.mjs lesson   opens the lesson, makes a mistake and the right moves on the marble board
//   node scripts/drive-marble.mjs black    practises a position from Black's side, then starts a coached game from White's
//   node scripts/drive-marble.mjs game     plays the first moves of a normal game
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
const what = process.argv[2], origin = process.env.URL || 'http://127.0.0.1:4390';
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--enable-unsafe-webgpu', '--enable-features=Vulkan,WebGPU', '--use-angle=vulkan', '--ignore-gpu-blocklist', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const problems = [];
page.on('pageerror', (e) => problems.push(e.stack));
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text().slice(0, 300)); });
page.setDefaultTimeout(70000);
const start = Date.now(), log = (...a) => console.log(`${((Date.now() - start) / 1000).toFixed(0)}s`, ...a);
const shot = async (n) => {
  // the canvas has to be read from inside the page, so lay the grab under the text
  const url = await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => { (window.learn?.marble ?? window.game).view.photograph(); r(document.querySelector('#view').toDataURL()); })));
  await page.evaluate((u) => { const i = new Image(); i.id = 'grab'; i.src = u; i.style = 'position:absolute;inset:0;width:100%;height:100%'; document.querySelector('#view').after(i); return i.decode(); }, url);
  await page.screenshot({ path: `shots/marble-${n}.png` });
  await page.evaluate(() => document.querySelector('#grab').remove());
  log('shot', n);
};
/** Clicks a square through the camera. */
const click = async (square) => {
  const [x, y] = await page.evaluate((s) => {
    const { view } = window.learn?.marble ?? window.game, box = document.querySelector('#view').getBoundingClientRect();
    const p = view.focus.clone().set((s.charCodeAt(0) - 100.5) * 0.05795, 1.0215, (4.5 - s[1]) * 0.05795).project(view.camera);
    return [box.left + (p.x + 1) / 2 * box.width, box.top + (1 - p.y) / 2 * box.height];
  }, square);
  await page.mouse.click(x, y);
};
/** Makes a move on the lesson board, once the lesson is ready for one. */
const move = async (from, to) => {
  await page.waitForFunction(() => learn.marble.hand.moves.length > 0);
  await page.waitForFunction(() => !learn.marble.pieces.moving);
  await click(from);
  await page.waitForFunction((s) => learn.marble.hand.selected === s, from, { timeout: 15000 }).catch(async () => { throw new Error(`clicked ${from} but got ${await page.evaluate(() => JSON.stringify({ selected: learn.marble.hand.selected, moves: learn.marble.hand.moves.length, say: document.querySelector('#say').textContent, played: learn.chess.history().join(' ') }))}`); });
  await click(to);
};
const says = (start) => page.waitForFunction((t) => document.querySelector('#say').textContent.startsWith(t), start);
const sharp = (samples) => page.waitForFunction((n) => (window.learn?.marble ?? window.game).view.developed >= n, samples).catch(() => log('never got sharp'));

if (what === 'lesson') {
  await page.addInitScript(() => localStorage.setItem('stillmate-lessons', JSON.stringify({ prefs: { board: 'marble', sound: false }, italian: { step: 3 } })));
  await page.goto(`${origin}/learn.html`);
  await page.waitForFunction(() => window.learn?.marble || document.querySelector('#swap').hidden);
  if (!await page.evaluate(() => Boolean(learn.marble))) throw new Error(`fell back to the flat board: ${problems.join(' | ')}`);
  log('marble board up');
  await page.waitForTimeout(3200);
  await sharp(8); await shot('ask');
  await move('f3', 'g5');
  await says('The knight does aim'); await page.waitForTimeout(1200); await sharp(8); await shot('mistake');
  await page.locator('#buttons button', { hasText: 'Try again' }).click();
  await says('Black guards'); await move('f1', 'c4');
  await says('This is the Italian Game'); await page.waitForTimeout(2300); await sharp(8); await shot('along');
  await page.click('#swap'); await page.waitForTimeout(400); await page.screenshot({ path: 'shots/marble-swapped-flat.png' });
  const flat = await page.evaluate(() => document.querySelector('[data-square=c4]').getAttribute('aria-label'));
  if (flat !== 'c4, white bishop') problems.push(`flat board shows ${flat}`);
  await page.click('#swap'); await page.waitForTimeout(300);
} else if (what === 'black') {
  await page.addInitScript(() => {
    localStorage.setItem('stillmate-lessons', JSON.stringify({ prefs: { board: 'marble', sound: false } }));
    localStorage.setItem('stillmate-cards', JSON.stringify({ x: { id: 'x', kind: 'own', side: 'b', at: 'e4 e5 Bc4 Bc5 Qh5', solution: 'Qe7', say: 'Find something better.', hint: 'Queen.', right: '', wins: 0, due: 0 } }));
  });
  await page.goto(`${origin}/learn.html#practice`);
  await page.waitForFunction(() => window.learn?.marble || document.querySelector('#swap').hidden);
  if (!await page.evaluate(() => Boolean(learn.marble))) throw new Error(`fell back to the flat board: ${problems.join(' | ')}`);
  log('marble board up');
  const eye = () => page.evaluate(() => learn.marble.view.camera.position.z);
  await page.waitForTimeout(2000);
  if (await eye() > -0.5) problems.push(`Black should sit on the far side, but the camera is at ${await eye()}`);
  await sharp(8); await shot('black');
  await move('d8', 'e7');
  await says('That’s the best move.');
  await page.click('nav a[href="#play"]');
  await page.locator('#buttons button', { hasText: 'New players' }).click();
  await page.waitForTimeout(2500);
  if (await eye() < 0.5) problems.push(`White should sit on the near side, but the camera is at ${await eye()}`);
  await move('e2', 'e4');
  await says('Black takes space too.');
  await sharp(8); await shot('coached');
  await sharp(200); await shot('coached-sharp');
  log('samples', await page.evaluate(() => learn.marble.view.developed));
} else {
  await page.addInitScript(() => localStorage.setItem('stillmate', JSON.stringify({ settings: { side: 'w', level: 0, sound: false }, moves: [], started: true })));
  await page.goto(`${origin}/?play&compact`);
  await page.waitForFunction(() => window.game && !document.body.classList.contains('loading'));
  log('game up');
  await click('e2'); await page.waitForTimeout(500); await click('e4');
  await page.waitForFunction(() => game.chess.history().length === 2); log('engine answered', await page.evaluate(() => game.chess.history().join(' ')));
  const eye = () => page.evaluate(() => game.camera.position.toArray().map((v) => v.toFixed(2)).join());
  const before = await eye();
  await page.click('[data-act=turn]'); await page.waitForTimeout(2200);
  if (await eye() === before) problems.push('the View button did not move the camera');
  await page.mouse.move(1300, 450); await page.mouse.down(); await page.mouse.move(1150, 450, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(600);
  await sharp(8); await shot('game');
}
await browser.close();
console.log(what, problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'finished with no errors');
process.exitCode = problems.length ? 1 : 0;
