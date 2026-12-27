// Prints what the coach says about moves real people played, so a person can check it makes sense.
//   node scripts/read-coach.mjs 60 1     60 positions, picked with seed 1
import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { People } from '../src/coach/people.js';
import { Judge } from '../src/coach/judge.js';
import { NodeEngine } from './engine.mjs';

const count = +process.argv[2] || 60;
let seed = +process.argv[3] || 1;
const random = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const people = new People(JSON.parse(readFileSync('public/people.json')));
const jobs = [];
while (jobs.length < count) {
  const chess = new Chess(), stop = 3 + Math.floor(random() * 10);
  for (let i = 0; i < stop; i++) { const m = people.pick(chess.fen(), 0, random()); if (!m) break; chess.move(m.san); }
  const legal = chess.moves(), moves = people.moves(chess.fen(), 0);
  // half are moves people play and half are any legal move
  const san = random() < 0.5 && moves.length ? moves[Math.floor(random() * moves.length)].san : legal[Math.floor(random() * legal.length)];
  jobs.push({ fen: chess.fen(), line: chess.history().join(' '), san });
}
const waiting = [...jobs];
await Promise.all([0, 1, 2].map(async () => {
  const engine = new NodeEngine(), judge = new Judge(engine, { depth: 12 });
  for (let j; (j = waiting.shift());) j.said = await judge.move(j.fen, j.san);
  engine.stop();
}));
for (const { line, san, said } of jobs) if (said.grade !== 'good') console.log(`${line} >> ${san}\n   ${said.grade} -${Math.round(said.lost * 100)}%  ${said.say}  [${said.show.from}: ${said.show.line.join(' ')}] better ${said.better}`);
console.log(`${jobs.filter((j) => j.said.grade === 'good').length} of ${count} were good moves`);
