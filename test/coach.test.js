import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { readInfo } from '../src/engine.js';
import { Judge, trades } from '../src/coach/judge.js';
import { jobs, finished } from '../src/coach/jobs.js';
import { Memory } from '../src/coach/memory.js';
import { People, keyOf } from '../src/coach/people.js';
import { ownCard } from '../src/coach/cards.js';
import { habits, leaks, owner, readLichess, readPgn } from '../src/coach/leaks.js';
import { NodeEngine } from '../scripts/engine.mjs';

const at = (line) => { const c = new Chess(); for (const m of line.split(' ').filter(Boolean)) c.move(m); return c; };
const engine = new NodeEngine(), judge = new Judge(engine, { depth: 12 });
after(() => engine.stop());
const says = (line, san) => judge.move(at(line).fen(), san);

test('the score is read for either kind of line', () => {
  assert.deepEqual(readInfo('info depth 9 score cp -31 nodes 5 pv e7e5 g1f3'), { score: -31, line: ['e7e5', 'g1f3'] });
  assert.equal(readInfo('info depth 9 score mate -2 nodes 5 pv e7e5').mate, -2);
  assert.ok(readInfo('info score mate -2 pv e7e5').score < readInfo('info score cp -900 pv e7e5').score);
});

test('a piece given away is named', async () => {
  const said = await says('e4 e5 Nf3 Nc6 Bc4 Bc5', 'Ng5');
  assert.equal(said.grade, 'mistake');
  assert.match(said.say, /Black’s queen takes your knight/);
  assert.deepEqual(said.show, { from: 'after', line: ['Qxg5'] });
  assert.deepEqual(said.arrows, ['d8g5']);
});
test('walking into checkmate is shown to the end', async () => {
  const said = await says('f3 e5', 'g4');
  assert.match(said.say, /checkmate you right away/);
  assert.deepEqual(said.show.line, ['Qh4#']);
});
test('a missed checkmate and a missed capture point back to the better move', async () => {
  const mate = await says('e4 e5 Bc4 Nc6 Qh5 Nf6', 'd3');
  assert.match(mate.say, /You had checkmate in one move/);
  assert.deepEqual(mate.show, { from: 'before', line: ['Qxf7#'] });
  const queen = await says('e4 e5 Nf3 Nc6 Bc4 Qg5', 'a3');
  assert.equal(queen.show.from, 'before');
  assert.match(queen.say, /Nxg5 wins a queen/);
});
test('good moves pass, and checkmate is celebrated', async () => {
  for (const [line, san] of [['e4 e5 Nf3 Nc6', 'Bc4'], ['e4 e5 Nf3 Nc6 Bc4 Bc5', 'O-O'], ['', 'd4']]) assert.equal((await says(line, san)).grade, 'good', san);
  assert.equal((await says('e4 e5 Bc4 Nc6 Qh5 Nf6', 'Qxf7#')).say, 'Checkmate!');
});
test('an even trade is not a win', () => {
  const moves = at('e4 e5 Nf3 Nc6 Nc3 Nf6 Bc4 Nxe4 Nxe4 d5 Bd3 dxe4 Bxe4 Bd6').history({ verbose: true }).slice(8);
  assert.equal(trades(moves, 'w').net, 1); // a knight and a pawn for a knight
});

test('the three jobs are read off the moves', () => {
  const on = (line, side) => jobs(at(line).history({ verbose: true }), side);
  assert.deepEqual(on('', 'w'), { middle: false, pieces: 0, king: false });
  assert.deepEqual(on('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6', 'w'), { middle: true, pieces: 2, king: true });
  assert.deepEqual(on('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6', 'b'), { middle: true, pieces: 3, king: false });
  assert.ok(finished(on('e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 Nc3 d6', 'w')));
});

