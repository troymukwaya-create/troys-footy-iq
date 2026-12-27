import React, { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { Answer, Head, Panel } from '../../components/admin/ui.jsx';
import { useAdmin } from '../../hooks/useAdmin.js';
import adminApi, { reasonOf } from '../../api/adminClient.js';
import { ago, clock, count, countryName, dayOf, deviceName, flagOf, plural, stepText, storedText } from '../../lib/adminText.js';

const long = (time) => new Date(time).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** Everything we have about one person: a visitor from the list, or whoever was looked up. */
export default function Visitor() {
  const { id } = useParams();
  const { state, key } = useLocation(); // the period chosen on the list, and what was typed into the box
  return (
    <>
      <Link to={`/admin/visitors${state?.search || ''}`} className="ad-back"><ArrowLeft size={16} aria-hidden />All visitors</Link>
      <Person key={key} who={state?.who || id} />
    </>
  );
}

/** The box for a request. What is typed never becomes part of an address, because addresses end up in logs. */
export function LookUp() {
  const navigate = useNavigate(), { state, search } = useLocation();
  const submit = (e) => {
    e.preventDefault();
    navigate('/admin/visitors/look-up', { state: { search, ...state, who: new FormData(e.currentTarget).get('who') } });
  };
  return (
    <Panel className="all" title="Look someone up" sub="When someone writes to you about their data, paste the random id or the email address from their message. You'll see everything we have and can delete it.">
      <form className="ad-look" onSubmit={submit}>
        <label htmlFor="who">Random id or email address</label>
        <input id="who" name="who" className="field" required autoComplete="off" autoCapitalize="none" spellCheck={false} />
        <button type="submit" className="btn">Look up</button>
      </form>
    </Panel>
  );
}

function Person({ who }) {
  const [deleted, setDeleted] = useState(null);
  if (!deleted) return <Found who={who} onDeleted={setDeleted} />;
  return (
    <>
      <Head name="Deleted" sub={<span role="status">We deleted {storedText(deleted)} for good.{deleted.records > 0 && " If they visit again with the same browser, new visits get the same id. Clearing the browser's data for oddyessa.com first gives them a new one."}</span>} />
      <LookUp />
    </>
  );
}

function Found({ who, onDeleted }) {
  const query = useAdmin('/person', undefined, { who });
  const { data, error } = query, v = data?.visitor;
  if (error?.response?.status === 404) return <><Head name="Nothing found" sub={reasonOf(error)} /><LookUp /></>;
  return (
    <>
      <Head name="Visitor" title={v ? <><span aria-hidden>{flagOf(v.country)}</span>Visitor, {v.country ? countryName(v.country) : 'country unknown'}</> : data?.addresses[0]?.email || 'Visitor'}
        sub={v && `${deviceName(v.device)}, ${v.browser || 'unknown browser'}${v.os ? ` on ${v.os}` : ''}. ${dayOf(v.first) === dayOf(v.last) ? 'Last seen' : `First seen on ${dayOf(v.first)}, last seen`} ${ago(v.last)}.`} />
      <Answer query={query} outline={[290, 220, 180]}>
        {({ id, records, slips, addresses, visits = [] }) => (
          <>
            <Panel title="What we have">
              <dl className="ad-facts">
                <div><dt>Random id</dt><dd>{id ? <code>{id}</code> : 'None'}</dd></div>
                <div><dt>Visits</dt><dd>{records.length ? plural(records[0].total, 'record') : 'None'}</dd></div>
                <div><dt>Shared slips</dt><dd>{slips.length ? count(slips.length) : 'None'}</dd></div>
                <div><dt>Email address</dt><dd>{addresses.length ? addresses.map((a) => <Address key={a.email} {...a} />) : 'None'}</dd></div>
              </dl>
              {records.length > 0 && <Records rows={records} />}
              <Delete who={who} what={{ records: records[0]?.total, slips: slips.length, addresses: addresses.length }} onDeleted={onDeleted} />
            </Panel>
            {slips.map((s) => <Slip key={s.code} title={`Shared slip, ${dayOf(s.at)}`} sub={`Its link has been opened ${plural(s.hits, 'time')}: oddyessa.com/?slip=${s.code}`} legs={s.legs} />)}
            {addresses.flatMap((a) => a.saved).map((s, i) => <Slip key={i} title={`Saved slip "${s.label}", ${dayOf(s.at)}`} legs={s.legs} />)}
            {visits.map(({ source, steps }) => (
              <Panel key={steps[0].at} title={`${long(steps[0].at)}, ${clock(steps[0].at)}`} sub={`${source ? `Came from ${source}. ` : ''}${plural(steps.length, 'step')}.`}>
                <ol className="ad-steps">
                  {steps.map((step, i) => (
                    <li key={i}>
                      <time dateTime={step.at}>{clock(step.at)}</time>
                      {step.event === '$pageview' || step.event === 'prediction_viewed' ? <Link to={step.path}>{stepText(step)}</Link> : <span>{stepText(step)}</span>}
                    </li>
                  ))}
                </ol>
              </Panel>
            ))}
          </>
        )}
      </Answer>
    </>
  );
}

const Address = ({ email, since, source, status, prefs, account, links }) => (
  <p>
    {email}
    {since && <small>Signed up for the daily email on {dayOf(since)} ({[source, status, ...Object.entries(prefs || {}).map(([name, value]) => `${name}: ${value === true ? 'yes' : value}`)].filter(Boolean).join(', ')}).</small>}
    {account && <small>Has an account since {dayOf(account.since)}{account.last && `, last used on ${dayOf(account.last)}`}.</small>}
    {links > 0 && <small>Asked for {plural(links, 'sign-in link')}.</small>}
  </p>
);

const Slip = ({ title, sub, legs }) => (
  <Panel title={title} sub={sub}>
    <ul className="ad-rows">
      {legs.map((leg, i) => <li key={i} className="ad-row"><span className="main"><strong>{leg.matchLabel}</strong><small>{leg.outcome}</small></span><span className="side">{leg.odds && Number(leg.odds).toFixed(2)}</span></li>)}
    </ul>
  </Panel>
);

/** The stored rows, for someone who asks what exactly we keep. */
function Records({ rows }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="ad-raw" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Show every visit record as it is stored</summary>
      {open && rows[0].total > rows.length && <p className="ad-empty">The newest {count(rows.length)} of {count(rows[0].total)}.</p>}
      {open && (
        <div className="ad-scroll" role="region" aria-label="Visit records" tabIndex={0}>
          <table className="data-table">
            <thead><tr>{['Time', 'What', 'Page', 'Came from', 'Country', 'Device', 'Browser', 'System', 'Visit', 'Details'].map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
            <tbody>
              {rows.map((r, i) => <tr key={i}>{[new Date(r.at).toLocaleString('en-GB'), r.event, r.path, r.referrer, r.country, r.device, r.browser, r.os, r.visit, r.props && JSON.stringify(r.props)].map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

/** Asks once more first, because it can't be undone. */
function Delete({ who, what, onDeleted }) {
  const [asking, setAsking] = useState(null); // null: not asked yet, false: kept after all
  const cache = useQueryClient();
  const remove = useMutation({
    mutationFn: async () => (await adminApi.post('/person/delete', { who })).data,
    onSuccess: (deleted) => { cache.removeQueries({ queryKey: ['admin'] }); onDeleted(deleted); },
  });
  if (!asking) return <div className="ad-delete"><button type="button" className="btn btn-ghost" autoFocus={asking === false} onClick={() => setAsking(true)}><Trash2 size={16} aria-hidden />Delete everything</button></div>;
  return (
    <div className="ad-delete" role="group" aria-labelledby="sure">
      <p id="sure">This deletes {storedText(what)} for good.{what.slips > 0 && ' Links to the slips will stop working.'}</p>
      <button type="button" className="btn" disabled={remove.isPending} onClick={() => remove.mutate()}>{remove.isPending ? 'Deleting…' : 'Delete for good'}</button>
      <button type="button" className="btn btn-ghost" autoFocus disabled={remove.isPending} aria-describedby="sure" onClick={() => setAsking(false)}>Keep it</button>
      {remove.isError && <p role="alert">That didn't work. {reasonOf(remove.error)} Look them up again to see what is left.</p>}
    </div>
  );
}
