import React from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Answer, Head, Panel } from '../../components/admin/ui.jsx';
import { useAdmin } from '../../hooks/useAdmin.js';
import { ago, clock, countryName, dayOf, deviceName, flagOf, plural, stepText } from '../../lib/adminText.js';

const long = (time) => new Date(time).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

/** One visitor's way through the site, the latest visit first. */
export default function Visitor() {
  const { id } = useParams();
  const { state } = useLocation(); // the period chosen on the list
  const query = useAdmin(`/visitors/${encodeURIComponent(id)}`);
  const v = query.data?.visitor;
  return (
    <>
      <Link to={`/admin/visitors${state?.search || ''}`} className="ad-back"><ArrowLeft size={16} aria-hidden />All visitors</Link>
      <Head name="Visitor" title={v ? <><span aria-hidden>{flagOf(v.country)}</span>Visitor, {v.country ? countryName(v.country) : 'country unknown'}</> : 'Visitor'}
        sub={v && `${deviceName(v.device)}, ${v.browser || 'unknown browser'}${v.os ? ` on ${v.os}` : ''}. ${dayOf(v.first) === dayOf(v.last) ? 'Last seen' : `First seen on ${dayOf(v.first)}, last seen`} ${ago(v.last)}.`} />
      <Answer query={query} outline={[220, 180]}>
        {({ visits }) => visits.map(({ source, steps }) => (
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
      </Answer>
    </>
  );
}
