// Run from frontend/: node --test tests/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { ago, change, countryName, flagOf, partName, problemText, stepText, storedText, ticks } from '../src/lib/adminText.js';

test('changes: percent for big numbers, plain counts for small ones', () => {
  assert.deepEqual(change(112, 100, 'the 7 days before'), { up: true, text: '12% more than the 7 days before' });
  assert.deepEqual(change(80, 100, 'the 7 days before'), { up: false, text: '20% fewer than the 7 days before' });
  assert.deepEqual(change(6, 2, 'the 7 days before'), { up: true, text: '4 more than the 7 days before' }); // never "200% more"
  assert.deepEqual(change(0, 3, 'the 7 days before'), { up: false, text: '3 fewer than the 7 days before' });
  assert.deepEqual(change(5, 5, 'the 7 days before'), { up: null, text: 'same as the 7 days before' });
  assert.deepEqual(change(1001, 1000, 'the 7 days before'), { up: null, text: 'same as the 7 days before' }); // under half a percent
});

test('time that has passed', () => {
  const now = Date.UTC(2026, 11, 27, 18);
  const at = (seconds) => ago(now - seconds * 1000, now);
  assert.deepEqual([at(-5), at(59), at(60), at(59 * 60), at(3600), at(86399), at(86400), at(20 * 86400)],
    ['just now', 'just now', '1 minute ago', '59 minutes ago', '1 hour ago', '23 hours ago', '1 day ago', '20 days ago']);
});

test('the scale of a chart starts at zero, reaches the top and has round whole steps', () => {
  for (let max = 1; max < 3000; max += 1) {
    const marks = ticks(max), step = marks[1];
    assert.ok(marks[0] === 0 && marks.at(-1) >= max && marks.length >= 2 && marks.length <= 5, `${max}: ${marks}`);
    assert.ok(Number.isInteger(step) && /^[125]0*$/.test(String(step)), `${max}: ${marks}`);
    assert.ok(marks.at(-1) < max * 2.6, `${max}: ${marks}`); // the bars fill the chart
  }
  assert.deepEqual(ticks(48), [0, 20, 40, 60]);
});

test('every part of the update has a plain name', () => {
  const names = ['matches', 'season:PL', 'table:DED', 'past:SA:2025', 'engine:ELC', 'engine:odds', 'live', 'live:teams', 'live:coming', 'live:final'].map(partName);
  assert.equal(new Set(names).size, 10);
  assert.ok(names.every((n) => !/[:_]/.test(n)), names.join());
  assert.ok(names[2].startsWith('Eredivisie') && names[4].startsWith('Championship'));
});

test('every problem the server can report has words', () => {
  const now = new Date('2026-12-27T18:00:00Z');
  for (const p of [{ kind: 'late', at: null }, { kind: 'late', at: now }, { kind: 'failed', parts: ['table:PL', 'live:coming'] }, { kind: 'unpredicted', n: 1 }, { kind: 'unfinished', n: 2 },
    { kind: 'ungraded', n: 3 }, { kind: 'live-key' }, { kind: 'live-calls', left: 0, resetAt: now }, { kind: 'storage' }, { kind: 'paid', names: ['Claude'] }, { kind: 'something new' }]) {
    const { title, text } = problemText(p);
    assert.ok(title && text && !/undefined|null|NaN|Invalid/.test(title + text), `${p.kind}: ${title} ${text}`);
  }
  assert.match(problemText({ kind: 'unpredicted', n: 1 }).title, /^1 match /);
});

test("a visitor's steps read as sentences", () => {
  const say = (path, name = null, event = '$pageview') => stepText({ path, name, event });
  assert.equal(say('/?match=fd_1', 'Porto v Nacional'), 'Porto v Nacional');
  assert.equal(say('/?match=fd_9'), 'A match that is no longer stored');
  assert.equal(say('/?league=PL', 'Premier League'), 'Premier League');
  assert.equal(say('/?league=TODAY'), "Today's matches");
  assert.equal(say('/'), 'Home page');
  assert.equal(say('/some/old/page'), '/some/old/page');
  assert.equal(say('/?match=fd_1', 'Porto v Nacional', 'parlay_add_pick'), 'Added a pick to the slip');
  assert.equal(say('/', null, 'an_old_event'), 'an_old_event');
});

test('countries: an odd or missing code never breaks a page', () => {
  assert.deepEqual(['KE', 'T1', 'xx', 'ZZZZ', '', null].map(countryName), ['Kenya', 'T1', 'xx', 'ZZZZ', 'Unknown country', 'Unknown country']);
  assert.deepEqual(['KE', 'T1', 'xx', null].map(flagOf), ['🇰🇪', '🌍', '🌍', '🌍']);
});

test('what is stored about a person reads as a list', () => {
  assert.equal(storedText({ records: 1214, slips: 2, addresses: 1 }), '1,214 visit records, 2 shared slips and 1 email address');
  assert.equal(storedText({ records: 1, slips: 0, addresses: 2 }), '1 visit record and 2 email addresses');
  assert.equal(storedText({ records: 0, slips: 1, addresses: 0 }), '1 shared slip');
  assert.equal(storedText({ records: 0, slips: 0, addresses: 0 }), 'nothing');
});
