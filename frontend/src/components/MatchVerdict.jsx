import React from 'react';
import { CheckCircle2, XCircle, CircleDot, AlertCircle } from 'lucide-react';
import { Review } from './MatchWhy.jsx';

// ─── OUR PREDICTION, GRADED ─────────────────────────────────────────
// The prediction as it stood at kickoff, next to what happened. It is graded
// by the chance we gave the actual result. Red is only for results we rated
// unlikely: a 57% favourite that draws, when we had the draw at 24%, is just
// "not called".

const mono = { fontVariantNumeric: 'tabular-nums', fontFamily: 'var(--font-mono, ui-monospace)' };

const TONE = { green: 'var(--success)', steel: '#8A94A6', amber: '#D99A2B', red: 'var(--danger)', gold: '#C9A227' };
const TONE_BG = {
  green: 'var(--success-muted)', steel: 'rgba(138,148,166,0.12)', amber: 'rgba(217,154,43,0.12)',
  red: 'var(--danger-muted)', gold: 'rgba(201,162,39,0.12)',
};
const TONE_BORDER = {
  green: 'rgba(34,197,94,0.28)', steel: 'rgba(138,148,166,0.30)', amber: 'rgba(217,154,43,0.30)',
  red: 'rgba(239,68,68,0.28)', gold: 'rgba(201,162,39,0.30)',
};
const TIER = {
  ON_READ: { label: 'Called', tone: 'green', Icon: CheckCircle2, headline: 'Called it' },
  IN_RANGE: { label: 'Not called', tone: 'steel', Icon: CircleDot, headline: 'Not called' },
  AGAINST: { label: 'Not called', tone: 'amber', Icon: AlertCircle, headline: 'Not called' },
  MISSED: { label: 'Missed', tone: 'red', Icon: XCircle, headline: 'We missed this one' },
};

// Fallback mirror of backend/engine/grading.js — used only if the verdict
// hasn't shipped a graded outcome yet. KEEP THRESHOLDS IN SYNC.
function localGrade(probObj, actual) {
  const norm = (v) => { const n = Number(v) || 0; return n > 1 ? n / 100 : n; };
  const p = { HOME: norm(probObj?.home), DRAW: norm(probObj?.draw), AWAY: norm(probObj?.away) };
  if (!['HOME', 'DRAW', 'AWAY'].includes(actual)) return { tier: 'IN_RANGE', pActual: null };
  const top = p.HOME >= p.DRAW && p.HOME >= p.AWAY ? 'HOME' : p.DRAW >= p.AWAY ? 'DRAW' : 'AWAY';
  const pa = p[actual];
  const tier = actual === top ? 'ON_READ' : pa >= 0.22 ? 'IN_RANGE' : pa >= 0.13 ? 'AGAINST' : 'MISSED';
  return { tier, pActual: pa };
}

function GradeChip({ tone, Icon, children }) {
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', gap: 6,
      fontSize: 11.5, fontWeight: 700, color: TONE[tone],
      padding: '4px 10px', borderRadius: 99, background: TONE_BG[tone],
    }}>
      {Icon && <Icon size={13} />}
      {children}
    </span>
  );
}

const TONE_ICON = { green: CheckCircle2, gold: CheckCircle2, red: XCircle, steel: CircleDot, amber: AlertCircle };
function HitChip({ hit, tone, children }) {
  const t = tone || (hit ? 'green' : 'red');
  return <GradeChip tone={t} Icon={TONE_ICON[t] || (hit ? CheckCircle2 : XCircle)}>{children}</GradeChip>;
}

