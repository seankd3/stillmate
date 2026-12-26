import test from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import lesson from '../src/lessons/italian.js';

const after = (line) => { const c = new Chess(); for (const m of line.split(' ').filter(Boolean)) assert.equal(c.move(m).san, m, `${m} in ${line}`); return c; };
const square = /^[a-h][1-8]$/, pair = /^[a-h][1-8][a-h][1-8]$/;

test('every step can be played as written', () => {
  for (const step of lesson.steps) {
    const c = after(step.at);
    for (const s of step.points ?? []) assert.match(s, square);
    for (const a of [...step.arrows ?? [], ...step.rightArrows ?? [], ...step.along ? [step.along] : []]) assert.match(a, pair);
    if (!step.answer) continue;
    assert.ok(step.hint && step.right && step.otherwise, step.at);
    assert.equal(c.turn(), 'w');
    const named = [step.answer, ...Object.keys(step.also ?? {}), ...Object.keys(step.wrong ?? {})];
    assert.equal(new Set(named).size, named.length);
    for (const san of named) after(`${step.at} ${san}`);
    for (const [san, { line, say, arrows }] of Object.entries(step.wrong ?? {})) { after(`${step.at} ${san} ${line}`); assert.ok(say); for (const a of arrows) assert.match(a, pair); }
  }
});

test('the opening carries on from each answer, up to the trap', () => {
  const asked = lesson.steps.filter((s) => s.answer);
  for (const [i, step] of asked.slice(0, 4).entries()) assert.ok(asked[i + 1].at.startsWith(`${step.at} ${step.answer}`.trim()), step.answer);
});

test('practice starts after Black moves and ends with the learner', () => {
  assert.equal(new Set(lesson.practice.map((p) => p.id)).size, lesson.practice.length);
  for (const p of lesson.practice) {
    assert.equal(after(p.at).turn(), 'w', p.id);
    assert.equal(p.solution.split(' ').length % 2, 1, p.id);
    const end = after(`${p.at} ${p.solution}`);
    assert.equal(/^Checkmate/.test(p.right), end.isCheckmate(), p.id);
  }
});
