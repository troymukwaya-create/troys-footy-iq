// ─── THE PAPER TRAIL ─────────────────────────────────────────────────
// The intro IS a receipt, printing out of a slot as you scroll: wordmark,
// what we do, one real upcoming prediction, the leagues, the terms, and a stub
// to tear off, which drops you into the app.
//
// Reduced motion: the paper arrives fully printed, the tear is instant.

import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { MatchCard } from '../components/MatchGrid.jsx';
import LeagueMark from '../components/LeagueMark.jsx';
import { api } from '../hooks/useQueries.js';
import { LEAGUES, NO_PREDICTIONS } from '../constants/leagues.js';
import DecryptedText from '../components/reactbits/DecryptedText.jsx';
import LiquidBackground from '../components/LiquidBackground.jsx';

const ease = [0.16, 1, 0.3, 1];
// Each block "prints" as it emerges — a short rise, nothing showy.
const print = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-30px' },
  transition: { duration: 0.35, ease },
};

const MONO = 'var(--font-mono, "IBM Plex Mono", monospace)';

// Our next prediction, from the biggest league playing. null while loading, false when there is none.
function useExhibit() {
  const [match, setMatch] = useState(null);
  useEffect(() => {
    let on = true;
    const rank = (f) => LEAGUES.findIndex((l) => l.code === f.league.code);
    api.get('/fixtures/upcoming')
      .then(({ data }) => data.fixtures.filter((f) => f.probability).sort((a, b) => rank(a) - rank(b))[0] || false)
      .catch(() => false)
      .then((f) => { if (on) setMatch(f); });
    return () => { on = false; };
  }, []);
  return match;
}

const caption = { fontFamily: MONO, fontSize: 12, letterSpacing: '0.18em', color: 'rgba(255,255,255,0.6)', textAlign: 'center', marginBottom: 14 };

function LineItem({ left, right, color }) {
  return (
    <motion.div {...print} style={{ display: 'flex', alignItems: 'baseline', gap: 12, padding: '9px 0', fontFamily: MONO, fontSize: 'clamp(12px,3.4vw,15px)', letterSpacing: '0.04em' }}>
      <span style={{ color: 'rgba(255,255,255,0.6)' }}><DecryptedText text={left} speed={26} /></span>
      <span aria-hidden style={{ flex: 1, borderBottom: '2px dotted rgba(255,255,255,0.14)', transform: 'translateY(-4px)' }} />
      <span style={{ color: color || 'rgba(255,255,255,0.92)', fontWeight: 600, textAlign: 'right' }}><DecryptedText text={right} speed={26} startDelay={140} /></span>
    </motion.div>
  );
}

const Dashed = () => <div style={{ borderTop: '1px dashed rgba(255,255,255,0.16)', margin: '30px 0' }} />;


// Faint printed marginalia — desktop only, so the wide canvas reads as a
// composed page rather than empty space around a narrow receipt.
function Marginalia() {
  const note = (side, text) => (
    <div aria-hidden style={{
      position: 'fixed', top: '50%', [side]: 'clamp(14px,2.5vw,44px)', zIndex: 1,
      transform: `translateY(-50%)${side === 'left' ? ' rotate(180deg)' : ''}`,
      writingMode: 'vertical-rl',
      fontFamily: MONO, fontSize: 12, letterSpacing: '0.34em',
      color: 'rgba(255,255,255,0.30)', whiteSpace: 'nowrap',
    }}>{text}</div>
  );
  return (
    <div className="pt-marginalia">
      <style>{`@media (max-width: 1099px) { .pt-marginalia { display: none; } }`}</style>
      {note('left', 'EVERY PREDICTION ON THE RECORD')}
      {note('right', 'MISSES INCLUDED')}
    </div>
  );
}

