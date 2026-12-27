// ─── SHARED PARTS OF THE ADMIN PAGES ────────────────────────────────
// Styles: admin.css. Words: lib/adminText.js.

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { reasonOf } from '../../api/adminClient.js';
import { clock, count, dayOf, plural, problemText, share, ticks } from '../../lib/adminText.js';

/** The top of a page, and its name in the browser's tab. */
export function Head({ name, title = name, sub, children }) {
  useEffect(() => {
    const before = document.title;
    document.title = `${name} · Oddyessa admin`;
    return () => { document.title = before; };
  }, [name]);
  return (
    <header className="ad-head">
      <div>
        <h1>{title}</h1>
        {sub && <p>{sub}</p>}
      </div>
      {children}
    </header>
  );
}

/** What was loaded. Before that its outline, or what went wrong. `outline`: heights of the blocks to come. */
export function Answer({ query, outline = [110, 320, 260], children }) {
  const { data, isError, error, refetch, dataUpdatedAt, isPlaceholderData } = query;
  const again = <button type="button" className="link-btn" onClick={() => refetch()}>Try again</button>;
  if (!data && isError) {
    return (
      <div className="card ad-failed" role="alert">
        <h2>We couldn't load this page</h2>
        <p>{reasonOf(error)}</p>
        <button type="button" className="btn btn-ghost" onClick={() => refetch()}>Try again</button>
      </div>
    );
  }
  if (!data) return <div className="ad-stack" aria-busy="true" aria-label="Loading">{outline.map((height, i) => <div key={i} className="skeleton" style={{ height, borderRadius: 12 }} />)}</div>;
  return (
    <div className="ad-stack" style={{ opacity: isPlaceholderData ? 0.5 : 1 }}>
      {isError && <p className="ad-stale" role="status">These numbers are from {clock(dataUpdatedAt)}. We couldn't refresh them: {reasonOf(error)} {again}</p>}
      {children(data)}
    </div>
  );
}

export function Panel({ title, sub, aside, className = '', children }) {
  return (
    <section className={`card ad-panel ${className}`}>
      <div className="ad-panel-head"><h2>{title}</h2>{aside}</div>
      {sub && <p className="sub">{sub}</p>}
      {children}
    </section>
  );
}

export function Problems({ list }) {
  if (!list.length) return null;
  return (
    <ul className="card ad-problems" aria-label="Needs a look">
      {list.map((problem) => {
        const { title, text } = problemText(problem);
        return <li key={problem.kind}><AlertTriangle size={18} aria-hidden /><div><strong>{title}</strong><p>{text}</p></div></li>;
      })}
    </ul>
  );
}

/** Big numbers in a row. items: [{ label, value, change: { up, text }, or note }] */
export function Stats({ items }) {
  return (
    <dl className="card ad-stats">
      {items.map(({ label, value, change, note }) => {
        const Icon = change?.up ? ArrowUpRight : ArrowDownRight;
        return (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="n">{value}</dd>
            <dd className="note">{change && change.up !== null && <Icon size={15} color={change.up ? 'var(--success)' : 'var(--danger)'} aria-hidden />}<span>{change ? change.text : note}</span></dd>
          </div>
        );
      })}
    </dl>
  );
}

/** A list with the biggest first. rows: [{ key, label, value, to }]; `total` adds each one's share. */
export function Ranking({ rows, total, empty = 'Nothing in this period.' }) {
  if (!rows.length) return <p className="ad-empty">{empty}</p>;
  const most = Math.max(...rows.map((r) => r.value));
  return (
    <ol className="ad-rank">
      {rows.map(({ key, label, value, to }) => {
        const Row = to ? Link : 'div';
        return (
          <li key={key}>
            <Row to={to}>
              <span className="fill" style={{ width: `${(100 * value) / most}%` }} />
              <span className="name">{label}</span>
              <span className="n">{count(value)}</span>
              {total > 0 && <span className="share">{share(value, total)}</span>}
            </Row>
          </li>
        );
      })}
    </ol>
  );
}

const long = (at, hourly) => (hourly ? `${dayOf(at)}, ${clock(at)}` : new Date(at).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }));

