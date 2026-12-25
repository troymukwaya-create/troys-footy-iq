import React, { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { MarketsPanel } from './MarketsPanel.jsx';
import { ShareCallButton } from './ShareCallButton.jsx';
import { MatchStats } from './MatchStats.jsx';
import { OurCall, Why, Missing, LastTime } from './MatchWhy.jsx';
import { MatchVerdict } from './MatchVerdict.jsx';
import FlagBleed from './FlagBleed.jsx';
import { VersusHero, T } from './fixture/primitives.jsx';
import { fixtureView } from './fixture/oddData.js';
import { NO_PREDICTIONS } from '../constants/leagues.js';

const mono = { fontVariantNumeric: 'tabular-nums', fontFamily: 'var(--font-mono)' };
const TABS = [['analysis', 'Prediction'], ['stats', 'Form'], ['h2h', 'Head to head'], ['markets', 'Odds']];
const RISK = { LOW: ['risk-low', 'Low risk'], MEDIUM: ['risk-medium', 'Medium risk'], HIGH: ['risk-high', 'High risk'] };

/** The match page: header, then one tab at a time. */
export function MatchAnalysisPanel({ fixture, analysis, isLoading, isError, onRetry, onBack }) {
  const [tab, setTab] = useState('analysis');
  if (!fixture) return null;

  const { probability: prob, homeStats, awayStats, h2h } = analysis || {};
  // Once loaded, the analysis is the fresher of the two: it is asked for again every minute during play.
  const v = { ...fixtureView({ ...fixture, ...analysis?.match, probability: prob || fixture.probability }), homeForm: homeStats?.form || null, awayForm: awayStats?.form || null };
  const { home, away } = v;
  const homeColor = v.pal.home.bar, awayColor = v.pal.away.bar;
  const p = v.now || v.prob;

  return (
    <article style={{ padding: 'clamp(12px, 4vw, 24px)' }}>
      <div style={{ position: 'sticky', top: 0, zIndex: 20, display: 'flex', alignItems: 'center', gap: 10, padding: '8px 6px', marginBottom: 8, background: '#111216', borderRadius: 12, overflow: 'hidden', isolation: 'isolate' }}>
        <FlagBleed home={home} away={away} homeCrest={v.homeCrest} awayCrest={v.awayCrest} opacity={0.4} />
        {onBack && (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back" style={{ background: 'var(--bg-surface)' }}><ChevronLeft size={18} /></button>
        )}
        <span style={{ fontSize: 13, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1, minWidth: 0 }}>{home} v {away}</span>
        {v.score && <span style={{ ...mono, fontSize: 14, fontWeight: 600, flexShrink: 0 }}>{v.score.home}-{v.score.away}</span>}
        <ShareCallButton fixture={fixture} prob={prob} />
      </div>

      <header className="card" style={{ marginBottom: 16, overflow: 'hidden', isolation: 'isolate' }}>
        <VersusHero v={v} t={{ accent: T.accent, colorMode: 'nation', density: 5 }} h={190} meta codes codeSize={28} disc={30} seam={[60, 40]} discTop={46} />
        <div style={{ padding: '18px clamp(16px, 4vw, 24px) 22px' }}>
          <h1 style={{ fontSize: 'clamp(18px, 4.6vw, 24px)', fontWeight: 800, lineHeight: 1.2, textAlign: 'center', textWrap: 'balance' }}>
            {home} <span style={{ color: 'var(--text-tertiary)', fontWeight: 500, fontSize: '0.8em' }}>v</span> {away}
          </h1>
          <p style={{ textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)', marginTop: 6 }}>{v.when}</p>
          {p && (
            <div style={{ marginTop: 18 }}>
              {v.state !== 'upcoming' && <p style={{ textAlign: 'center', fontSize: 12.5, fontWeight: v.now ? 700 : 400, color: v.now ? 'var(--text-primary)' : 'var(--text-tertiary)', marginBottom: 12 }}>{v.now ? 'Chances now' : 'Our chances at kickoff'}</p>}
              <div style={{ display: 'flex', height: 12, gap: 3 }} aria-hidden>
                {[[p.home, homeColor], [p.draw, '#4B525D'], [p.away, awayColor]].map(([x, c], i) => <div key={i} style={{ flexGrow: x, flexBasis: 0, background: c, borderRadius: 3 }} />)}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto minmax(0,1fr)', gap: 12, marginTop: 10 }}>
                {[[p.home, home, 'left'], [p.draw, 'Draw', 'center'], [p.away, away, 'right']].map(([x, name, align]) => (
                  <div key={align} style={{ textAlign: align, minWidth: 0 }}>
                    <div style={{ ...mono, fontSize: 22, fontWeight: 600, lineHeight: 1.1 }}>{x}%</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
                  </div>
                ))}
              </div>
              {v.now && <p style={{ textAlign: 'center', fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 14 }}>Before kickoff: {home} {v.prob.home}%, draw {v.prob.draw}%, {away} {v.prob.away}%</p>}
            </div>
          )}
        </div>
      </header>

      {isLoading && <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }} aria-busy="true" aria-label="Loading the match">{[44, 150, 210].map((h) => <div key={h} className="skeleton" style={{ height: h }} />)}</div>}

      {isError && !analysis && (
        <div className="card" role="alert" style={{ padding: '32px 20px', textAlign: 'center' }}>
          <p style={{ fontSize: 14, fontWeight: 700, marginBottom: 12 }}>We couldn't load this match</p>
          <button type="button" className="btn btn-ghost" onClick={onRetry}>Try again</button>
        </div>
      )}

      {analysis && (
        <>
          <div role="tablist" aria-label="Match details" className="tabs">
            {TABS.map(([id, name]) => (
              <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls="match-panel" onClick={() => setTab(id)}>{name}</button>
            ))}
          </div>
          <div role="tabpanel" id="match-panel" aria-labelledby={`tab-${tab}`} key={tab} className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {tab === 'analysis' && (prob
              ? <Prediction analysis={analysis} v={v} homeColor={homeColor} awayColor={awayColor} />
              : <><NoPrediction fixture={fixture} analysis={analysis} /><MatchStats stats={analysis.match.stats} live={v.state === 'live'} home={home} away={away} homeColor={homeColor} awayColor={awayColor} /></>)}
            {tab === 'stats' && <FormTab home={home} away={away} homeStats={homeStats} awayStats={awayStats} />}
            {tab === 'h2h' && <Meetings h2h={h2h} home={home} away={away} homeColor={homeColor} awayColor={awayColor} />}
            {tab === 'markets' && <MarketsPanel fixture={fixture} />}
          </div>
        </>
      )}
    </article>
  );
}

