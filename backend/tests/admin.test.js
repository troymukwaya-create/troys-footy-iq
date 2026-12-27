// The admin addresses, end to end. Needs an empty Postgres it may wipe, and not
// the one leagueSync.test.js is using at the same time:
//   TEST_DATABASE_URL=postgresql://... node --test tests/admin.test.js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import axios from 'axios';

const url = process.env.TEST_DATABASE_URL;
const options = { skip: !url && 'TEST_DATABASE_URL is not set' };
const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const LAPTOP = 'owner-laptop-0001';

let db, server, base, token;

const ask = async (path, { method = 'GET', body, auth = token, device = LAPTOP, ip = '10.0.0.1' } = {}) => {
  const res = await fetch(`${base}/api/admin${path}`, {
    method, body: body && JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': ip, 'X-Visitor': device, ...(auth && { Authorization: `Bearer ${auth}` }) },
  });
  return { status: res.status, cache: res.headers.get('cache-control'), ...(await res.json()) };
};
const login = (password, ip) => ask('/login', { method: 'POST', body: { password }, auth: null, ip });
const look = (who) => ask('/person', { method: 'POST', body: { who } });

/** One stored event. `ago` in milliseconds, or a Date. */
const event = (visitor, ago, path = '/', { visit = visitor, name = '$pageview', referrer = '', country = 'KE', device = 'mobile', props = null, synthetic = false } = {}) => db.query(
  `INSERT INTO site_events (visitor_id, session_id, event_name, path, referrer, country, device, browser, os, props, synthetic, created_at)
   VALUES ($1, $2, $3, $4, $5, $6, $7, 'Chrome', 'Android', $8, $9, $10)`,
  [visitor, visit, name, path, referrer, country, device, props, synthetic, ago instanceof Date ? ago : new Date(Date.now() - ago)]);

/** A match of club i against club j, with our prediction and the bookmakers' chances, in percent. */
async function match(id, i, j, ago, { score = null, status = score ? 'FINISHED' : 'SCHEDULED', ours, market = null, code = 'PL' } = {}) {
  const { rows: [{ league }] } = await db.query('SELECT id AS league FROM leagues WHERE code = $1', [code]);
  const club = async (n) => (await db.query(
    `INSERT INTO teams (external_id, name, short_name, tla, league_id) VALUES ($1, $2, $2, $3, $4)
     ON CONFLICT (external_id) DO UPDATE SET name = EXCLUDED.name RETURNING id`, [`fd_t_${n}`, `Club ${n}`, `C${n}`, league])).rows[0].id;
  const kickoff = new Date(Date.now() - ago);
  const { rows: [f] } = await db.query(
    `INSERT INTO fixtures (external_id, league_id, home_team_id, away_team_id, match_date, status, home_goals, away_goals, ft_home_goals, ft_away_goals)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $7, $8) RETURNING id`, [id, league, await club(i), await club(j), kickoff, status, score?.[0], score?.[1]]);
  const sides = (p) => p && { home: p[0], draw: p[1], away: p[2] };
  if (ours) await db.query(
    `INSERT INTO predictions (fixture_id, match_external_id, model_version, home_team, away_team, league_code, prob_home, prob_draw, prob_away, features, created_at)
     VALUES ($1, $2, 'club-engine-v2', $3, $4, $5, $6, $7, $8, $9, $10)`,
    [f.id, id, `Club ${i}`, `Club ${j}`, code, ...ours, { goals: [1.4, 1.1], marketProbs: sides(market) }, new Date(kickoff - HOUR)]);
}

const clear = () => db.query(`TRUNCATE site_events, shared_slips, subscribers, login_tokens, users, api_usage_log, api_cost_log, fixtures, teams, predictions, model_performance, model_runs, league_standings RESTART IDENTITY CASCADE;
  DELETE FROM engine_settings WHERE key <> 'schema'`);

