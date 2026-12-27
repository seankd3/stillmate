import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { Chess } from 'chess.js';
import { FPS, length, plan } from '../scripts/film/timing.js';

for (const file of readdirSync('films')) {
  const { default: film } = await import(`../films/${file}`), shots = plan(film); // an illegal move throws here
  test(`${film.id}: short lines, with time to read them`, () => {
    for (const s of shots) {
      const words = s.text.split(' ').length;
      assert.ok(words <= 8, `too long: ${s.text}`);
      assert.ok((s.motion + s.hold) / FPS >= 0.8 + words * 0.33, `too quick: ${s.text}`);
    }
    assert.ok(length(shots) / FPS <= 40, 'one idea fits in a short');
  });
  test(`${film.id}: moves are written as they are played, and marks point at real squares`, () => {
    for (const s of shots) {
      const chess = new Chess();
      for (const m of s.sans) assert.equal(chess.move(m).san, m);
      if (/checkmate/i.test(s.text)) assert.ok(chess.isCheckmate());
      for (const p of s.points ?? []) assert.match(p, /^[a-h][1-8]$/);
      for (const a of s.arrows ?? []) { assert.match(a, /^([a-h][1-8]){2}$/); assert.ok(chess.get(a.slice(0, 2)), `${a} starts on a piece`); }
    }
  });
}