function Prediction({ analysis, v, homeColor, awayColor }) {
  const { probability: prob, verdict, ai } = analysis;
  const { home, away } = v;
  const [riskClass, riskName] = RISK[prob.riskLevel] || RISK.HIGH;
  const xg = prob.expectedGoals, live = v.state === 'live';
  return (
    <>
      {verdict && <MatchVerdict verdict={verdict} prob={prob} home={home} away={away} />}
      <MatchStats stats={analysis.match.stats} live={live} home={home} away={away} homeColor={homeColor} awayColor={awayColor} />
      {live && <h2 style={{ fontSize: 15, fontWeight: 700, margin: '10px 2px 0' }}>What we said before kickoff</h2>}
      {!verdict && <OurCall prob={prob} v={v} />}
      <Why why={prob.why} home={home} away={away} over={!!verdict} />
      <Missing missing={analysis.match.stats?.missing} home={home} away={away} odds={!!prob.odds} />
      <LastTime lastTime={analysis.lastTime} home={home} away={away} />
      <Scores list={prob.topScorelines} actual={verdict?.scoreline?.actual} />
      <section className="card" style={{ padding: 18 }}>
        <h3 className="section-title">Goals</h3>
        {xg && (
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 14 }}>
            We expect <b style={{ ...mono, color: 'var(--text-primary)' }}>{xg.home}</b> for {home} and <b style={{ ...mono, color: 'var(--text-primary)' }}>{xg.away}</b> for {away}.
          </p>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
          {[['Over 1.5', prob.overUnder?.over15], ['Over 2.5', prob.overUnder?.over25], ['Over 3.5', prob.overUnder?.over35], ['Both teams score', prob.btts?.yes]]
            .filter(([, x]) => x != null).map(([name, x]) => <ChanceBar key={name} name={name} value={x} />)}
        </div>
      </section>
      {!verdict && !live && ai?.riskReasoning && (
        <section className={riskClass} style={{ borderRadius: 'var(--radius-lg)', padding: '14px 18px' }}>
          <h3 style={{ fontSize: 13.5, fontWeight: 700 }}>{riskName}</h3>
          <p style={{ fontSize: 13, color: 'var(--text-primary)', marginTop: 4 }}>{ai.riskReasoning}</p>
        </section>
      )}
    </>
  );
}

function NoPrediction({ fixture, analysis }) {
  const { decided } = analysis;
  const over = analysis.status === 'FINISHED';
  return (
    <section className="card" style={{ padding: '28px 20px', textAlign: 'center' }}>
      <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>No prediction for this match</h3>
      <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, maxWidth: 440, margin: '0 auto' }}>
        {NO_PREDICTIONS[fixture.league?.code]
          || (over ? 'We had not recorded one before kickoff, and we never add one after the result.' : 'New fixtures get a prediction the next time our data updates.')}
      </p>
      {decided?.advanced && (
        <p style={{ fontSize: 13, marginTop: 12 }}>
          {decided.by === 'PEN'
            ? `${decided.advanced} went through${decided.penalty?.home != null ? ` ${decided.penalty.home}-${decided.penalty.away}` : ''} on penalties.`
            : `${decided.advanced} won it in extra time.`}
        </p>
      )}
    </section>
  );
}

