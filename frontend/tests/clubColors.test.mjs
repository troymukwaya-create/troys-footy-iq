// Run from frontend/: node --test tests/clubColors.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { matchSeam, colorDist } from '../src/constants/nationColors.js';
import { CLUB_COLORS } from '../src/constants/clubColors.js';

const CARD = '#14161B';
const luminance = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

test('any two clubs get colours that differ and show on the dark card', () => {
  const clubs = Object.keys(CLUB_COLORS);
  for (const home of clubs) {
    for (const away of clubs) {
      if (home === away) continue;
      const seam = matchSeam(home, away);
      const pair = `${home} v ${away}`;
      assert.ok(colorDist(seam.home.seam, seam.away.seam) >= 130, `${pair}: tile halves look alike`);
      assert.ok(colorDist(seam.home.bar, seam.away.bar) >= 130, `${pair}: bars look alike`);
      assert.ok(contrast(seam.home.bar, CARD) >= 3, `${pair}: the home bar is too dark`);
      assert.ok(contrast(seam.away.bar, CARD) >= 3, `${pair}: the away bar is too dark`);
    }
  }
});

test('a club without a line falls back to slate', () => {
  assert.equal(matchSeam('Nobody FC', 'Arsenal').home.seam, '#64748B');
});