before(async () => {
  if (!url) return;
  process.env.DATABASE_URL = url;
  db = await import('../db/index.js'); // before app.js, which reads backend/.env
  const { default: app, ensureReady } = await import('../app.js');
  Object.assign(process.env, { ADMIN_PASSWORD: 'right', ADMIN_TOKEN_SECRET: 'secret', BSD_API_KEY: 'test' });
  for (const key of ['ANTHROPIC_API_KEY', 'APISPORTS_KEY', 'THE_ODDS_API_KEY']) delete process.env[key];
  await ensureReady();
  await clear();
  const { client } = await import('../services/footballdata.js');
  axios.defaults.adapter = client.defaults.adapter = async () => { throw new Error('no network in tests'); };
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  ({ token } = await login('right'));
});
after(async () => { if (url) { await new Promise((r) => server.close(r)); await db.closeDb(); } });

test('nothing opens without the login, and no answer may be kept by a cache', options, async () => {
  for (const [method, path] of [['GET', '/overview'], ['GET', '/visitors'], ['POST', '/person'], ['POST', '/person/delete'], ['GET', '/predictions'], ['GET', '/system'], ['POST', '/update']]) {
    assert.equal((await ask(path, { method, auth: null })).status, 401, path);
    assert.equal((await ask(path, { method, auth: 'made.up.token' })).status, 401, path);
  }
  assert.equal((await ask('/overview')).cache, 'no-store');
  assert.equal((await login('right')).cache, 'no-store');
});

test('ten wrong passwords lock that address for a while, and nobody else', options, async () => {
  for (let i = 0; i < 10; i++) assert.equal((await login('wrong', '10.0.0.66')).status, 401);
  assert.equal((await login('wrong', '10.0.0.66')).status, 429);
  assert.equal((await login('right', '10.0.0.66')).status, 429);
  assert.equal((await login('right', '10.0.0.67')).status, 200);
  const atOnce = await Promise.all(Array.from({ length: 14 }, () => login('wrong', '10.0.0.68')));
  assert.ok(atOnce.filter((t) => t.status === 401).length <= 10);
  assert.equal((await ask('/system')).wrongPasswords, 26);
  const { rows } = await db.query(`SELECT DISTINCT endpoint FROM api_usage_log WHERE source = 'admin-login'`);
  assert.ok(rows.every((r) => !r.endpoint.includes('10.0.0')), 'addresses are not stored readably');
  await db.query(`UPDATE api_usage_log SET called_at = NOW() - INTERVAL '16 minutes'`);
  assert.equal((await login('right', '10.0.0.66')).status, 200);
});

test('visitors: this period against the one before', options, async () => {
  await clear();
  await event('ann', 2 * HOUR, '/', { visit: 'ann-1' });
  await event('ann', 2 * HOUR - MIN, '/?league=PL', { visit: 'ann-1' });
  await event('ann', MIN, '/how-it-works', { visit: 'ann-2' });
  await event('bob', 3 * DAY, '/', { country: 'PL', device: 'desktop' });
  for (const old of ['x', 'y', 'z', 'bob']) await event(old, 8 * DAY, '/', { visit: `${old}-old` });
  await event('long-ago', 40 * DAY);
  await event('demo', HOUR, '/', { synthetic: true });
  await event('someone', HOUR, '/admin/visitors');

  const { now, before, active, returning, countries, devices, days } = await ask('/visitors?days=7');
  assert.deepEqual(now, { visitors: 2, visits: 3, pages: 4, matches: 0 });
  assert.deepEqual(before, { visitors: 4, visits: 4, pages: 4, matches: 0 });
  assert.equal(active, 1);
  assert.equal(returning, 1); // bob came on two days
  assert.deepEqual(countries, [{ name: 'KE', visitors: 1 }, { name: 'PL', visitors: 1 }]);
  assert.deepEqual(devices, [{ name: 'desktop', visitors: 1 }, { name: 'mobile', visitors: 1 }]);
  assert.equal(days.length, 7);
  assert.equal(days.reduce((sum, d) => sum + d.pages, 0), 4);
  assert.equal((await ask('/visitors?days=90')).now.visitors, 6);
  assert.equal((await ask('/visitors?days=1')).days.length, 24);
  assert.equal((await ask('/visitors?days=5000')).days.length, 30, 'an odd period falls back to 30 days');
});

