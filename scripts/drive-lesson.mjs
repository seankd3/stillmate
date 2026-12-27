// Plays the whole lesson on the flat board with real clicks and fails if the page ever says the wrong thing.
//   node scripts/drive-lesson.mjs steps 0 3  every answer, other good move and mistake, from one step up to another
//   node scripts/drive-lesson.mjs practice   the puzzles, with one slip that has to come back
//   node scripts/drive-lesson.mjs phone      right answers only, all the way through, by touch on a phone-sized screen.
//                                          `phone 0 5` and `phone 5` split it in two
import { chromium } from 'playwright-core';
import { Chess } from 'chess.js';
import { mkdirSync } from 'node:fs';
import lesson from '../src/lessons/italian.js';

const [, , name, first = 0, end = lesson.steps.length] = process.argv, phone = name === 'phone';
mkdirSync('shots', { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome-stable', headless: true, args: ['--no-sandbox', '--disable-gpu'] });
const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1440, height: 900 } });
await context.addInitScript((step) => { if (!localStorage.getItem('stillmate-lessons')) localStorage.setItem('stillmate-lessons', JSON.stringify({ prefs: { board: 'flat', sound: false }, italian: { step } })); }, name === 'practice' ? lesson.steps.length : +first);
const page = await context.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(e.stack));
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
page.setDefaultTimeout(20000);
await page.goto(`${process.env.URL || 'http://127.0.0.1:4396/learn.html'}#lesson`);

const says = (text) => page.waitForFunction((t) => document.querySelector('#say').textContent === t, text).catch(async () => { throw new Error(`expected "${text}" but saw "${await page.textContent('#say')}"`); });
const button = (label) => page.locator('#buttons button', { hasText: label }).first().click();
const shot = (n) => page.screenshot({ path: `shots/${name}-${n}.png` });
const tap = (square) => { const b = page.locator(`[data-square="${square}"]`).first(); return phone ? b.tap() : b.click(); };
/** The board must show exactly the position after these moves. */
const shows = (line) => {
  const c = new Chess();
  for (const m of line.split(' ').filter(Boolean)) c.move(m);
  const want = c.board().flat().filter(Boolean).map((p) => p.square + p.color + p.type.toUpperCase()).sort().join();
  return page.waitForFunction((w) => [...document.querySelectorAll('.pieces img')].filter((i) => i.dataset.square).map((i) => i.dataset.square + i.src.slice(-6, -4)).sort().join() === w, want).catch((e) => { throw new Error(`board never showed: ${line}`, { cause: e }); });
};
async function move(line, san) {
  await shows(line);
  const c = new Chess();
  for (const m of line.split(' ').filter(Boolean)) c.move(m);
  const { from, to } = c.move(san);
  // the page allows moves a moment after the pieces land
  for (let i = 0; i < 40; i++) {
    await tap(from);
    if (await page.locator(`[data-square="${from}"].chosen`).count()) break;
    await page.waitForTimeout(100);
  }
  await tap(to);
}
const join = (...parts) => parts.filter(Boolean).join(' ');

const triedMoves = new Set();
for (const [i, step] of lesson.steps.entries()) {
  if (name === 'practice' || i < first || i >= end) continue;
  if (step.unlessTried && triedMoves.has(step.unlessTried)) continue;
  await says(step.say);
  await shows(step.at);
  if ([0, 6, 8].includes(i)) { await page.waitForTimeout(500); await shot(`step${i}`); }
  if (!step.answer) { await button('Next'); continue; }
  if (!phone) {
    for (const [san, w] of Object.entries(step.wrong ?? {})) {
      triedMoves.add(san);
      await move(step.at, san);
      await says(w.say);
      await shows(join(step.at, san, w.line));
      if (san === 'Qh5' || (san === 'Nxe5' && w.line.length > 20)) { await page.waitForTimeout(400); await shot(`mistake-${san}`); }
      await button('Try again');
    }
    for (const [san, text] of Object.entries(step.also ?? {})) { await move(step.at, san); await says(text); await button('Let me find it'); }
    const c = new Chess();
    for (const m of step.at.split(' ').filter(Boolean)) c.move(m);
    const other = c.moves().find((m) => m === 'a3');
    if (other) { await move(step.at, other); await says(step.otherwise); await button('Try again'); }
  }
  await move(step.at, step.answer);
  await says(step.right);
  if (step.answer === 'Bc4') { await page.waitForTimeout(500); await shot('bc4'); }
  await button('Next');
}
console.log(name, 'steps done');

const practises = name !== 'steps' && +end === lesson.steps.length;
const queue = !practises ? [] : [...lesson.practice];
if (practises) { await says('That’s the whole idea. Take the middle, bring out your pieces, tuck your king away. Now play it against moves real people make.'); await button('Practise positions'); }
let slip = !phone;
const slipped = slip ? queue[0] : null;
while (queue.length) {
  const p = queue.shift();
  await says(p.say);
  const sans = p.solution.split(' ');
  if (slip) {
    await move(p.at, 'a3');
    await says('There’s something better. Look at every check and every capture.');
    await shows(p.at);
  }
  for (let i = 0; i < sans.length; i += 2) await move(join(p.at, ...sans.slice(0, i)), sans[i]);
  await says(slip ? `${p.right} You’ll see this one again.` : p === slipped ? p.right : `${p.right} Back tomorrow.`);
  if (slip) queue.push(p);
  if (queue.length === 5) { await page.waitForTimeout(400); await shot('practice'); }
  slip = false;
  await button(queue.length ? 'Next' : 'Finish');
}
if (practises) await says(`Done. You solved ${phone ? 8 : 7} of 8 with no help. The next ones come back tomorrow.`);
await shot('end');
const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
if (wide > 0) problems.push(`page is ${wide}px too wide`);
await browser.close();
console.log(name, problems.length ? `PROBLEMS\n${problems.join('\n')}` : 'finished with no errors');
process.exitCode = problems.length ? 1 : 0;
