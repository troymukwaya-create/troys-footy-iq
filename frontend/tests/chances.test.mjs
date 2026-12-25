// Run from frontend/: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { chances } from '../src/components/fixture/oddData.js';
import { gradeOutcome } from '../../backend/engine/grading.js';

const all = [];
for (let home = 11; home < 950; home += 7) for (let draw = 11; home + draw < 990; draw += 7) all.push({ home: home / 10, draw: draw / 10, away: (1000 - home - draw) / 10 });

test('the three chances add up to 100 and both teams keep their own rounding', () => {
  for (const p of all) {
    const c = chances(p);
    assert.equal(c.home + c.draw + c.away, 100);
    assert.deepEqual([c.home, c.away], [Math.round(p.home), Math.round(p.away)]);
    assert.ok(Math.abs(c.draw - p.draw) <= 1.0001, JSON.stringify(p));
  }
});

test('the graded text gives the same number as the card', () => {
  for (const p of all) for (const side of ['home', 'draw', 'away']) {
    const { pActual } = gradeOutcome({ probHome: p.home, probDraw: p.draw, probAway: p.away, actualResult: side });
    assert.equal(Math.round(pActual * 100), chances(p)[side], JSON.stringify({ p, side }));
  }
});