test("days are counted in the reader's time zone", options, async () => {
  await clear();
  const day = (offset) => new Date(Date.now() + offset * DAY).toISOString().slice(0, 10);
  await event('night-owl', new Date(`${day(-2)}T23:30:00Z`));
  const dayOf = async (tz) => (await ask(`/visitors?days=7&tz=${encodeURIComponent(tz)}`)).days.find((d) => d.visitors)?.at.slice(0, 10);
  assert.equal(await dayOf('UTC'), day(-2));
  assert.equal(await dayOf('Etc/GMT-2'), day(-1)); // two hours ahead of UTC
  assert.equal(await dayOf('Not/AZone'), day(-2));
});

test("the owner's own devices are remembered and left out", options, async () => {
  await clear();
  await event(LAPTOP, HOUR);
  await event('owner-phone-0001', HOUR);
  await event('guest', HOUR);
  await Promise.all([ask('/visitors?days=7'), ask('/visitors?days=7')]); // both open the laptop for the first time
  const seen = await ask('/visitors?days=7', { device: 'owner-phone-0001' });
  assert.deepEqual([seen.now.visitors, seen.own], [1, 2]);
  assert.equal((await ask('/visitors?days=7&own=1')).now.visitors, 3);
  await ask('/overview', { device: 'anon' }); // a browser that keeps nothing: everyone's id then
  assert.equal((await ask('/visitors?days=7')).own, 2);
});

test('what they open: matches and leagues by name, old events included', options, async () => {
  await clear();
  await match('fd_1', 1, 2, -HOUR);
  await match('fd_2', 3, 4, -HOUR, { code: 'PD' });
  await event('ann', HOUR, '/?match=fd_1');
  await event('bob', HOUR, '/', { name: 'prediction_viewed', props: { fixture_id: 'fd_1' } });
  await event('bob', HOUR, '/?match=fd_2');
  await event('bob', HOUR, '/?match=gone');
  await event('bob', HOUR, '/?league=PL');
  await event('bob', HOUR, '/?league=TODAY');
  await event('bob', HOUR, '/?team=fd_t_1');
  await event('bob', HOUR, '/', { name: 'share_clicked' });
  await event('bob', HOUR, '/', { name: 'team_searched' }); // no longer sent, but still stored

  const { now, matches, leagues, pages, slips } = await ask('/visitors?days=7');
  assert.deepEqual([now.pages, now.matches], [7, 4]);
  assert.deepEqual(matches.map((m) => [m.id, m.home, m.away, m.league, m.opened]), [['fd_1', 'Club 1', 'Club 2', 'PL', 2], ['fd_2', 'Club 3', 'Club 4', 'PD', 1]]);
  assert.deepEqual(leagues, [{ name: 'PL', opened: 3 }, { name: 'PD', opened: 1 }]);
  assert.deepEqual(pages, [{ name: '/match', opened: 4 }, { name: '/league', opened: 2 }, { name: '/team', opened: 1 }]);
  assert.deepEqual(slips, [{ name: 'share_clicked', times: 1 }]);
});

test('where they come from: the first page of a visit decides', options, async () => {
  await clear();
  await event('a', HOUR, '/', { referrer: 'https://www.linkedin.com/feed/' });
  await event('a', HOUR - MIN, '/', { referrer: 'https://oddyessa.com/' });
  await event('b', HOUR, '/', { referrer: 'https://lnkd.in/abc' });
  await event('c', HOUR, '/', { referrer: 'https://www.google.co.ke/' });
  await event('d', HOUR, '/', { referrer: 'android-app://com.whatsapp/' });
  await event('e', HOUR, '/', { referrer: 'https://news.example.org/a?b' });
  await event('f', HOUR);
  await event('g', HOUR, '/', { referrer: 'https://oddyessa.com/how-it-works' });
  assert.deepEqual((await ask('/visitors?days=7')).sources, [
    { name: 'LinkedIn', visits: 2 }, { name: null, visits: 2 }, { name: 'Google', visits: 1 }, { name: 'WhatsApp', visits: 1 }, { name: 'news.example.org', visits: 1 },
  ]);
});

