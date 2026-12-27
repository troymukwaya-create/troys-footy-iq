// Run from frontend/: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageOf } from '../src/lib/pageOf.js';

const page = (address) => pageOf(new URL(address, 'https://oddyessa.com'));

test('a visit is counted under what is on screen', () => {
  assert.equal(page('/'), '/');
  assert.equal(page('/?tab=home'), '/');
  assert.equal(page('/?tab=home&league=PL&match=fd_1'), '/?match=fd_1'); // a match opened from a league
  assert.equal(page('/?tab=home&team=fd_t_5&league=PL'), '/?team=fd_t_5');
  assert.equal(page('/?tab=home&league=PL'), '/?league=PL');
  assert.equal(page('/?tab=ai&league=PL'), '/?tab=ai'); // the odds tab of the phone keeps the league in its address
  assert.equal(page('/?tab=leagues'), '/?tab=leagues');
  assert.equal(page('/how-it-works?x=1'), '/how-it-works');
  assert.equal(page('/admin/visitors?days=7'), '/admin/visitors');
});

test('nothing else from the address is stored', () => {
  assert.equal(page('/?slip=abc&utm_source=x'), '/');
  assert.equal(page('/?league=PL&token=secret'), '/?league=PL');
  assert.equal(page('/auth?token=secret'), '/auth');
  assert.equal(page('/?match=a%20b%26c'), '/?match=a b&c');
});