export default function HowItWorks() {
  const navigate = useNavigate();
  const reduce = useReducedMotion();
  const exhibit = useExhibit();
  const [tearing, setTearing] = useState(false);

  // Visiting the guide counts as "welcomed" — so a first-timer who lands here
  // and navigates away (or refreshes) is never bounced back to this gate forever.
  useEffect(() => { try { localStorage.setItem('oddyessa_welcomed', '1'); } catch { /* ignore */ } }, []);
  const enter = () => { try { localStorage.setItem('oddyessa_welcomed', '1'); } catch { /* ignore */ } };
  const tear = () => {
    enter();
    if (reduce || tearing) { navigate('/'); return; }
    setTearing(true);
    setTimeout(() => navigate('/'), 520);
  };

  return (
    <div style={{ minHeight: '100dvh', background: '#0B0B0D', color: 'var(--text-primary)', overflowX: 'hidden', fontFamily: "'Archivo', system-ui, sans-serif" }}>
      <LiquidBackground />
      <Marginalia />

      {/* the printer slot — part of the page, scrolls away with the paper */}
      <div aria-hidden style={{ position: 'relative', zIndex: 2, width: 'min(780px, 97vw)', height: 24, margin: '26px auto 0', background: '#050506', borderRadius: 12, border: '1px solid rgba(255,255,255,0.14)', boxShadow: 'inset 0 3px 9px rgba(0,0,0,0.9), 0 14px 30px rgba(0,0,0,0.55)' }}>
        <div style={{ position: 'absolute', left: 22, right: 22, top: 10, height: 4, borderRadius: 2, background: '#000' }} />
      </div>

      {/* ── THE PAPER ── */}
      <motion.div
        animate={tearing ? { y: -40, opacity: 0.92 } : {}}
        transition={{ duration: 0.5, ease }}
        style={{ position: 'relative', zIndex: 1, width: 'min(700px, 93vw)', margin: '-12px auto 0', background: '#14161B', border: '1px solid rgba(255,255,255,0.10)', borderTop: 'none', boxShadow: '0 40px 110px rgba(0,0,0,0.6)', padding: 'clamp(40px,7vw,60px) clamp(22px,6vw,58px) 0' }}
      >
        <div style={{ textAlign: 'center' }}>
          <motion.div {...print}>
            <svg width="58" height="58" viewBox="0 0 100 100" aria-label="Oddyessa" style={{ display: 'block', margin: '0 auto', overflow: 'visible' }}>
              <path className="hiw-logo-ring" pathLength="100" d="M 57.25 22.95 A 28 28 0 1 0 77.05 42.75" fill="none" stroke="#F7F4EE" strokeWidth="9" strokeLinecap="round" />
              <circle className="hiw-logo-dot" cx="69.8" cy="30.2" r="8" fill="#C0392B" />
            </svg>
            <div className="font-display" style={{ fontSize: 'clamp(30px,8vw,40px)', fontWeight: 800, marginTop: 8 }}>
              <span style={{ color: 'var(--accent)' }}>Odd</span>yessa
            </div>
            <div style={{ fontFamily: MONO, fontSize: 13, letterSpacing: '0.14em', color: 'rgba(255,255,255,0.65)', marginTop: 10 }}>
              <span style={{ color: 'var(--accent)' }}>&gt;</span> <DecryptedText text="read the game" speed={42} startDelay={260} /><span className="terminal-cursor" aria-hidden>_</span>
            </div>
          </motion.div>

          <Dashed />

          <motion.h1 {...print} style={{ fontFamily: MONO, fontSize: 'clamp(21px,5.4vw,30px)', fontWeight: 700, lineHeight: 1.28, letterSpacing: '-0.01em', margin: 0 }}>
            <DecryptedText text="Football predictions that " speed={28} startDelay={420} />
            <span style={{ color: 'var(--accent)', whiteSpace: 'nowrap' }}><DecryptedText text="show their work." speed={28} startDelay={780} /></span>
          </motion.h1>
          <motion.p {...print} style={{ fontFamily: MONO, fontSize: 'clamp(12.5px,3.4vw,15px)', lineHeight: 1.7, color: 'rgba(255,255,255,0.72)', maxWidth: 460, margin: '16px auto 0' }}>
            <DecryptedText text="Before every match we work out who should win, the likely score and why, and put it on the record." speed={14} revealEvery={1} startDelay={1100} />
          </motion.p>
        </div>

        <Dashed />

        {exhibit !== false && (
          <>
            <motion.div {...print} style={caption}>EXHIBIT A · OUR NEXT PREDICTION</motion.div>
            <motion.div {...print}>
              {exhibit
                ? <MatchCard fixture={exhibit} dated onSelect={() => navigate(`/?tab=home&match=${exhibit.id}`)} />
                : <div className="skeleton" style={{ height: 268, borderRadius: 14 }} />}
            </motion.div>
            <Dashed />
          </>
        )}

        <motion.div {...print} style={caption}>{LEAGUES.filter((l) => !NO_PREDICTIONS[l.code]).length} LEAGUES, EVERY ROUND</motion.div>
        <motion.ul {...print} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 12 }}>
          {LEAGUES.filter((l) => !NO_PREDICTIONS[l.code]).map((l) => <li key={l.code} title={l.name}><LeagueMark code={l.code} size={46} /><span className="sr-only">{l.name}</span></li>)}
        </motion.ul>

        <Dashed />

        {/* the terms, printed */}
        <LineItem left="EVERY MATCH" right="THE CHANCES AND THE WHY" />
        <LineItem left="EVERY PREDICTION" right="RECORDED BEFORE KICKOFF" />
        <LineItem left="EVERY RESULT" right="GRADED IN PUBLIC" />
        <LineItem left="OUR MISSES" right="PRINTED AND EXPLAINED" color="#EF4444" />

        <Dashed />

        {/* printed fine print */}
        <motion.p {...print} style={{ fontFamily: MONO, fontSize: 11, lineHeight: 1.7, color: 'rgba(255,255,255,0.6)', textAlign: 'center', paddingBottom: 26 }}>
          INFORMATION, NOT BETTING ADVICE · WE DON'T TAKE BETS · 18+ · PLEASE PLAY RESPONSIBLY
          <Link to="/privacy" style={{ display: 'table', margin: '0 auto', padding: 8, textDecoration: 'underline', textUnderlineOffset: 2 }}>PRIVACY</Link>
        </motion.p>

        {/* perforation */}
        <div aria-hidden style={{ position: 'relative', height: 16, margin: '0 -1px' }}>
          <div style={{ position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(circle at 8px 8px, #0B0B0D 7px, transparent 7.5px)', backgroundSize: '30px 16px', backgroundPosition: 'center' }} />
        </div>
      </motion.div>

      {/* ── THE STUB — tear it off to step inside ── */}
      <motion.button
        onClick={tear}
        animate={tearing ? { rotate: 7, y: 110, opacity: 0 } : {}}
        whileHover={reduce ? {} : { rotate: 0.8 }}
        transition={{ duration: 0.5, ease }}
        style={{
          display: 'block', position: 'relative', zIndex: 1, width: 'min(700px, 93vw)', margin: '0 auto 70px', cursor: 'pointer',
          background: '#14161B', color: 'inherit', border: '1px solid rgba(255,255,255,0.10)', borderTop: 'none',
          boxShadow: '0 40px 110px rgba(0,0,0,0.6)', padding: 'clamp(20px,5vw,28px)',
          textAlign: 'center', transformOrigin: '20% 0%', fontFamily: "'Archivo', system-ui, sans-serif",
        }}
        aria-label="Tear the receipt and step inside Oddyessa"
      >
        <span style={{ fontFamily: MONO, fontSize: 12, letterSpacing: '0.26em', color: 'rgba(255,255,255,0.6)', display: 'block' }}>
          ✂ TEAR HERE
        </span>
        <span className="font-display" style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginTop: 12, fontSize: 'clamp(18px,5vw,24px)', fontWeight: 800, color: '#fff' }}>
          See the predictions <ArrowRight size={20} style={{ color: 'var(--accent)' }} />
        </span>
        <span style={{ display: 'block', fontSize: 13, color: 'rgba(255,255,255,0.65)', marginTop: 8 }}>
          Free, no account needed
        </span>
      </motion.button>
    </div>
  );
}
