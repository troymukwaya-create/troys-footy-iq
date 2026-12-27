import React from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { Answer, Head, Panel, Ranking, Stats, VisitChart } from '../../components/admin/ui.jsx';
import { useAdmin } from '../../hooks/useAdmin.js';
import { ago, change, count, countryName, deviceName, EVENTS, flagOf, pageName, plural, share, sourceName } from '../../lib/adminText.js';
import LeagueMark from '../../components/LeagueMark.jsx';
import { leagueOf } from '../../constants/leagues.js';
import { OpenedMatches } from './Overview.jsx';
import { LookUp } from './Visitor.jsx';

const PERIODS = { 1: '24 hours', 7: '7 days', 30: '30 days', 90: '90 days' };

/** Who came in the last day, week, month or quarter, from where, and what they opened. */
export default function Visitors() {
  const [params, setParams] = useSearchParams();
  const days = PERIODS[params.get('days')] ? params.get('days') : '30', own = params.get('own') ? 1 : undefined;
  const set = (key, value) => setParams((p) => { if (value) p.set(key, value); else p.delete(key); return p; }, { replace: true });
  const query = useAdmin('/visitors', { days, own });

  return (
    <>
      <Head name="Visitors">
        <div className="ad-switch" role="group" aria-label="Period">
          {Object.entries(PERIODS).map(([value, label]) => <button key={value} type="button" aria-pressed={days === value} onClick={() => set('days', value)}>{label}</button>)}
        </div>
      </Head>
      <Answer query={query} outline={[118, 340, 300, 300]}>
        {(d) => {
          // While another period loads, these are still the old numbers: name them by what they are.
          const hourly = d.days.length === 24, than = `the ${PERIODS[hourly ? 1 : d.days.length]} before`;
          return <>
            <Stats items={[
              { label: 'Visitors', value: count(d.now.visitors), change: change(d.now.visitors, d.before.visitors, than) },
              { label: 'Visits', value: count(d.now.visits), change: change(d.now.visits, d.before.visits, than) },
              { label: 'Pages opened', value: count(d.now.pages), change: change(d.now.pages, d.before.pages, than) },
              { label: 'Came back', value: count(d.returning), note: d.now.visitors ? `${share(d.returning, d.now.visitors)} of them came on more than one day` : 'nobody yet' },
            ]} />
            <OwnDevices n={d.own} counted={!!own} onChange={(on) => set('own', on ? '1' : null)} />
            <Panel title={hourly ? 'Visitors per hour' : 'Visitors per day'}><VisitChart rows={d.days} hourly={hourly} /></Panel>
            <div className="ad-grid">
              <Panel className="third" title="Where they came from" aside={<span>Visits</span>}><Ranking total={d.now.visits} rows={d.sources.slice(0, 8).map((s) => ({ key: String(s.name), value: s.visits, label: <span>{sourceName(s.name)}</span> }))} /></Panel>
              <Panel className="third" title="Countries" aside={<span>Visitors</span>}><Ranking total={d.now.visitors} rows={d.countries.map((c) => ({ key: String(c.name), value: c.visitors, label: <><i aria-hidden style={{ fontStyle: 'normal' }}>{flagOf(c.name)}</i><span>{countryName(c.name)}</span></> }))} /></Panel>
              <Panel className="third" title="Devices" aside={<span>Visitors</span>}>
                <Ranking total={d.now.visitors} rows={d.devices.map((x) => ({ key: String(x.name), value: x.visitors, label: <span>{deviceName(x.name)}</span> }))} />
                <h3>Browsers</h3>
                <Ranking total={d.now.visitors} rows={d.browsers.slice(0, 5).map((x) => ({ key: String(x.name), value: x.visitors, label: <span>{x.name || 'Unknown'}</span> }))} />
              </Panel>
              <Panel title="Matches opened most" aside={<span>Times opened</span>}><OpenedMatches matches={d.matches} /></Panel>
              <Panel title="Leagues" aside={<span>League and match pages opened</span>}><Ranking rows={d.leagues.map((l) => ({ key: l.name, value: l.opened, to: `/?league=${l.name}`, label: <><LeagueMark code={l.name} size={22} /><span>{leagueOf(l.name)?.name || l.name}</span></> }))} /></Panel>
              <Panel title="Pages" aside={<span>Times opened</span>}><Ranking total={d.now.pages} rows={d.pages.map((p) => ({ key: p.name, value: p.opened, label: <span>{pageName(p.name)}</span> }))} /></Panel>
              <Panel title="Betting slips" aside={<span>Times</span>}><Ranking rows={d.slips.map((s) => ({ key: s.name, value: s.times, label: <span>{EVENTS[s.name] || s.name}</span> }))} empty="Nobody used the slip in this period." /></Panel>
              <People people={d.people} all={!!params.get('all')} onAll={(on) => set('all', on ? '1' : null)} />
              <LookUp />
            </div>
          </>;
        }}
      </Answer>
    </>
  );
}

function OwnDevices({ n, counted, onChange }) {
  return (
    <p className="ad-note">
      {counted ? 'Your own visits are counted here too.' : n === 1 ? "Your own visits from this browser aren't counted." : `Your own visits from the ${n} browsers you used for this admin aren't counted.`}
      <button type="button" className="link-btn" onClick={() => onChange(!counted)}>{counted ? 'Leave them out' : 'Count them'}</button>
    </p>
  );
}

function People({ people, all, onAll }) {
  const { search } = useLocation();
  return (
    <Panel className="all" title="Latest visitors" sub="All of them are anonymous. Open one to see what they looked at.">
      {!people.length && <p className="ad-empty">Nobody has visited in this period.</p>}
      <ul className="ad-rows">
        {(all ? people : people.slice(0, 10)).map((p) => (
          <li key={p.id}>
            <Link to={`/admin/visitors/${p.id}`} state={{ search }} className="ad-row">
              <span className="flag" aria-hidden>{flagOf(p.country)}</span>
              <span className="main">
                <strong><span>{countryName(p.country)}</span></strong>
                <small><span>{deviceName(p.device)}<span className="name-long">, {p.browser || 'unknown browser'}</span>{p.source ? `, from ${p.source}` : ''}</span></small>
              </span>
              <span className="side">{ago(p.last)}<small>{plural(p.visits, 'visit')}, {plural(p.pages, 'page')}</small></span>
              <ChevronRight size={17} color="var(--text-muted)" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {people.length > 10 && <button type="button" className="btn btn-ghost ad-more" onClick={() => onAll(!all)}>{all ? 'Show fewer' : `Show the last ${people.length}`}</button>}
    </Panel>
  );
}
