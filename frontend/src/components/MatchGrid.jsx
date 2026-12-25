import React from 'react';
import { CalendarX } from 'lucide-react';
import { VersusHero, ProbViz, VerdictPill, T, disp } from './fixture/primitives.jsx';
import { fixtureView, matchRead, byDay } from './fixture/oddData.js';
import { scorelineSummary } from '../lib/scoreline.js';

const clip = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };

/** One match as a card. `dated` puts the date on it, for lists with no day headings. */
export function MatchCard({ fixture, onSelect, dated }) {
  const v = fixtureView(fixture);
  if (dated && v.state !== 'live') { v.tag = v.when; v.stage = ''; } // no room for the matchday next to a date
  const settled = v.state === 'settled';
  const { confident, score } = scorelineSummary(fixture.probability);
  return (
    <button type="button" className="home-card match-tile" onClick={() => onSelect?.(fixture)}
      style={{ display: 'flex', flexDirection: 'column', width: '100%', textAlign: 'left', background: T.raised, border: '1px solid ' + T.b2, borderRadius: 14, overflow: 'hidden' }}>
      <VersusHero v={v} t={{ accent: T.accent }} h={124} seam={[58, 42]} disc={22} meta codes codeSize={18} discTop={50} />
      <span style={{ display: 'flex', flexDirection: 'column', gap: 12, width: '100%', padding: '12px 16px 15px' }}>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 7, fontSize: 15, fontWeight: 700, color: T.t1 }}>
          <span style={clip}>{v.home}</span>
          <span style={{ color: T.t3, fontWeight: 500, fontSize: 12.5 }}>v</span>
          <span style={clip}>{v.away}</span>
        </span>
        {v.prob ? (
          <>
            <ProbViz prob={v.prob} colorMode="nation" homeColor={v.pal.home.bar} awayColor={v.pal.away.bar} density={5} score={v.score} state={v.state} names={[v.homeCode, v.awayCode]} />
            {settled
              ? <span><VerdictPill prob={v.prob} score={v.score} small /></span>
              : <span style={{ fontSize: 12.5, lineHeight: 1.45, color: T.t2 }}>{v.state === 'live' ? 'Our chances before kickoff.' : `${matchRead(v)}.${confident ? ` Likeliest score ${score}.` : ''}`}</span>}
          </>
        ) : (
          <span style={{ fontSize: 12.5, color: T.t3 }}>{fixture.league?.code === 'CL' ? 'Fixture only, no prediction' : settled ? 'We had no prediction for this one' : 'Prediction to come'}</span>
        )}
      </span>
    </button>
  );
}

export const Grid = ({ children }) => <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 310px), 1fr))', gap: 14 }}>{children}</div>;

/** Matches as cards under a heading per day, in the order given. */
export function MatchGrid({ fixtures, onSelect }) {
  return byDay(fixtures).map(([day, matches]) => (
    <section key={day} style={{ marginBottom: 28 }}>
      <h2 style={{ ...disp(16, 700), marginBottom: 13 }}>{day}</h2>
      <Grid>{matches.map((f) => <MatchCard key={f.id} fixture={f} onSelect={onSelect} />)}</Grid>
    </section>
  ));
}

export function EmptyState({ title, sub, onRetry }) {
  return (
    <div className="card" style={{ textAlign: 'center', padding: '56px 24px' }}>
      <CalendarX size={30} color="var(--text-tertiary)" strokeWidth={1.5} style={{ margin: '0 auto 14px' }} aria-hidden />
      <p style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>{title}</p>
      {sub && <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{sub}</p>}
      {onRetry && <button type="button" className="btn btn-ghost" style={{ marginTop: 16 }} onClick={onRetry}>Try again</button>}
    </div>
  );
}