test("one visitor's way through the site", options, async () => {
  await clear();
  await match('fd_1', 1, 2, -HOUR);
  await event('ann', 3 * DAY, '/', { visit: 'first', referrer: 'https://www.linkedin.com/' });
  await event('ann', HOUR, '/?league=PL', { visit: 'second' });
  await event('ann', HOUR - MIN, '/?match=fd_1', { visit: 'second' });
  await event('ann', HOUR - 2 * MIN, '/?team=fd_t_2', { visit: 'second' });
  await event('ann', HOUR - 2 * MIN, '/', { visit: 'second', name: 'team_searched' });
  await event('bob', HOUR);

  const { people } = await ask('/visitors?days=7');
  const ann = people.find((p) => p.id === 'ann');
  assert.deepEqual([people.length, ann.visits, ann.pages, ann.matches, ann.source, ann.country, ann.browser], [2, 2, 4, 1, 'LinkedIn', 'KE', 'Chrome']);
  assert.ok(Date.now() - new Date(ann.first) > 2 * DAY);

  const { visits, visitor } = await look('ann');
  assert.deepEqual(visits.map((v) => v.steps.map((s) => s.name || s.path)), [['Premier League', 'Club 1 v Club 2', 'Club 2'], ['/']]);
  assert.deepEqual([visits[0].source, visits[1].source, visitor.device], [null, 'LinkedIn', 'mobile']);
  assert.equal((await look('nobody')).status, 404);
});

const ANN = '7b10a7e8-e607-48e1-b1a9-bd2806821475', BOB = '60a1314f-a91c-4405-b4a3-c7d25ef32182';
const LEGS = [{ matchId: 'fd_1', matchLabel: 'Club 1 v Club 2', marketType: '1X2', outcome: 'Club 1', odds: 1.85, modelProbability: 0.55 }];

/** Two people who left something everywhere, and a third who only asked for a sign-in link. */
async function people() {
  await clear();
  await event(ANN, 3 * DAY, '/', { visit: 'first', referrer: 'https://www.linkedin.com/' });
  await event(ANN, HOUR, '/?league=PL', { visit: 'second' });
  await event(ANN, HOUR, '/', { visit: 'second', name: '$heartbeat', props: { engaged_seconds: 30 } }); // no longer sent, but still stored
  await event(BOB, HOUR);
  await event('anon', HOUR); // a browser that keeps nothing: everyone's id then
  for (const [code, id] of [['ANNS22', ANN], ['BBBB22', BOB], ['XXXX22', 'anon']]) await db.query('INSERT INTO shared_slips (code, legs, combined_odds, visitor, hits) VALUES ($1, $2, 1.85, $3, 4)', [code, JSON.stringify(LEGS), id]);
  for (const [email, id] of [['ann@example.com', ANN], ['bob@example.com', BOB], ['cat@example.com', 'anon']]) await db.query(`INSERT INTO subscribers (email, source, visitor_id, prefs) VALUES ($1, 'landing', $2, '{"worldCup":true}')`, [email, id]);
  for (const email of ['ann@example.com', 'bob@example.com']) {
    const { rows: [{ id }] } = await db.query('INSERT INTO users (email, last_login_at) VALUES ($1, NOW()) RETURNING id', [email]);
    await db.query(`INSERT INTO sessions (token, user_id, expires_at) VALUES ($1, $2, NOW() + INTERVAL '90 days')`, [`s-${email}`, id]);
    await db.query(`INSERT INTO saved_slips (user_id, label, legs, combined_odds) VALUES ($1, 'Saturday', $2, 1.85)`, [id, JSON.stringify(LEGS)]);
  }
  for (const email of ['ann@example.com', 'ann@example.com', 'dan@example.com']) await db.query(`INSERT INTO login_tokens (token, email, expires_at) VALUES (gen_random_uuid()::text, $1, NOW())`, [email]);
}

/** The tables with a row that mentions one of these words. */
async function tablesWith(...words) {
  const { rows } = await db.query(`SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1`);
  const found = await Promise.all(rows.map(({ name }) => db.query(`SELECT 1 FROM ${name} t WHERE t::text LIKE ANY($1) LIMIT 1`, [words.map((w) => `%${w}%`)])));
  return rows.filter((_, i) => found[i].rowCount).map((r) => r.name);
}