/** Visitors per day or per hour. Pointing at a bar, or the arrow keys, shows its numbers; the table has them all. */
export function VisitChart({ rows, hourly = false }) {
  const [at, setAt] = useState(null);
  const n = rows.length, last = n - 1, most = Math.max(...rows.map((r) => r.visitors));
  if (!most) return <p className="ad-empty">Nobody has visited in this period.</p>;

  const marks = ticks(most), top = marks.at(-1), every = n <= 7 ? 1 : Math.ceil(n / 5);
  const short = (row, i) => (i === last ? (hourly ? 'Now' : 'Today') : hourly ? clock(row.at) : n <= 7 ? new Date(row.at).toLocaleDateString('en-GB', { weekday: 'short' }) : dayOf(row.at));
  const point = (e) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    setAt(Math.min(last, Math.max(0, Math.floor(((e.clientX - left) / width) * n))));
  };
  const keys = (e) => {
    const to = { ArrowLeft: (at ?? n) - 1, ArrowRight: (at ?? -1) + 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setAt(Math.min(last, Math.max(0, to)));
  };
  const day = at === null ? null : rows[at], x = at === null ? 0 : ((at + 0.5) / n) * 100;

  return (
    <div className="ad-chart">
      <div className="plot" role="group" tabIndex={0} aria-label={`Visitors per ${hourly ? 'hour' : 'day'}. Use the arrow keys to read them one by one.`}
        onPointerMove={point} onPointerDown={point} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setAt(null); }} onKeyDown={keys} onBlur={() => setAt(null)}>
        {marks.map((mark) => <span key={mark} className="mark" style={{ bottom: `${(100 * mark) / top}%` }} aria-hidden><i>{count(mark)}</i></span>)}
        <div className="bars" aria-hidden>
          {rows.map((row, i) => <span key={row.at} className={at !== null && i !== at ? 'dim' : ''}><i style={{ height: `${(100 * row.visitors) / top}%` }} /></span>)}
        </div>
        {/* moves its own width along with the bar, so it never leaves the chart */}
        <div className="tip" role="status" hidden={!day} style={{ left: `${x}%`, transform: `translateX(-${x}%)` }}>
          {day && <><strong>{long(day.at, hourly)}{at === last && !hourly ? ', so far' : ''}</strong>{plural(day.visitors, 'visitor')}, {plural(day.visits, 'visit')}, {plural(day.pages, 'page')}</>}
        </div>
      </div>
      <div className="axis" aria-hidden>
        {rows.map((row, i) => ((last - i) % every === 0 ? <span key={row.at} style={i === last ? { right: 0 } : { left: `${((i + 0.5) / n) * 100}%`, transform: 'translateX(-50%)' }}>{short(row, i)}</span> : null))}
      </div>
      <details>
        <summary>Show as a table</summary>
        <div className="scroll">
          <table className="data-table">
            <thead><tr><th scope="col">{hourly ? 'Hour' : 'Day'}</th><th scope="col">Visitors</th><th scope="col">Visits</th><th scope="col">Pages</th></tr></thead>
            <tbody>{[...rows].reverse().map((row) => <tr key={row.at}><th scope="row">{long(row.at, hourly)}</th><td>{count(row.visitors)}</td><td>{count(row.visits)}</td><td>{count(row.pages)}</td></tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/** How much of a limit is used. `part` from 0 to 1. */
export function Meter({ label, value, part, note, low }) {
  return (
    <div className="ad-meter">
      <div><span>{label}</span><strong>{value}</strong></div>
      <span className="track"><span style={{ width: `${Math.min(100, Math.max(part > 0 ? 1 : 0, 100 * part))}%`, background: low ? 'var(--warning)' : undefined }} /></span>
      <p>{note}</p>
    </div>
  );
}
