import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import { pieceSet, placePieces } from '../src/placement.js';

/** The physical pieces must spell out exactly the position the rules engine has. */
function agrees(chess) {
  const set = pieceSet();
  const { places, at, extra } = placePieces(set, chess.history({ verbose: true }));
  const byId = new Map([...set, ...extra].map((p) => [p.id, p]));
  const board = chess.board().flat().filter(Boolean);
  assert.equal(at.size, board.length);
  for (const { square, type, color } of board) {
    const p = byId.get(at.get(square));
    assert.equal(p.color + p.type, color + type, square);
    assert.deepEqual(places.get(p.id), { square });
  }
}

test('castling, en passant and promotion by capture', () => {
  const c = new Chess();
  for (const m of ['e4', 'd5', 'e5', 'f5', 'exf6', 'Nc6', 'fxg7', 'Bf5', 'gxh8=Q', 'Qd7', 'Nf3', 'O-O-O', 'Be2', 'Nf6', 'O-O']) { c.move(m); agrees(c); }
  while (c.undo()) agrees(c);
});

test('more promotions than spare queens', () => {
  const c = new Chess();
  for (const m of 'a4 b5 axb5 a6 bxa6 Bb7 axb7 h5 bxa8=Q h4 g3 hxg3 h4 g5 hxg5 f6 g6 Rh7 gxh7 f5 hxg8=Q f4 b4 f3 b5 g2 b6 gxf1=Q+ Kxf1 e5 b7 e4 Qxb8 e3 Qa7 exd2 b8=Q'.split(' ')) { c.move(m); agrees(c); }
});

test('random games always agree', () => {
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let g = 0; g < 12; g++) {
    const c = new Chess();
    for (let i = 0; i < 160 && !c.isGameOver(); i++) { const m = c.moves(); c.move(m[random(m.length)]); }
    agrees(c);
  }
});