test('one person: everything we have, under the id or the address, however it was pasted', options, async () => {
  await people();
  for (const who of [ANN, `My id is "${ANN}".`, 'ann@example.com', ' Ann Example <ANN@Example.com>, ']) {
    const { status, id, visits, records, slips, addresses } = await look(who);
    assert.deepEqual([status, id, visits.length], [200, ANN, 2], who);
    assert.deepEqual(records.map((r) => [r.event, r.total]).sort(), [['$heartbeat', 3], ['$pageview', 3], ['$pageview', 3]]);
    assert.deepEqual(records.find((r) => r.event === '$heartbeat').props, { engaged_seconds: 30 });
    assert.deepEqual(slips.map((s) => [s.code, s.legs, s.odds, s.hits]), [['ANNS22', LEGS, 1.85, 4]]);
    const [{ email, source, prefs, account, links, saved }, ...others] = addresses;
    assert.deepEqual([email, source, prefs, !!account, links, others.length], ['ann@example.com', 'landing', { worldCup: true }, true, 2, 0]);
    assert.deepEqual(saved.map((s) => [s.label, s.legs]), [['Saturday', LEGS]]);
  }
  const dan = await look('dan@example.com');
  assert.deepEqual([dan.status, dan.id, dan.records, dan.slips, dan.addresses.map((a) => [a.email, a.source, a.account, a.links])], [200, null, [], [], [['dan@example.com', null, null, 1]]]);
  for (const who of ['', ' ', undefined, '@', ANN.slice(0, 20), 'nn@example.com', 'ann@example.co']) {
    const { status, message } = await look(who);
    assert.deepEqual([status, /nothing under/.test(message)], [404, true], String(who));
  }
});

test('older browsers have a shorter id, which is found among other words too', options, async () => {
  const { keyOf } = await import('../services/personalData.js');
  for (const [pasted, key] of [['a1b2c3d48abc4def', 'a1b2c3d48abc4def'], ['My id is "a1b2c3d48abc4def".', 'a1b2c3d48abc4def'], ['<a1b2c3d48abc4def@example.com>', 'a1b2c3d48abc4def@example.com']]) assert.equal(keyOf(pasted), key);
});

test("the id of browsers that keep nothing is nobody's", options, async () => {
  await people();
  const nobody = await look('anon');
  assert.deepEqual([nobody.status, /one person/.test(nobody.message)], [404, true]);
  const cat = await look('cat@example.com');
  assert.deepEqual([cat.id, cat.records, cat.slips, cat.addresses.length], [null, [], [], 1]);
  assert.deepEqual(await ask('/person/delete', { method: 'POST', body: { who: 'anon' } }).then(({ records, slips, addresses }) => [records, slips, addresses]), [0, 0, 0]);
  assert.deepEqual(await ask('/person/delete', { method: 'POST', body: { who: 'cat@example.com' } }).then(({ records, slips, addresses }) => [records, slips, addresses]), [0, 0, 1]);
  assert.deepEqual(await tablesWith('anon'), ['shared_slips', 'site_events']);
});

