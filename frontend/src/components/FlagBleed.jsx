// ─── FLAG AND BADGE BLEED ───────────────────────────────────────────
// Cinematic tile background: each team's REAL flag or club badge bleeds
// into the other across the card — like ink dispersing in water — instead
// of flat colour gradients. FotMob-adjacent, but darker and moodier to
// stay on-brand with the terminal aesthetic.
//
// Technique: two absolutely-positioned layers, each mask-faded
// through the centre so they cross-dissolve where they meet; a slight
// blur + desaturation makes them read as atmosphere, not image; a dark
// veil on top guarantees text contrast. Renders nothing when a team has
// neither a badge nor a known flag.
//
// Render inside a container with position:relative + overflow:hidden +
// isolation:isolate. The layer uses zIndex:-1, which (inside an isolated
// stacking context) paints ABOVE the card's own background but BELOW all
// in-flow content — so text, bars and buttons need no z-index changes.

import { flagUrl } from '../constants/nationFlags.js';

/**
 * @param {string} home / away - team names
 * @param {string} homeCrest / awayCrest - badge URLs, used instead of the flags
 * @param {number} opacity - overall strength: ~0.55 bold (insight cards),
 *                           ~0.30 subtle (sidebar fixture rows)
 */
export default function FlagBleed({ home, away, homeCrest, awayCrest, opacity = 0.55 }) {
  const homeImg = homeCrest || flagUrl(home);
  const awayImg = awayCrest || flagUrl(away);
  if (!homeImg || !awayImg) return null;

  const layer = {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: '68%',
    backgroundSize: 'cover',
    backgroundPosition: 'center',
    // Light blur only — the flag should be recognisable at a glance, just
    // soft enough not to read as a sticker. Slight scale hides soft edges.
    // Brightness + saturation lifted so the flag reads vivid, not behind a
    // smoke film; blur eased to 3px so the colours stay clean.
    // Badges get more: their lettering would fight the text on top.
    filter: `blur(${homeCrest ? 12 : 3}px) saturate(1.3) brightness(1.28) contrast(1.04)`,
    transform: 'scale(1.15)',
    pointerEvents: 'none',
  };

  // The two masks overlap through the middle of the card — that overlap is
  // the "bleed": both flags semi-present, dissolving into each other.
  // The fade runs at a slight diagonal so the meeting line feels organic,
  // not a straight vertical seam.
  const maskHome =
    'linear-gradient(99deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0.9) 28%, rgba(0,0,0,0.35) 62%, rgba(0,0,0,0) 96%)';
  const maskAway =
    'linear-gradient(279deg, rgba(0,0,0,1) 0%, rgba(0,0,0,0.9) 28%, rgba(0,0,0,0.35) 62%, rgba(0,0,0,0) 96%)';

  return (
    <div aria-hidden style={{ position: 'absolute', inset: 0, zIndex: -1, opacity, overflow: 'hidden', borderRadius: 'inherit', transition: 'opacity 350ms ease' }}>
      <div
        style={{
          ...layer,
          left: '-4%',
          backgroundImage: `url("${homeImg}")`,
          WebkitMaskImage: maskHome,
          maskImage: maskHome,
        }}
      />
      <div
        style={{
          ...layer,
          right: '-4%',
          backgroundImage: `url("${awayImg}")`,
          WebkitMaskImage: maskAway,
          maskImage: maskAway,
        }}
      />
      {/* Dark veil: keeps the terminal-dark brand + guarantees legibility.
          Heavier at the bottom where probabilities and insights live, but the
          top is now nearly clear so the flag colours come through bright. */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'linear-gradient(180deg, rgba(11,11,13,0.08) 0%, rgba(11,11,13,0.26) 55%, rgba(11,11,13,0.56) 100%)',
        }}
      />
    </div>
  );
}