test('a solved position stays away longer each time, and a missed one is back tomorrow', () => {
  let cards = {}, day = 100;
  const memory = new Memory({ read: () => cards, write: (c) => { cards = c; } }, () => day);
  memory.add({ id: 'a' });
  assert.equal(memory.due().length, 1);
  assert.equal(memory.answer('a', true), 1);
  assert.equal(memory.due().length, 0);
  day += 1;
  assert.equal(memory.answer('a', true), 3);
  day += 3;
  assert.equal(memory.answer('a', true), 7);
  assert.equal(memory.answer('a', false), 1);
  assert.equal(memory.answer('a', true), 1);
  memory.add({ id: 'a' }, { again: false });
  assert.equal(memory.due().length, 0);
  memory.add({ id: 'a' });
  assert.equal(memory.due().length, 1);
});

test('people are picked as often as they play a move', () => {
  const fen = at('e4').fen(), people = new People({ games: 1, book: { [keyOf(fen)]: 'e5 60 10 0|c5 30 90 0|a6 10 0 5' } });
  assert.deepEqual(people.moves(fen, 0).map((m) => [m.san, m.share]), [['e5', 0.6], ['c5', 0.3], ['a6', 0.1]]);
  assert.equal(people.pick(fen, 0, 0.59).san, 'e5');
  assert.equal(people.pick(fen, 0, 0.61).san, 'c5');
  assert.equal(people.pick(fen, 2, 0.5), null); // five games say nothing
  assert.equal(people.pick(at('d4').fen(), 0, 0.5), null);
  assert.equal(keyOf(at('e4 e5 Nf3 Nc6 Bc4').fen()), keyOf(at('e4 e5 Bc4 Nc6 Nf3').fen()));
});

const PGN = `[Event "x"]\n[White "Ann"]\n[Black "Bob"]\n[Result "0-1"]\n\n1. e4 {[%clk 0:10:00]} 1... e5 2. Nf3 Nc6 3. Bc4 Bc5 4. Ng5? (4. O-O Nf6 (4... d6)) 4... Qxg5 $1 0-1\n\n[Event "y"]\n[White "Cat"]\n[Black "Ann"]\n[Result "1/2-1/2"]\n\n1. d4 d5 1/2-1/2\n\n[White "Ann"]\n[Black "Cat"]\n[SetUp "1"]\n[FEN "8/8/8/8/8/8/8/K1k5 w - - 0 1"]\n\n1. Ka2 *\n`;
test('games are read from a file and from Lichess', () => {
  const games = readPgn(PGN.replaceAll('\n', '\r\n'));
  assert.deepEqual(games.map((g) => [g.white, g.result, g.sans.join(' ')]), [['Ann', 'b', 'e4 e5 Nf3 Nc6 Bc4 Bc5 Ng5 Qxg5'], ['Cat', null, 'd4 d5']]);
  assert.equal(owner(games), 'ann');
  const [one] = readLichess('{"variant":"standard","moves":"e4 e5","winner":"black","players":{"white":{"user":{"name":"Ann"}},"black":{"aiLevel":3}}}\n{"variant":"chess960","moves":"e4"}\n');
  assert.deepEqual(one, { white: 'Ann', black: '', result: 'b', sans: ['e4', 'e5'] });
});
test('a repeated mistake is found and becomes a position to practise', async () => {
  const games = readPgn(PGN), { read, moves } = habits([games[0], games[0], games[1]], 'ANN');
  assert.equal(read, 3);
  assert.equal(moves.find((m) => m.san === 'Ng5').count, 2);
  assert.equal(moves.find((m) => m.san === 'd5').side, 'b');
  const [worst] = await leaks(moves, judge, judge);
  assert.equal(worst.san, 'Ng5');
  const card = ownCard(worst);
  assert.equal(card.at, 'e4 e5 Nf3 Nc6 Bc4 Bc5');
  assert.ok(at(card.at).moves().includes(card.solution));
  assert.doesNotMatch(card.say, new RegExp(card.solution));
});
