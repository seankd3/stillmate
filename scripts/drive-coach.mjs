// Uses the coach the way a learner would, on the flat board, and fails if something is off.
//   node scripts/drive-coach.mjs play      a game: a blunder gets stopped, taken back, and lands in Practice
//   node scripts/drive-coach.mjs begin     the first moves of an opening, following every hint
//   node scripts/drive-coach.mjs finish    the last ones, up to the summary. Add `phone` for a small screen
//   node scripts/drive-coach.mjs any       a move in the lesson that nobody wrote about
//   node scripts/drive-coach.mjs mine      a PGN file with a repeated mistake, then practising it from both sides
//   node scripts/drive-coach.mjs lichess   the same from a real account, over the network. ACCOUNT=name
import { chromium } from 'playwright-core';
import { Chess } from 'chess.js';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const name = process.argv[2], phone = process.argv.includes('phone');
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } });
await context.addInitScript((play) => { if (!localStorage.getItem('stillmate-lessons')) localStorage.setItem('stillmate-lessons', JSON.stringify({ prefs: { board: 'flat', sound: false }, play })); }, name === 'finish' ? { band: 0, stops: 0, over: false, moves: 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3 d6 c3 O-O Re1 a6 Bb3 h6'.split(' ') } : undefined);
const page = await context.newPage(), problems = [];
page.on('pageerror', (e) => problems.push(e.stack));
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
page.setDefaultTimeout(30000);
const site = process.env.URL || 'http://127.0.0.1:4398/learn.html';

const text = () => page.textContent('#say');
const says = (re) => page.waitForFunction((s) => new RegExp(s).test(document.querySelector('#say').textContent), re.source).catch(async () => { throw new Error(`expected ${re} but saw "${await text()}"`); });
const button = (label) => page.locator('#buttons button', { hasText: label }).first().click();
const shot = (n) => page.screenshot({ path: `shots/coach-${name}${phone ? '-phone' : ''}-${n}.png` });
const pieces = () => page.evaluate(() => [...document.querySelectorAll('.pieces img')].filter((i) => i.dataset.square).map((i) => i.dataset.square + i.src.slice(-6, -4)).sort().join());
const after = (line) => { const c = new Chess(); for (const m of line.split(' ').filter(Boolean)) c.move(m); return c; };
const setup = (c) => c.board().flat().filter(Boolean).map((p) => p.square + p.color + p.type.toUpperCase()).sort().join();
const shows = (line) => page.waitForFunction((w) => [...document.querySelectorAll('.pieces img')].filter((i) => i.dataset.square).map((i) => i.dataset.square + i.src.slice(-6, -4)).sort().join() === w, setup(after(line)));
/** Clicks a move once the page takes one. */
async function move(from, to) {
  for (let i = 0; i < 200; i++) {
    await page.locator(`button[data-square="${from}"]`).click();
    if (await page.locator(`button[data-square="${from}"].chosen`).count()) break;
    await page.waitForTimeout(100);
  }
  await page.locator(`button[data-square="${to}"]`).click();
}
const step = (n) => console.log(`  ${n}`);

if (name === 'any') {
  await page.goto(site);
  await button('Next');
  await says(/You have the white pieces/);
  await move('e2', 'e4');
  await button('Next');
  await says(/no guard yet/);
  await move('f1', 'a6');
  await says(/takes your bishop/);
  step(await text());
  await shot('unwritten');
  await button('Try again');
  await shows('e4 e5');
  await move('g1', 'f3');
  await says(/two jobs/);
}

if (name === 'play') {
  await page.goto(`${site}#play`);
  await says(/Who do you want to play/);
  await shot('offer');
  await button('Club players');
  await says(/Start with the move/);
  await move('e2', 'e4');
  await says(/Black takes space too/);
  await shows('e4 e5');
  await move('d1', 'h5');
  await page.waitForFunction(() => !/^(…|Start|Black takes)/.test(document.querySelector('#say').textContent));
  step(`Qh5: ${await text()}`);
  // whatever Black answered, the queen may now be thrown away on f7, e5 or h7
  for (let i = 0; i < 6 && !/Take it back/.test(await page.textContent('#buttons')); i++) { await page.waitForTimeout(500); }
  if (!/Take it back/.test(await page.textContent('#buttons'))) await move('h5', 'h7');
  await page.waitForFunction(() => /Take it back/.test(document.querySelector('#buttons').textContent));
  await page.waitForTimeout(3000);
  step(`stopped: ${await text()}`);
  await shot('stopped');
  assert.equal(await page.textContent('#due'), '1');
  await button('Take it back');
  await says(/What will you play instead/);
  await button('Hint');
  await says(/Look at what your|Think about your king/);
  await button('Show me');
  assert.ok(await page.locator('#flat svg path').count(), 'an arrow');
  const mid = await pieces();
  await page.reload();
  await page.waitForFunction((w) => [...document.querySelectorAll('.pieces img')].filter((i) => i.dataset.square).map((i) => i.dataset.square + i.src.slice(-6, -4)).sort().join() === w, mid);
  await says(/Your move/);
  step('a reload keeps the game');
  await shot('game');
}

if (name === 'finish' || name === 'begin') {
  // from the middle of an opening, following the coach's own advice, it must reach the end with no stop
  await page.goto(`${site}#play`);
  if (name === 'begin') await button(phone ? 'New players' : 'Strong players');
  for (let i = 0; i < (name === 'begin' ? 5 : 16); i++) {
    await page.waitForFunction(() => /Hint|Play on/.test(document.querySelector('#buttons').textContent));
    if (/Opening finished|Game over/.test(await page.textContent('#part'))) break;
    const said = await text();
    if (i === 2) await shot('middle');
    await button('Hint');
    await button('Show me');
    const line = await page.evaluate(() => JSON.parse(localStorage.getItem('stillmate-lessons')).play.moves.join(' '));
    const arrow = await page.evaluate(() => { const m = document.querySelector('#flat svg path').getAttribute('transform').match(/translate\(([\d.]+) ([\d.]+)\) rotate\((-?[\d.]+)\)/); const d = document.querySelector('#flat svg path').getAttribute('d').match(/L([\d.]+) 0/); return [+m[1], +m[2], +m[3], +d[1] + 0.12]; });
    const sq = (x, y) => 'abcdefgh'[Math.floor(x)] + (8 - Math.floor(y));
    const a = arrow[2] * Math.PI / 180, from = sq(arrow[0], arrow[1]), to = sq(arrow[0] + Math.cos(a) * arrow[3], arrow[1] + Math.sin(a) * arrow[3]);
    step(`${(line.split(' ').filter(Boolean).length >> 1) + 1}. ${from}${to}   <- "${said}"`);
    if (line === 'e4 e5 Nf3 Nc6') assert.equal(from + to, 'f1c4');
    await move(from, to);
  }
  step(`${await page.textContent('#part')}: ${await text()} | ${await page.locator('#jobs li.done').count()} jobs done`);
  await shot('end');
  if (name === 'finish') assert.match(await page.textContent('#part'), /Opening finished|Game over/);
}

if (name === 'mine' || name === 'lichess') {
  await page.goto(`${site}#mine`);
  await says(/find the opening mistakes/);
  await shot('form');
  const asked = Date.now();
  if (name === 'mine') {
    const game = (w, b, r, m) => `[White "${w}"]\n[Black "${b}"]\n[Result "${r}"]\n\n${m} ${r}\n`;
    writeFileSync('shots/games.pgn', [game('Ann', 'Bob', '0-1', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Ng5 Qxg5'), game('Ann', 'Cat', '0-1', '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Ng5 Qxg5'), game('Dan', 'Ann', '1-0', '1. e4 e5 2. Bc4 Bc5 3. Qh5 Nf6 4. Qxf7#')].join('\n'));
    await page.setInputFiles('input[type=file]', 'shots/games.pgn');
  } else {
    // Lichess turns headless browsers away, so this script asks for the games and hands them to the page
    await page.route('https://lichess.org/**', async (route) => {
      const answer = await fetch(route.request().url(), { headers: { Accept: 'application/x-ndjson' } });
      await route.fulfill({ status: answer.status, body: await answer.text(), headers: { 'access-control-allow-origin': '*' } });
    });
    await page.fill('input[name=user]', process.env.ACCOUNT);
    await button2('Read my games');
  }
  await page.waitForFunction(() => document.querySelector('#leaks') || /read \d+ games and found no/.test(document.querySelector('#say').textContent), null, { timeout: 90000 }).catch(async () => { throw new Error(`still at "${await text()}"`); });
  step(`took ${((Date.now() - asked) / 1000).toFixed(0)}s`);
  step(await text());
  step((await page.locator('#leaks li').allTextContents()).join(' | '));
  await shot('leaks');
  await page.locator('#leaks button').first().click();
  await page.waitForFunction(() => /Back to the list/.test(document.querySelector('#buttons').textContent));
  step(await text());
  await shot('shown');
  if (name === 'mine') {
    assert.match(await page.locator('#leaks li').first().textContent(), /4\. Ng5 in 2 games/);
    await button('Practise them');
    const answers = { 'e4 e5 Nf3 Nc6 Bc4 Bc5': ['e1', 'g1'], 'e4 e5 Bc4 Bc5 Qh5': ['d8', 'e7'] };
    for (let i = 0; i < 2; i++) {
      await says(/In your game you played/);
      const [line, [from, to]] = Object.entries(answers).find(([l]) => l.split(' ').length % 2 === (i ? 1 : 0));
      await shows(line);
      step(await text());
      if (i) { assert.ok(await page.locator('#flat.turned').count(), 'Black sits at the bottom'); await shot('black'); }
      await move(from, to);
      await says(/Back tomorrow/);
      step(await text());
      await button(i ? 'Finish' : 'Next');
    }
    await says(/Done\. You solved 2 of 2 with no help\. The next ones come back tomorrow/);
    assert.equal(await page.textContent('#due'), '');
  }
}
function button2(label) { return page.locator('#account button', { hasText: label }).click(); }

const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
if (wide > 0) problems.push(`page is ${wide}px too wide`);
await browser.close();
console.log(name, problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'finished with no errors');
process.exitCode = problems.length ? 1 : 0;
