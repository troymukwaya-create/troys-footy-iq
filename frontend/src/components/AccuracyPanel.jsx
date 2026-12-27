import React from 'react';
import { usePerformance, betterThanGuess } from '../hooks/useQueries.js';

const mono = { fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums' };
const count = (n) => Number(n).toLocaleString('en-GB');

function Tile({ value, name }) {
  return (
    <div>
      <div style={{ ...mono, fontSize: 'clamp(24px, 6.4vw, 32px)', fontWeight: 600, lineHeight: 1.1 }}>{value}</div>
      <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 5 }}>{name}</div>
    </div>
  );
}

// Forecasts side by side: how much better each one is than a pure guess. rows: [name, error score, ours]
export function Compare({ rows }) {
  const max = Math.max(...rows.map(([, brier]) => betterThanGuess(brier)), 1);
  return (
    <table className="compare">
      <thead><tr><th scope="col" colSpan={2}>Better than a pure guess</th><th scope="col">Error</th></tr></thead>
      <tbody>
        {rows.map(([name, brier, ours]) => {
          const better = betterThanGuess(brier);
          return (
            <tr key={name} className={ours ? 'ours' : ''}>
              <th scope="row">{name}</th>
              <td><span className="bar" style={{ width: `calc((100% - 64px) * ${Math.max(0, better / max).toFixed(3)})` }} />{better.toFixed(1)}%</td>
              <td>{Number(brier).toFixed(3)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// What the engine looks at, where the odds are off, and the popular beliefs we tested and left out.
const FACTORS = {
  rivalIdle: 'Rival has nothing left to play for', mustWin: 'One win from a place that matters in the table',
  leaky: 'Rival allows more chances than the odds expect', chances: 'Creates more chances than the odds expect',
  form: 'Good results lately', europe: 'Played in Europe in the last four days', afterBreak: 'At home, first match after a break',
};
const ODDS = {
  form: 'Good results lately: the odds make too much of them', afterBreak: 'At home, first match after a break',
  rivalTired: "Rival has had three days' rest at most",
};
const BELIEFS = {
  afterHeavyDefeat: 'Lost the last match by three or more', afterBigWin: 'Won the last match by three or more',
  afterRedCard: 'Had a red card in the last match', bogeyTeam: 'Usually does well against this rival',
  mondayOrFriday: 'Monday or Friday match',
};

function Effects({ title, rows, names, most }) {
  return (
    <tbody>
      <tr className="group"><th scope="colgroup" colSpan={3}>{title}</th></tr>
      {[...rows].filter((r) => names[r.key]).sort((a, b) => Math.abs(b.percent) - Math.abs(a.percent)).map(({ key, percent, z }) => (
        <tr key={key}>
          <th scope="row">{names[key]}</th>
          <td aria-hidden><span className="shift"><span className={`${percent > 0 ? 'up' : 'down'}${Math.abs(z) < 2 ? ' unsure' : ''}`} style={{ width: `${(50 * Math.abs(percent)) / most}%` }} /></span></td>
          <td>{percent > 0 ? '+' : '−'}{Math.abs(percent).toFixed(1)}%</td>
        </tr>
      ))}
    </tbody>
  );
}

const Card = ({ title, sub, wide, children }) => (
  <div className="card" style={{ padding: 'clamp(16px, 4vw, 22px)', gridColumn: wide && '1 / -1' }}>
    <h3 className="section-title" style={{ marginBottom: 4 }}>{title}</h3>
    <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, marginBottom: 18 }}>{sub}</p>
    {children}
  </div>
);

/** How good the predictions are: the live record, the test on past seasons, the World Cup. */
export function AccuracyPanel() {
  const { data, isLoading, isError, refetch } = usePerformance();
  if (isLoading) return <div className="skeleton" style={{ height: 320, borderRadius: 12 }} />;
  if (isError || !data?.backtest) return <p style={{ fontSize: 13, color: 'var(--text-secondary)' }}>We couldn't load the record. <button type="button" className="link-btn" onClick={() => refetch()}>Try again</button></p>;

  const { overall, open = 0, ledger, backtest: test, factors, worldCup: cup } = data;
  const graded = Number(overall?.total_predictions || 0);
  const season = (code) => `20${code.slice(0, 2)}-${code.slice(2)}`;
  const most = Math.max(...[...(factors?.effects || []), ...(factors?.beliefs || [])].map((e) => Math.abs(e.percent)), 1);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 14 }}>
      <Card title="This season, on the record"
        sub={graded === 0 ? `${count(open)} predictions are recorded and waiting for kickoff. This fills up as the matches are played.`
          : graded < 50 ? 'Early days. A few dozen matches still say little about how good we are.'
          : 'Every prediction we recorded before kickoff, graded on the result after 90 minutes.'}>
        <div style={{ display: 'flex', gap: 30, flexWrap: 'wrap', marginBottom: graded ? 20 : 0 }}>
          {graded > 0 && <Tile value={`${Math.round(overall.accuracy)}%`} name="called right" />}
          {graded > 0 && <Tile value={count(graded)} name="graded" />}
          <Tile value={count(open)} name="waiting for kickoff" />
        </div>
        {graded > 0 && (
          <Compare rows={ledger?.pureModel && ledger?.marketOnly
            ? [['Our own number', ledger.pureModel], ['Us, with the odds', ledger.blended, true], ['Bookmakers', ledger.marketOnly]]
            : [['Us', overall.avg_brier, true]]} />
        )}
      </Card>

      <Card title="Tested on past seasons"
        sub={`${count(test.matches)} league matches from ${season(test.seasons[0])} to ${season(test.seasons.at(-1))}, each predicted from earlier matches only. We are level with the bookmakers' average, which is hard to do and not enough to beat them.`}>
        <div style={{ display: 'flex', gap: 30, flexWrap: 'wrap', marginBottom: 20 }}>
          <Tile value={`${Math.round(test.blend.accuracy)}%`} name="called right" />
          <Tile value={`${Math.round(test.scores.exact)}%`} name="exact scores" />
        </div>
        <Compare rows={[['League averages', test.base.brier], ['Our own number', test.own.brier], ['Us, with the odds', test.blend.brier, true], ['Bookmakers', test.market.brier]]} />
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, marginTop: 16 }}>
          The odds in this test were a day or two old. With the last odds before kickoff we got {test.late.accuracy}% right (the bookmakers {test.closing.accuracy}%), so we now keep reading them until kickoff.
        </p>
      </Card>

      {factors && (
        <Card wide title="What moves a match"
          sub={`How many more or fewer goals a team scores than its rating says, over ${count(factors.matches)} league matches since 2013. The second list compares with the bookmakers' odds instead. Grey is too small to tell from chance.`}>
          <table className="why effects">
            <thead className="sr-only"><tr><th scope="col">What</th><th scope="col">Size</th><th scope="col">Goals</th></tr></thead>
            <Effects title="What we look at" rows={factors.effects} names={FACTORS} most={most} />
            <Effects title="What the odds get wrong" rows={factors.corrections} names={ODDS} most={most} />
            <Effects title="What we tested and left out" rows={factors.beliefs} names={BELIEFS} most={most} />
          </table>
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55, marginTop: 16 }}>We also look at short rest, crowded weeks and the time of year. Their effect is small enough to be chance.</p>
        </Card>
      )}

      <div style={{ gridColumn: '1 / -1', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, padding: '2px 4px' }}>
        {cup && <p>At the 2026 World Cup we called {cup.correct} of {cup.matches} matches right. Our error was {cup.brier.toFixed(3)}, the bookmakers' {cup.marketBrier.toFixed(3)}.</p>}
        <p style={{ marginTop: 6 }}>Error is the Brier score: how far the chances we gave were from what happened. 0 is perfect, and a pure guess gets 0.222.</p>
      </div>
    </div>
  );
}