test("a visit doesn't store which page of ours it came from, because an admin page has a visitor's id in its address", options, async () => {
  await clear();
  const browser = { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36' };
  for (const referrer of [`https://oddyessa.com/admin/visitors/${ANN}`, `https://www.oddyessa.com/admin/visitors/${ANN}`, 'https://www.linkedin.com/feed/'])
    await fetch(`${base}/api/track`, { method: 'POST', headers: browser, body: JSON.stringify({ event: '$pageview', visitorId: BOB, sessionId: 's', path: '/', referrer }) });
  let rows = [];
  for (let i = 0; i < 40 && rows.length < 3; i++) { await new Promise((r) => setTimeout(r, 50)); ({ rows } = await db.query('SELECT referrer FROM site_events ORDER BY referrer NULLS FIRST')); }
  assert.deepEqual(rows.map((r) => r.referrer), [null, null, 'https://www.linkedin.com/feed/']);
});

test('deleting takes everything of that person, and nothing of anyone else', options, async () => {
  const count = async (table) => (await db.query(`SELECT COUNT(*)::int AS n FROM ${table}`)).rows[0].n;
  for (const who of [ANN, 'Ann@example.com']) {
    await people();
    assert.deepEqual(await tablesWith(ANN, 'ann@example.com'), ['login_tokens', 'sessions', 'shared_slips', 'site_events', 'subscribers', 'users']);
    const { status, records, slips, addresses } = await ask('/person/delete', { method: 'POST', body: { who } });
    assert.deepEqual([status, records, slips, addresses], [200, 3, 1, 1], who);
    assert.deepEqual(await tablesWith(ANN, 'ann@example.com'), []);
    assert.deepEqual(await tablesWith(BOB, 'bob@example.com'), ['sessions', 'shared_slips', 'site_events', 'subscribers', 'users']);
    assert.deepEqual([await count('sessions'), await count('saved_slips'), await count('login_tokens')], [1, 1, 1]);
    assert.equal((await look(who)).status, 404);
    assert.equal((await fetch(`${base}/api/slip-share/ANNS22`)).status, 404);
  }
  for (const who of ['', undefined, '%', '_', 'example.com']) await ask('/person/delete', { method: 'POST', body: { who } });
  assert.deepEqual([await count('site_events'), await count('subscribers'), await count('users')], [2, 2, 1]);
});

test('predictions: right or not, next to the bookmakers on the same matches', options, async () => {
  await clear();
  await match('fd_1', 1, 2, 5 * HOUR, { score: [2, 0], ours: [62, 22, 16], market: [58, 24, 18] });
  await match('fd_2', 3, 4, 5 * HOUR, { score: [0, 1], ours: [44, 27, 29], market: [30, 28, 42] });
  await match('fd_3', 5, 6, 5 * HOUR, { score: [1, 1], ours: [66, 20, 14], code: 'PD' });
  await match('fd_4', 1, 3, -HOUR, { ours: [40, 30, 30] });
  await (await import('../services/resultService.js')).gradeFinished();

  const { total, leagues, said, misses, waiting } = await ask('/predictions');
  assert.deepEqual([total.graded, total.right, total.priced, total.rightPriced, total.marketRight], [3, 1, 2, 1, 2]);
  assert.ok(total.brier > 0 && total.brierPriced > total.marketBrier);
  assert.deepEqual(leagues.map((l) => [l.code, l.graded, l.right, l.marketRight]), [['PL', 2, 1, 2], ['PD', 1, 0, 0]]);
  assert.deepEqual(said.map((s) => [s.from, s.matches, s.right]), [[40, 1, 0], [60, 2, 1]]);
  assert.equal(said[1].said, 64);
  assert.deepEqual(misses.map((m) => m.match_external_id), ['fd_3', 'fd_2']); // least expected first, right ones left out
  assert.equal(waiting, 1);
});

test('the overview says when something needs a look, and is quiet otherwise', options, async () => {
  await clear();
  const kinds = async () => (await ask('/overview')).problems.map((p) => p.kind).sort();
  const run = (ago) => db.query(`INSERT INTO api_usage_log (source, success, response_time_ms, endpoint, called_at) VALUES ('sync', true, 900, '{"matches":3}', $1)`, [new Date(Date.now() - ago)]);
  await run(20 * MIN);
  await match('fd_1', 1, 2, -HOUR, { ours: [40, 30, 30] });
  assert.deepEqual(await kinds(), []);

  await match('fd_2', 3, 4, -HOUR);                                       // tomorrow's match without a prediction
  await match('fd_3', 5, 6, -HOUR, { code: 'CL' });                       // we don't predict these
  await match('fd_4', 1, 3, 9 * HOUR, { score: [1, 0], ours: [40, 30, 30] }); // never graded
  await match('fd_5', 2, 4, 5 * HOUR, { ours: [40, 30, 30] });            // still no final score
  await db.query(`INSERT INTO engine_settings (key, value) VALUES ('live:quota', $1), ('sync:table:PL', $2), ('sync:table:PD', $3)`,
    [{ left: 300, of: 7500, resetAt: Date.now() + HOUR }, { error: 'Request failed with status code 502', since: Date.now() - 50 * MIN }, { error: 'timeout', since: Date.now() - 10 * MIN }]);
  assert.deepEqual((await ask('/overview')).problems.find((p) => p.kind === 'failed').parts, ['table:PL']); // the other one failed once: it is tried again soon
  delete process.env.BSD_API_KEY;
  process.env.APISPORTS_KEY = 'a key for a paid service';
  assert.deepEqual(await kinds(), ['failed', 'live-key', 'paid', 'unfinished', 'ungraded', 'unpredicted']);
  process.env.BSD_API_KEY = 'test';
  delete process.env.APISPORTS_KEY;
  assert.deepEqual(await kinds(), ['failed', 'live-calls', 'unfinished', 'ungraded', 'unpredicted']);
});

test('an update that cannot load anything is reported with its reason', options, async () => {
  await clear();
  const done = await ask('/update', { method: 'POST' });
  assert.equal(done.done.matches, 'failed');
  const { runs, parts, problems, database, paidCalls } = await ask('/system');
  assert.equal(runs.length, 1);
  assert.equal(runs[0].ok, false);
  assert.ok(runs[0].failed.includes('matches'));
  assert.equal(parts.find((p) => p.name === 'matches').error, 'no network in tests');
  assert.ok(!problems.some((p) => p.kind === 'failed'));
  assert.ok(database.bytes > 1e6);
  assert.deepEqual(paidCalls, { calls: 0, usd: 0 });
});

test('every event the pages send is stored, robots are not', options, async () => {
  await clear();
  const src = new URL('../../frontend/src/', import.meta.url);
  const sent = new Set(fs.readdirSync(src, { recursive: true }).filter((f) => /\.jsx?$/.test(f))
    .flatMap((f) => [...fs.readFileSync(new URL(f, src), 'utf8').matchAll(/\btrack\('([^']+)'/g)].map((m) => m[1])));
  assert.ok(sent.size >= 3, [...sent].join());
  // http.request, because fetch won't send another Host
  const send = (event, agent, host = 'oddyessa.com') => new Promise((resolve, reject) => http.request(`${base}/api/track`, { method: 'POST',
    headers: { Host: host, 'Content-Type': 'application/json', 'User-Agent': agent, 'x-vercel-ip-country': 'KE' } }, (res) => res.resume().on('end', resolve)).on('error', reject)
    .end(JSON.stringify({ event, visitorId: 'ann', sessionId: 's', path: '/?match=fd_1', referrer: 'https://www.google.com/' })));
  for (const name of sent) await send(name, 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1');
  await send('$pageview', 'Googlebot/2.1');
  await send('$pageview', 'Mozilla/5.0 Safari/604.1', 'frontend-abc-team.vercel.app'); // Vercel photographs every new version there
  await send('made_up', 'Mozilla/5.0 Safari/604.1');
  const { rows } = await db.query('SELECT event_name, path, country, device, os FROM site_events ORDER BY id');
  assert.deepEqual(rows.map((r) => r.event_name), [...sent]);
  assert.deepEqual(rows[0], { event_name: rows[0].event_name, path: '/?match=fd_1', country: 'KE', device: 'mobile', os: 'iOS' });
});

test('late updates count only while the schedule runs', async () => {
  const { isLate } = await import('../services/siteHealth.js');
  const at = (time) => new Date(`2026-12-26T${time}:00Z`);
  assert.equal(isLate(at('07:30'), new Date('2026-12-25T23:35:00Z')), false); // nothing is planned at night
  assert.equal(isLate(at('08:50'), new Date('2026-12-25T23:35:00Z')), false); // the first one is only just due
  assert.equal(isLate(at('09:30'), new Date('2026-12-25T23:35:00Z')), true);
  assert.equal(isLate(at('15:00'), at('14:10')), false);
  assert.equal(isLate(at('15:00'), at('13:30')), true);
  assert.equal(isLate(at('15:00'), null), true);
});