function Scores({ list, actual }) {
  if (!list?.length) return null;
  return (
    <section className="card" style={{ padding: 18 }}>
      <h3 className="section-title">{actual ? 'Likely scores, with the final score marked' : 'Likely scores, ours first'}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 8 }}>
        {list.map((s, i) => {
          const hit = s.score === actual, ours = !actual && i === 0;
          return (
            <div key={s.score} style={{ padding: '10px 4px 9px', textAlign: 'center', borderRadius: 8, background: hit ? 'var(--success-muted)' : `rgba(255,255,255,${(0.025 + Math.min(s.probability / 15, 1) * 0.07).toFixed(3)})`, border: '1px solid ' + (hit ? 'var(--success)' : ours ? 'var(--accent)' : 'transparent') }}>
              <div style={{ ...mono, fontSize: 16, fontWeight: 600 }}>{s.score}</div>
              <div style={{ ...mono, fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 2 }}>{s.probability}%</div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function ChanceBar({ name, value }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '116px 1fr 48px', alignItems: 'center', gap: 12 }}>
      <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{name}</span>
      <div className="prob-bar" aria-hidden><div style={{ width: `${value}%`, height: '100%', borderRadius: 3, background: '#8A94A6' }} /></div>
      <span style={{ ...mono, fontSize: 13, fontWeight: 600, textAlign: 'right' }}>{value}%</span>
    </div>
  );
}

function FormTab({ home, away, homeStats: h, awayStats: a }) {
  if (!h && !a) return <Empty>We have no recent matches for these teams yet.</Empty>;
  // [label, field, whether a lower number is better]
  const rows = [['Won', 'wins'], ['Drawn', 'draws'], ['Lost', 'losses', true], ['Goals scored', 'goalsFor'], ['Goals conceded', 'goalsAgainst', true], ['Scored per match', 'avgGoalsFor'], ['Conceded per match', 'avgGoalsAgainst', true], ['Clean sheets', 'cleanSheets']];
  const style = (mine, theirs, low) => ({ color: 'var(--text-primary)', fontWeight: mine != null && theirs != null && mine !== theirs && (mine > theirs) !== !!low ? 700 : 400 });
  return (
    <section className="card" style={{ padding: '18px 18px 8px' }}>
      <h3 className="section-title">Last {Math.max(h?.played || 0, a?.played || 0)} matches</h3>
      <table className="data-table">
        <thead><tr><th scope="col"><span className="sr-only">Number</span></th><th scope="col">{home}</th><th scope="col">{away}</th></tr></thead>
        <tbody>
          {rows.map(([name, key, low]) => (
            <tr key={key}><th scope="row">{name}</th><td style={style(h?.[key], a?.[key], low)}>{h?.[key] ?? '–'}</td><td style={style(a?.[key], h?.[key], low)}>{a?.[key] ?? '–'}</td></tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Meetings({ h2h, home, away, homeColor, awayColor }) {
  if (!h2h?.totalMatches) return <Empty>These teams have not met in the seasons we have on file.</Empty>;
  const parts = [[h2h.homeWins, `${home} wins`, homeColor], [h2h.draws, 'Draws', '#4B525D'], [h2h.awayWins, `${away} wins`, awayColor]];
  return (
    <section className="card" style={{ padding: 18 }}>
      <h3 className="section-title">Last {h2h.totalMatches === 1 ? 'meeting' : `${h2h.totalMatches} meetings`}</h3>
      <div style={{ display: 'flex', height: 12, gap: 3 }} aria-hidden>
        {parts.filter(([n]) => n).map(([n, name, c]) => <div key={name} style={{ flexGrow: n, flexBasis: 0, background: c, borderRadius: 3 }} />)}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, margin: '10px 0 14px', fontSize: 12.5, color: 'var(--text-secondary)' }}>
        {parts.map(([n, name]) => <span key={name}><b style={{ ...mono, color: 'var(--text-primary)' }}>{n}</b> {name}</span>)}
      </div>
      <ul>
        {h2h.matches.map((m) => (
          <li key={m.date} style={{ display: 'grid', gridTemplateColumns: '78px minmax(0,1fr) auto minmax(0,1fr)', gap: 10, alignItems: 'baseline', padding: '10px 0', borderTop: '1px solid var(--border-default)', fontSize: 13 }}>
            <span style={{ fontSize: 12, color: 'var(--text-tertiary)' }}>{new Date(m.date).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}</span>
            <span style={{ textAlign: 'right', fontWeight: m.winner === m.home ? 700 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.home}</span>
            <span style={{ ...mono, fontWeight: 600 }}>{m.homeGoals}-{m.awayGoals}</span>
            <span style={{ fontWeight: m.winner === m.away ? 700 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.away}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const Empty = ({ children }) => <div className="card" style={{ padding: '32px 20px', textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>{children}</div>;