export function MatchVerdict({ verdict, prob, home, away }) {
  if (!verdict) return null;

  const pickName = verdict.predictedOutcome === 'HOME' ? `${home} win`
    : verdict.predictedOutcome === 'AWAY' ? `${away} win` : 'Draw';
  const actualName = verdict.actualOutcome === 'HOME' ? `${home} won`
    : verdict.actualOutcome === 'AWAY' ? `${away} won` : 'Draw';

  const sl = verdict.scoreline;
  const lockedTime = verdict.lockedAt
    ? new Date(verdict.lockedAt).toLocaleString('en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : null;

  // Graded outcome (backend) with a local fallback so the receipt is honest
  // even before the API redeploys.
  const og = verdict.outcomeGrade || localGrade(prob?.probabilities, verdict.actualOutcome);
  const t = TIER[og?.tier] || (verdict.outcomeCorrect ? TIER.ON_READ : TIER.MISSED);
  const tone = t.tone;
  const tColor = TONE[tone];
  const pActualPct = og?.pActual != null ? Math.round(og.pActual * 100) : null;
  const blurb = verdict.gradeBlurb
    || (og?.tier && og.tier !== 'ON_READ' && pActualPct != null
      ? `We gave the actual result a ${pActualPct}% chance.`
      : null);
  const headline = verdict.assessment?.headline || t.headline;

  // Knockout decider (AET/pens) — DISPLAY ONLY. The grade above is the
  // 90-minute result (1X2 market convention); this just tells the reader who
  // actually went through so the receipt never looks blind to what they watched.
  const decided = verdict.decided || null;
  const deciderText = decided?.advanced
    ? (decided.by === 'PEN'
        ? `${decided.advanced} went through${decided.penalty?.home != null ? ` ${decided.penalty.home}–${decided.penalty.away}` : ''} on penalties`
        : `${decided.advanced} won it ${decided.finalScore?.home}–${decided.finalScore?.away} in extra time`)
    : null;

  return (
    <div className="card" style={{ padding: 18, border: `1px solid ${TONE_BORDER[tone]}` }}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <h3 className="section-title">Our prediction, graded</h3>
        {lockedTime && <span style={{ fontSize: 11.5, color: 'var(--text-tertiary)' }}>Last updated {lockedTime}, before kickoff</span>}
      </div>

      {/* Verdict headline */}
      <div style={{ fontSize: 17, fontWeight: 800, color: tColor, marginBottom: blurb ? 6 : 14 }}>
        {headline}
      </div>
      {blurb && (
        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: 14 }}>
          {blurb}
        </div>
      )}

      {/* Said vs happened */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
        <div style={{ padding: '12px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-subtle)' }}>
          <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 6 }}>We said</div>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-primary)' }}>
            {pickName} <span style={mono}>{Math.round(verdict.predictedProb)}%</span>
          </div>
          {sl?.predicted && (
            <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 4 }}>
              Our score <strong style={{ ...mono, color: 'var(--text-primary)' }}>{sl.predicted}</strong> ({sl.predictedProb}%)
            </div>
          )}
        </div>
        <div style={{ padding: '12px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--border-subtle)' }}>
          <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginBottom: 6 }}>What happened</div>
          <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-primary)' }}>
            {actualName} <span style={mono}>{sl?.actual || ''}</span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text-tertiary)', marginTop: 4 }}>After 90 minutes</div>
          {deciderText && (
            <div style={{ fontSize: 11.5, fontWeight: 700, color: TONE.gold, marginTop: 5 }}>
              {deciderText}
            </div>
          )}
        </div>
      </div>

      {/* Every call, settled */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
        <GradeChip tone={tone} Icon={t.Icon}>
          {t.label}: {pickName}
        </GradeChip>
        {sl && (
          <HitChip hit={!!sl.exact} tone={sl.exact ? 'gold' : 'steel'}>
            {sl.exact ? `Exact score: ${sl.predicted}`
              : sl.rankInTop ? `${sl.actual} was number ${sl.rankInTop} on our list of scores`
              : `Score: we said ${sl.predicted}, it finished ${sl.actual}`}
          </HitChip>
        )}
        {(verdict.marketCalls || []).map((c, i) => (
          <HitChip key={i} hit={c.hit}>{c.label} ({Math.round(c.prob)}%)</HitChip>
        ))}
      </div>

      <Review review={verdict.review} />

      {/* Brier — the score we keep on ourselves */}
      {verdict.brier != null && (
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, padding: '10px 12px', borderRadius: 10, background: 'var(--accent-muted)', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)' }}>Error score</span>
          <span style={{ ...mono, fontSize: 16, fontWeight: 700, color: 'var(--text-primary)' }}>{Number(verdict.brier).toFixed(3)}</span>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            0 is perfect, 0.222 is a pure guess.{verdict.inLedger ? ' It counts in our track record.' : ''}
          </span>
        </div>
      )}

      <p style={{ fontSize: 12, color: 'var(--text-tertiary)', lineHeight: 1.55, marginTop: 12 }}>
        This is the prediction as it stood at kickoff. We never edit one afterwards, and misses stay on the record.
      </p>
    </div>
  );
}

export default MatchVerdict;
