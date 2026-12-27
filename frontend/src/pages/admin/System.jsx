import React, { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { Answer, Head, Meter, Panel, Problems } from '../../components/admin/ui.jsx';
import { useAdmin } from '../../hooks/useAdmin.js';
import adminApi, { reasonOf } from '../../api/adminClient.js';
import { ago, clock, count, dayOf, partName, plural } from '../../lib/adminText.js';

const list = (names) => names.map(partName).join(', ');

/** Do the automatic updates run, is every part current, and how close are the free limits. */
export default function System() {
  const query = useAdmin('/system');
  const cache = useQueryClient();
  const update = useMutation({
    mutationFn: async () => (await adminApi.post('/update', null, { timeout: 90_000 })).data.done, // it asks three services and can take half a minute
    onSettled: () => cache.invalidateQueries({ queryKey: ['admin'] }),
  });
  return (
    <>
      <Head name="System" sub="The site updates itself every half hour during the day, and every minute while a match is on and someone is watching.">
        <button type="button" className="btn" disabled={update.isPending} onClick={() => update.mutate()}>
          <RefreshCw size={16} aria-hidden className={update.isPending ? 'orbit-spinner' : ''} />{update.isPending ? 'Updating…' : 'Update now'}
        </button>
      </Head>
      <Answer query={query} outline={[300, 300]}>
        {({ problems, runs, parts, quota, database, scoreCalls, paidCalls, wrongPasswords }) => (
          <>
            {!update.isIdle && !update.isPending && <p className="ad-stale" role="status" style={{ background: 'var(--bg-raised)' }}>{update.isError ? `The update failed: ${reasonOf(update.error)}` : outcome(update.data)}</p>}
            <Problems list={problems} />
            <div className="ad-grid">
              <Panel className="most" title="Updates"><Runs runs={runs} /></Panel>
              <Panel className="third" title="Free limits">
                <Meter label="Live service" value={quota ? `${count(quota.of - quota.left)} of ${count(quota.of)}` : 'Not used yet'} part={quota ? 1 - quota.left / quota.of : 0} low={quota?.left < 500}
                  note={quota ? `calls used today, starts again at ${clock(quota.resetAt)}` : 'today'} />
                <Meter label="Database" value={`${count(Math.round(database.bytes / 1e6))} of ${count(database.limit / 1e6)} MB`} part={database.bytes / database.limit} low={database.bytes > 0.8 * database.limit} note="matches, predictions and visits" />
                <p className="ad-empty" style={{ paddingBottom: 0 }}>
                  The site asked football-data.org {plural(scoreCalls.today, 'time')} in the last 24 hours{scoreCalls.failed ? `, and ${count(scoreCalls.failed)} of those failed` : ''}. They allow 10 a minute.
                </p>
              </Panel>
              <Panel className="most" title="What is up to date"><Parts parts={parts} /></Panel>
              <Panel className="third" title="Costs and safety">
                <ul className="ad-rows">
                  <Fact ok={!problems.some((p) => p.kind === 'paid')} title={problems.some((p) => p.kind === 'paid') ? 'A paid service is connected' : 'No paid service is connected'}
                    text={paidCalls.calls ? `${plural(paidCalls.calls, 'paid call')} this month, about $${paidCalls.usd.toFixed(2)}.` : 'No paid calls this month.'} />
                  <Fact ok={wrongPasswords < 10} title={wrongPasswords ? `${plural(wrongPasswords, 'wrong password')} this week` : 'No wrong passwords this week'} text="After 10 in 15 minutes, nobody can log in from that address for a while." />
                </ul>
              </Panel>
            </div>
          </>
        )}
      </Answer>
    </>
  );
}

const Mark = ({ ok }) => (ok ? <CheckCircle2 size={18} color="var(--success)" aria-label="Fine" style={{ flexShrink: 0 }} /> : <AlertTriangle size={18} color="var(--warning)" aria-label="Needs a look" style={{ flexShrink: 0 }} />);
const Fact = ({ ok, title, text }) => <li><div className="ad-row"><Mark ok={ok} /><span style={{ lineHeight: 1.5 }}><strong style={{ fontWeight: 600 }}>{title}</strong><br /><small>{text}</small></span></div></li>;

/** What an update did, in one sentence. */
function outcome({ matches, predicted, graded, ...rest }) {
  const failed = Object.keys(rest).filter((name) => rest[name] === 'failed').concat(matches === 'failed' ? ['matches'] : []);
  if (matches === undefined && predicted === undefined) return 'There was nothing to do: the last update was only minutes ago.';
  return `Done. ${did({ matches, predicted, graded })}${failed.length ? `. Didn't load: ${list(failed)}` : ''}.`;
}
const did = ({ matches, predicted, graded }) => [
  matches > 0 && `${plural(matches, 'match', 'matches')} changed`, predicted > 0 && `${plural(predicted, 'prediction')} updated`, graded > 0 && `${count(graded)} graded`,
].filter(Boolean).join(', ') || 'Nothing had changed';

function Runs({ runs }) {
  const [all, setAll] = useState(false);
  if (!runs.length) return <p className="ad-empty">No update has been recorded yet.</p>;
  return (
    <>
      <ul className="ad-rows">
        {(all ? runs : runs.slice(0, 6)).map((run) => (
          <li key={run.at} className="ad-row">
            <Mark ok={run.ok} />
            <span className="main" style={{ whiteSpace: 'normal' }}><strong style={{ fontWeight: 600, display: 'block' }}>{did(run)}</strong>{!run.ok && <small style={{ display: 'block' }}>Didn't load: {list(run.failed)}</small>}</span>
            <span className="side">{ago(run.at)}<small>{dayOf(run.at)}, {clock(run.at)}, {(run.ms / 1000).toFixed(1)} s</small></span>
          </li>
        ))}
      </ul>
      {runs.length > 6 && <button type="button" className="btn btn-ghost ad-more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show the last ${runs.length}`}</button>}
    </>
  );
}

const GROUPS = [
  ['Scores and fixtures', /^matches$/], ['Season lists', /^season:/], ['League tables', /^table:/], ['Last season, for head to heads', /^past:/],
  ['Club ratings', /^engine:(?!odds)/], ['Odds file', /^engine:odds$/], ['Live service', /^live/],
];

function Parts({ parts }) {
  return (
    <ul className="ad-rows">
      {GROUPS.map(([title, match]) => {
        const group = parts.filter((p) => match.test(p.name)), failing = group.filter((p) => p.error), good = group.filter((p) => !p.error);
        if (!group.length) return null;
        const latest = good.map((p) => p.at).sort().at(-1);
        return (
          <li key={title} className="ad-row">
            <Mark ok={!failing.length} />
            <span className="main"><strong style={{ fontWeight: 600 }}>{title}</strong>
              {failing.map((p) => <small key={p.name} style={{ display: 'block' }}>{partName(p.name)}: {p.error}, since {clock(p.since)}</small>)}
            </span>
            <span className="side">{latest ? ago(latest) : 'not loaded'}{group.length > 1 && <small>{good.length} of {group.length} loaded</small>}</span>
          </li>
        );
      })}
    </ul>
  );
}
