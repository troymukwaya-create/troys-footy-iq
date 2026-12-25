import React from 'react';
import { Link } from 'react-router-dom';
import { disp } from './fixture/primitives.jsx';
import { pickOutcome, resultOutcome } from './fixture/oddData.js';

const mono = { fontVariantNumeric: 'tabular-nums', fontFamily: 'var(--font-mono)' };
const note = { fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 };

const Moves = ({ moves, most }) => moves.map((m) => (
  <tr key={m.text}>
    <th scope="row">{m.text}</th>
    <td aria-hidden><span className="shift"><span className={m.points > 0 ? 'up' : 'down'} style={{ width: `${(50 * Math.abs(m.points)) / most}%` }} /></span></td>
    <td>{m.points > 0 ? '+' : '−'}{Math.abs(m.points).toFixed(1)}</td>
  </tr>
));

/** The result and the score we go with, and why another score can have the higher percentage. */
export function OurCall({ prob, v }) {
  const [ours, ...others] = prob.topScorelines || [];
  if (!ours) return null;
  const pick = pickOutcome(prob.probabilities);
  const wins = { home: `${v.home} win`, draw: 'draw', away: `${v.away} win` };
  const likelier = others.find((s) => s.probability > ours.probability);
  const [h, a] = (likelier?.score || '0-0').split('-').map(Number);
  const other = resultOutcome({ home: h, away: a });
  return (
    <section className="card" style={{ display: 'flex', alignItems: 'center', gap: 18, padding: 18 }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <h3 style={{ ...disp('clamp(18px, 4.6vw, 23px)', 800), lineHeight: 1.2 }}>
          {v.tooClose ? 'Too close to call' : pick === 'draw' ? 'We say a draw' : `We say ${pick === 'home' ? v.home : v.away} win`}
        </h3>
        <p style={{ ...note, marginTop: 7 }}>
          {v.tooClose
            ? `No result stands out: the likeliest gets ${v.prob[pick]}%. ${ours.score} is the likeliest single score, at ${ours.probability}%.`
            : `${ours.score} is the likeliest ${wins[pick]}, at ${ours.probability}%.${likelier ? ` ${likelier.score} is likelier on its own (${likelier.probability}%), but every ${wins[other]} together gets ${v.prob[other]}%.` : ''}`}
        </p>
      </div>
      <div style={{ ...mono, flexShrink: 0, padding: '13px 16px', borderRadius: 12, background: 'var(--accent-muted)', border: '1px solid rgba(192,57,43,0.4)', fontSize: 'clamp(24px, 7vw, 32px)', fontWeight: 600, lineHeight: 1 }}>
        <span className="sr-only">Our score: </span>{ours.score}
      </div>
    </section>
  );
}

const Level = ({ name, value, strong }) => (
  <tr className={strong ? 'level final' : 'level'}><th scope="row" colSpan={2}>{name}</th><td>{value.toFixed(1)}%</td></tr>
);

/** The number taken apart: the ratings and what moved them, then the bookmakers and what we correct. */
export function Why({ why, home, away, over }) {
  if (!why) return null;
  const { pick, start, moves, own, market, corrections, final } = why;
  const most = Math.max(3, ...[...moves, ...corrections].map((m) => Math.abs(m.points))); // small effects should look small
  return (
    <section className="card" style={{ padding: 18 }}>
      <h3 className="section-title">How we got to {Math.round(final)}% for {{ home: `${home} to win`, draw: 'a draw', away: `${away} to win` }[pick]}</h3>
      <table className="why">
        <thead className="sr-only"><tr><th scope="col">What</th><th scope="col">Size</th><th scope="col">Points</th></tr></thead>
        <tbody>
          {moves.length > 0 && <Level name="The teams' ratings" value={start} />}
          <Moves moves={moves} most={most} />
          <Level name="Our own number" value={own} strong={market == null} />
          {market != null && <Level name="The bookmakers' average" value={market} />}
          <Moves moves={corrections} most={most} />
          {market != null && <Level name="We go with" value={final} strong />}
        </tbody>
      </table>
      <p style={{ ...note, marginTop: 14 }}>
        {market != null ? 'When there are odds, we start from them and correct what they tend to get wrong. We keep reading them until kickoff, because the last odds know the most.'
          : over ? 'We had no bookmaker odds for this match, so our own number stood.'
          : 'There are no bookmaker odds for this match yet. Once they arrive, we start from them and correct what they tend to get wrong.'}
      </p>
    </section>
  );
}

/** Injured and suspended players, from the live feed. The odds take them into account; our own number does not. */
export function Missing({ missing, home, away, odds }) {
  const sides = [[home, missing?.home], [away, missing?.away]].filter(([, players]) => players?.length);
  if (!sides.length) return null;
  return (
    <section className="card" style={{ padding: 18 }}>
      <h3 className="section-title">{missing.final ? 'Missing from this match' : 'Missing or doubtful'}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))', gap: 18 }}>
        {sides.map(([team, players]) => (
          <div key={team}>
            <h4 style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 7 }}>{team}</h4>
            <ul className="reasons">
              {players.map(({ name, why }) => <li key={name}><span style={{ color: 'var(--text-primary)' }}>{name}</span>{why && `, ${why}`}</li>)}
            </ul>
          </div>
        ))}
      </div>
      <p style={{ ...note, marginTop: 14 }}>
        {!missing.final && 'The line-ups come out about an hour before kickoff. In past matches, about one in six of the players listed made the squad after all. '}
        {odds ? 'The odds we start from take absences into account.' : "Our own number does not count absences. Bookmakers' odds do."}
      </p>
    </section>
  );
}

/** What became of our last prediction for each team, and what we changed because of it. */
export function LastTime({ lastTime, home, away }) {
  const rows = [[home, lastTime?.home], [away, lastTime?.away]].filter(([, t]) => t);
  if (!rows.length) return null;
  return (
    <section className="card" style={{ padding: 18 }}>
      <h3 className="section-title">What we took from last time</h3>
      <ul style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {rows.map(([team, { match, chance, kind, title, learned }]) => (
          <li key={team}>
            <Link to={`/?tab=home&match=${match.id}`} className="text-link">
              {match.home} <span style={mono}>{match.score.home}-{match.score.away}</span> {match.away}
            </Link>
            <p style={{ ...note, marginTop: 4 }}>
              We gave {team} {chance}%. {kind === 'waiting' ? 'The shots and chances are not in yet, so we can\'t say why.' : `${title}.`} {learned}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** After the match: bad luck or a bad call, what turned it, and what the engine changed. */
export function Review({ review }) {
  if (!review) return null;
  return (
    <div style={{ padding: '16px 0 2px', margin: '16px 0 14px', borderTop: '1px solid var(--border-default)' }}>
      <h4 style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-tertiary)' }}>Why it went that way</h4>
      <p style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.3, margin: '6px 0 10px' }}>{review.title}</p>
      <ul className="reasons">{review.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
      {review.learned.length > 0 && (
        <>
          <h4 style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-tertiary)', margin: '16px 0 8px' }}>What we changed</h4>
          <ul className="reasons">{review.learned.map((l) => <li key={l.side}>{l.text}</li>)}</ul>
        </>
      )}
    </div>
  );
}
