import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, CircleDot } from 'lucide-react';
import { Answer, Head, Panel, Problems, Ranking, Stats, VisitChart } from '../../components/admin/ui.jsx';
import { useAdmin } from '../../hooks/useAdmin.js';
import { ago, change, count, plural, share } from '../../lib/adminText.js';
import { useFixtures, useLiveMatches } from '../../hooks/useQueries.js';
import { byDay, fixtureView, pickOutcome, verdict } from '../../components/fixture/oddData.js';
import TeamMark from '../../components/TeamMark.jsx';

/** Is everything running, who came, what they opened, and today's matches. */
export default function Overview() {
  const query = useAdmin('/overview');
  const { data } = query, problems = data?.problems.length;
  const title = !data ? 'Overview'
    : problems ? <><AlertTriangle size={30} color="var(--warning)" aria-hidden />{plural(problems, 'thing needs', 'things need')} a look</>
    : <><CheckCircle2 size={30} color="var(--success)" aria-hidden />Everything is running</>;
  return (
    <>
      <Head name="Overview" title={title} sub={data && <>{data.updatedAt ? `The site last updated itself ${ago(data.updatedAt)}.` : "The site hasn't updated itself yet."} {onSite(data.week.active)}</>} />
      <Answer query={query} outline={[118, 340, 330]}>
        {({ week, days, record, problems: list }) => (
          <>
            <Problems list={list} />
            <h2 className="ad-label">The last 7 days</h2>
            <Stats items={[['Visitors', 'visitors'], ['Visits', 'visits'], ['Pages opened', 'pages'], ['Matches opened', 'matches']].map(([label, key]) => ({
              label, value: count(week.now[key]), change: change(week.now[key], week.before[key], 'the 7 days before'),
            }))} />
            <Panel title="Visitors, last 30 days" aside={<Link to="/admin/visitors" className="link-btn">All visitor numbers</Link>}><VisitChart rows={days} /></Panel>
            <div className="ad-grid">
              <MatchDay />
              <div className="ad-stack">
                <Panel title="Matches opened most" aside={<span>Last 7 days</span>}><OpenedMatches matches={week.matches} /></Panel>
                <Panel title="Predictions" aside={<Link to="/admin/predictions" className="link-btn">The full record</Link>}><Record {...record} /></Panel>
              </div>
            </div>
          </>
        )}
      </Answer>
    </>
  );
}

const onSite = (n) => (n ? `${plural(n, 'person is', 'people are')} on it now.` : 'Nobody is on it right now.');

export const OpenedMatches = ({ matches }) => (
  <Ranking empty="No match has been opened in this period." rows={matches.map((m) => ({
    key: m.id, value: m.opened, to: `/?match=${m.id}`,
    label: <><TeamMark name={m.home} crest={m.homeCrest} size={20} /><TeamMark name={m.away} crest={m.awayCrest} size={20} /><span>{m.home} v {m.away}</span></>,
  }))} />
);

function Record({ graded, right, priced, rightPriced, marketRight, waiting }) {
  return (
    <p style={{ lineHeight: 1.6, color: 'var(--text-secondary)' }}>
      {graded > 0 && <><strong style={{ color: '#fff' }}>We called {count(right)} of {count(graded)} finished matches right ({share(right, graded)}).</strong>{' '}</>}
      {priced > 0 && <>On the {count(priced)} with odds we got {count(rightPriced)} right and the bookmakers {count(marketRight)}. </>}
      {plural(waiting, 'prediction is', 'predictions are')} waiting for kickoff.
    </p>
  );
}

/** Today's matches, or those of the next day that has any. */
function pickDay(fixtures, live) {
  const all = [...live, ...fixtures.filter((f) => !live.some((l) => l.id === f.id))].sort((a, b) => new Date(a.date) - new Date(b.date));
  const days = byDay(all);
  return days.find(([day]) => day === 'Today') || days.find(([, list]) => new Date(list[0].date) > Date.now()) || [];
}

function MatchDay() {
  const { data, isLoading, isError } = useFixtures();
  const { data: live = [] } = useLiveMatches(data?.fixtures);
  const [all, setAll] = useState(false);
  const [day, matches = []] = pickDay(data?.fixtures || [], live);
  const list = all ? matches : matches.slice(0, 8);
  return (
    <Panel title={day === 'Today' || !day ? "Today's matches" : `Next matches: ${day.toLowerCase() === 'tomorrow' ? 'tomorrow' : day}`} sub="Each with the result we expect and its chance.">
      {isLoading && <div className="skeleton" style={{ height: 240 }} />}
      {!isLoading && !matches.length && <p className="ad-empty">{isError ? "We couldn't load the matches." : 'No matches are planned.'}</p>}
      <ul className="ad-rows">{list.map((f) => <li key={f.id}><Match fixture={f} /></li>)}</ul>
      {matches.length > 8 && <button type="button" className="btn btn-ghost ad-more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${matches.length}`}</button>}
    </Panel>
  );
}

function Match({ fixture }) {
  const v = fixtureView(fixture), pick = v.prob && pickOutcome(v.prob);
  const result = v.state === 'settled' && v.prob && v.score ? verdict(v.prob, v.score) : null, called = result?.tier === 'ON_READ';
  const team = (long, crest, goals) => <span><TeamMark name={long} crest={crest} size={20} /><span>{long}</span>{v.score && <b>{goals}</b>}</span>;
  return (
    <Link to={`/?match=${fixture.id}`} className="ad-row ad-match">
      <span className="time" style={v.state === 'live' ? { color: '#E4604F', fontWeight: 600 } : undefined}>{v.state === 'live' ? v.clock || 'Live' : v.state === 'settled' ? 'Ended' : v.kickoff}</span>
      <span className="main">{team(v.home, v.homeCrest, v.score?.home)}{team(v.away, v.awayCrest, v.score?.away)}</span>
      <span className="side">
        {result ? <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: result.color }}>{called ? <CheckCircle2 size={15} aria-hidden /> : <CircleDot size={15} aria-hidden />}{result.label}</span>
          : pick ? `${{ home: v.home, draw: 'Draw', away: v.away }[pick]} ${v.prob[pick]}%` : 'No prediction'}
      </span>
    </Link>
  );
}
