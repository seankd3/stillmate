// Asks Stockfish whether each lesson gives sound advice. Good moves must stay close to the best one and tempting mistakes
// must cost something. Scores are in pawns, for White, who is the learner.
import { spawn } from 'node:child_process';
import { Chess } from 'chess.js';
import lesson from '../src/lessons/italian.js';

const DEPTH = Number(process.env.DEPTH) || 12, GOOD = 0.6, BAD = 0.6;

class Analyst {
  #out = '';
  constructor() {
    this.engine = spawn(process.execPath, ['node_modules/stockfish/bin/stockfish-19-lite-single.js']);
    this.engine.stdout.on('data', (d) => { this.#out += d; if (/^bestmove.*\n/m.test(this.#out)) this.#done(); });
    this.engine.stdin.write('uci\n');
  }
  /** White's score in pawns after these moves. A forced mate counts as 100. */
  async score(line) {
    const c = new Chess();
    for (const m of line.split(' ').filter(Boolean)) c.move(m);
    const sign = c.turn() === 'w' ? 1 : -1;
    if (c.isCheckmate()) return -100 * sign;
    this.#out = '';
    const finished = new Promise((r) => { this.#done = r; });
    this.engine.stdin.write(`ucinewgame\nposition fen ${c.fen()}\ngo depth ${DEPTH}\n`);
    await finished;
    const [, kind, value] = [...this.#out.matchAll(/score (cp|mate) (-?\d+)/g)].at(-1);
    return sign * (kind === 'mate' ? Math.sign(value) * 100 : value / 100);
  }
  #done = () => {};
  stop() { this.engine.kill(); }
}

const jobs = [];
for (const step of lesson.steps.filter((s) => s.answer)) {
  jobs.push({ at: step.at, kind: 'before' });
  for (const [kind, sans] of [['good', [step.answer, ...Object.keys(step.also ?? {})]], ['bad', Object.keys(step.wrong ?? {})]]) for (const san of sans) jobs.push({ at: step.at, san, kind });
}
for (const p of lesson.practice) jobs.push({ at: p.at, san: p.solution.split(' ')[0], kind: 'wins' });
const waiting = [...jobs];
await Promise.all(Array.from({ length: 4 }, async () => {
  const analyst = new Analyst();
  for (let j; (j = waiting.shift());) j.score = await analyst.score(`${j.at} ${j.san ?? ''}`);
  analyst.stop();
}));

let wrong = 0;
for (const j of jobs.filter((x) => x.san)) {
  const best = jobs.find((x) => x.kind === 'before' && x.at === j.at)?.score ?? 0, lost = best - j.score;
  const ok = j.kind === 'good' ? lost <= GOOD : j.kind === 'bad' ? lost >= BAD : j.score >= 2;
  if (!ok) wrong++;
  console.log(`${ok ? 'ok   ' : 'CHECK'} ${j.kind.padEnd(5)} ${j.san.padEnd(6)} ${j.score.toFixed(2).padStart(7)}${j.kind === 'wins' ? '' : `  costs ${lost.toFixed(2)}`}   after ${j.at || 'the start'}`);
}
process.exitCode = wrong ? 1 : 0;
