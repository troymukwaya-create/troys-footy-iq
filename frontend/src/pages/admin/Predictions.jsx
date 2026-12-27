import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Download } from 'lucide-react';
import { Answer, Head, Panel, Ranking, Stats } from '../../components/admin/ui.jsx';
import { useAdmin } from '../../hooks/useAdmin.js';
import { count, plural, share } from '../../lib/adminText.js';
import { useFixtures, useRecentResults } from '../../hooks/useQueries.js';
import { Compare } from '../../components/AccuracyPanel.jsx';
import { ResultList } from '../../components/TrackRecord.jsx';
import LeagueMark from '../../components/LeagueMark.jsx';
import { leagueOf, NO_PREDICTIONS } from '../../constants/leagues.js';

const error = (brier) => brier.toFixed(3);

/** How good the predictions are, next to the bookmakers, and what is coming. */
export default function Predictions() {
  const query = useAdmin('/predictions');
  const navigate = useNavigate();
  const open = ({ id }) => navigate(`/?match=${id}`);
  const { data: latest = [] } = useRecentResults();
  const t = query.data?.total;
  return (
    <>
      <Head name="Predictions" title={t?.graded ? `${count(t.right)} of ${count(t.graded)} called right` : 'Predictions'}
        sub={t && (t.graded ? 'We stop changing a prediction at kickoff and grade it on the result after 90 minutes.' : 'Nothing is graded yet. The first results appear here soon after a match ends.')}>
        <a className="btn btn-ghost" href="/api/results/ledger.csv" download><Download size={16} aria-hidden />Every prediction as a file</a>
      </Head>
      <Answer query={query} outline={[118, 260, 320]}>
        {({ total, leagues, said, misses, waiting }) => (
          <>
            {total.graded > 0 && <Stats items={[
              { label: 'We called right', value: share(total.right, total.graded), note: `${count(total.right)} of ${plural(total.graded, 'match', 'matches')}` },
              { label: 'Bookmakers called right', value: total.priced ? share(total.marketRight, total.priced) : 'no odds', note: total.priced ? `${count(total.marketRight)} of the ${count(total.priced)} with odds, where we called ${count(total.rightPriced)}` : 'no graded match had odds yet' },
              { label: 'Our error', value: error(total.brier), note: '0 is perfect, a pure guess gets 0.222' },
              { label: 'Waiting for kickoff', value: count(waiting), note: 'predictions on record' },
            ]} />}
            <div className="ad-grid">
              {total.priced > 0 && (
                <Panel title="Us and the bookmakers" sub={`On the ${count(total.priced)} matches that had odds.`}>
                  <Compare rows={[['Us', total.brierPriced, true], ['Bookmakers', total.marketBrier]]} />
                  <p className="ad-empty">The error says how far the percentages were from what happened. Lower is better.{total.priced < 100 && ' With fewer than 100 matches, being ahead is mostly luck.'}</p>
                </Panel>
              )}
              {total.graded > 0 && <Panel title="Do our percentages hold?" sub="If we give our pick 60%, it should win about 60 times in 100."><Holds rows={said} /></Panel>}
              {leagues.length > 0 && <Panel className="most" title="By league" sub="How many we called right, on the matches that had odds."><Leagues rows={leagues} /></Panel>}
              <Coming className={leagues.length ? 'third' : 'all'} />
            </div>
            {misses.length > 0 && <ResultList title="Biggest surprises" rows={misses} onSelect={open} />}
            {latest.length > 0 && <ResultList title="Latest graded predictions" rows={latest} onSelect={open} />}
          </>
        )}
      </Answer>
    </>
  );
}

const RANGE = { 30: 'Under 40%', 40: '40 to 50%', 50: '50 to 60%', 60: '60 to 70%', 70: '70% or more' };

/** Chances we gave our picks against how often they came true. */
function Holds({ rows }) {
  return (
    <>
      <table className="ad-holds">
        <thead><tr><th scope="col">We said</th><th scope="col">It happened</th><th scope="col">Matches</th></tr></thead>
        <tbody>
          {rows.map(({ from, matches, right, said }) => (
            <tr key={from}>
              <th scope="row">{RANGE[from]}</th>
              <td><span className="track" role="img" aria-label={`We said ${Math.round(said)}% on average, and it happened in ${share(right, matches)}`}><i style={{ width: `${(100 * right) / matches}%`, opacity: matches < 20 ? 0.45 : 1 }} /><b style={{ left: `${said}%` }} /></span></td>
              <td>{count(right)} of {count(matches)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="ad-legend"><span><i aria-hidden />how often it happened</span><span><b aria-hidden />what we said on average</span>{rows.some((r) => r.matches < 20) && <span>A pale bar has fewer than 20 matches.</span>}</p>
    </>
  );
}

function Leagues({ rows }) {
  return (
    <div className="ad-scroll"><table className="data-table">
      <thead><tr><th scope="col">League</th><th scope="col">Matches</th><th scope="col">Us</th><th scope="col">Bookmakers</th><th scope="col" className="wide">Our error</th></tr></thead>
      <tbody>
        {rows.map((r) => {
          const [matches, right, brier] = r.priced ? [r.priced, r.rightPriced, r.brierPriced] : [r.graded, r.right, r.brier];
          return (
            <tr key={r.code}>
              <th scope="row"><span style={{ display: 'flex', alignItems: 'center', gap: 10 }}><LeagueMark code={r.code} size={22} />{leagueOf(r.code)?.name || r.code}</span></th>
              <td>{count(matches)}</td>
              <td style={{ color: '#fff', fontWeight: 600 }}>{share(right, matches)}</td>
              <td>{r.priced ? share(r.marketRight, matches) : 'no odds'}</td>
              <td className="wide">{error(brier)}</td>
            </tr>
          );
        })}
      </tbody>
    </table></div>
  );
}

/** The next seven days: do all matches have a prediction and odds, and do the scores vary? */
function comingWeek(fixtures) {
  const now = Date.now();
  const list = fixtures.filter((f) => !NO_PREDICTIONS[f.league?.code] && new Date(f.date) > now && new Date(f.date) < now + 7 * 864e5);
  const scores = new Map();
  for (const f of list) if (f.probability) scores.set(f.probability.topScorelines[0].score, (scores.get(f.probability.topScorelines[0].score) || 0) + 1);
  return { list, predicted: list.filter((f) => f.probability), scores: [...scores].sort((a, b) => b[1] - a[1]) };
}

function Coming({ className }) {
  const { data } = useFixtures();
  const { list, predicted, scores } = comingWeek(data?.fixtures || []);
  const priced = predicted.filter((f) => f.probability.odds).length;
  return (
    <Panel className={className} title="Scores we expect, next 7 days"
      sub={list.length ? `${predicted.length === list.length ? `All ${count(list.length)} league matches have a prediction` : `${count(predicted.length)} of ${count(list.length)} league matches have a prediction`}, ${count(priced)} of them with the bookmakers' odds.` : undefined}>
      <Ranking total={predicted.length} empty="No league matches in the next seven days." rows={scores.slice(0, 7).map(([score, n]) => ({ key: score, value: n, label: <span style={{ fontFamily: 'var(--font-mono)' }}>{score}</span> }))} />
    </Panel>
  );
}
