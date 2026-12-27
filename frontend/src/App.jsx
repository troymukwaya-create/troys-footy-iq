import React, { useEffect, useLayoutEffect, useCallback, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams, useNavigate, useNavigationType, Routes, Route, Navigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useFixtures, useLiveMatches, useFixture, useAnalysis, api as queryApi } from './hooks/useQueries.js';
import { useStore } from './store/useStore.js';
import { track } from './lib/analytics.js';
import { pageOf } from './lib/pageOf.js';
import { loadSlipFromUrl } from './lib/slipCodec.js';

import { TopNav } from './components/TopNav.jsx';
import { LedgerStrip } from './components/LedgerStrip.jsx';
import OrbitMark from './components/OrbitMark.jsx';
import { MobileNav } from './components/MobileNav.jsx';
import LiquidBackground from './components/LiquidBackground.jsx';
import { LeagueSidebar } from './components/LeagueSidebar.jsx';
import { SearchBar } from './components/SearchBar.jsx';
import { FixtureList } from './components/FixtureList.jsx';
import { EmptyState } from './components/MatchGrid.jsx';
import { AnalystDashboard } from './components/AnalystDashboard.jsx';

const TeamPanel = React.lazy(() => import('./components/TeamPanel.jsx').then(m => ({ default: m.TeamPanel })));
import { SkeletonDashboard, SkeletonCard } from './components/ui/SkeletonLoader.jsx';
import { SuggestedSlips } from './components/SuggestedSlips.jsx';
import { ComplianceFooter } from './components/ComplianceFooter.jsx';
import { leagueOf } from './constants/leagues.js';
import { AuthModal } from './components/AuthModal.jsx';
import { SavedSlipsModal } from './components/SavedSlipsModal.jsx';
import { useAuth } from './hooks/useAuth.js';
import { usePullToRefresh } from './hooks/usePullToRefresh.js';
import { useSwipeBack } from './hooks/useSwipeBack.js';
import Spinner from './components/Spinner.jsx';

const MatchAnalysisPanel = React.lazy(() => import('./components/MatchAnalysisPanel.jsx').then(m => ({ default: m.MatchAnalysisPanel })));
const AIInsightsPanel = React.lazy(() => import('./components/AIInsightsPanel.jsx').then(m => ({ default: m.AIInsightsPanel })));
const ParlayBuilderPanel = React.lazy(() => import('./components/ParlayBuilderPanel.jsx').then(m => ({ default: m.ParlayBuilderPanel })));
const AdminDashboard = React.lazy(() => import('./pages/AdminDashboard.jsx'));
const HowItWorks = React.lazy(() => import('./pages/HowItWorks.jsx'));
const Privacy = React.lazy(() => import('./pages/Privacy.jsx'));
const LogoOptions = React.lazy(() => import('./pages/LogoOptions.jsx'));
const AuthVerify = React.lazy(() => import('./pages/AuthVerify.jsx'));

// Branded loader for lazy routes — matches the index.html boot splash so the
// transition is seamless and the screen is never blank.
function Splash() {
  return (
    <div style={{ position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', background: '#070708', gap: 14, zIndex: 9999 }}>
      <OrbitMark size={48} stroke={7} />
      <div className="font-display" style={{ fontSize: 18, fontWeight: 800 }}><span style={{ color: '#C0392B' }}>Odd</span><span style={{ color: '#cfd2da' }}>yessa</span></div>
      <div className="oddyessa-boot-spin" style={{ width: 22, height: 22, border: '2.5px solid rgba(255,255,255,0.12)', borderTopColor: '#C0392B', borderRadius: '50%' }} />
      <style>{`@keyframes oddyessaBootSpin{to{transform:rotate(360deg)}} .oddyessa-boot-spin{animation:oddyessaBootSpin .8s linear infinite}`}</style>
    </div>
  );
}

function MainApp() {
  const { addParlaySelection, clearParlay } = useStore();

  // Validate any stored session on load, which keeps people signed in across visits.
  const initAuth = useAuth(s => s.init);
  useEffect(() => { initAuth(); }, [initAuth]);

  const { data: fixturesData, isLoading: fixturesLoading, isError: fixturesError, refetch: refetchFixtures } = useFixtures();
  const fixtures = useMemo(() => fixturesData?.fixtures || [], [fixturesData]);
  const { data: liveMatches = [] } = useLiveMatches(fixtures);

  // Hover-prefetch: warm the cache before the click
  const queryClient = useQueryClient();
  const prefetchAnalysis = useCallback((fixtureId) => {
    if (!fixtureId) return;
    queryClient.prefetchQuery({
      queryKey: ['analysis', String(fixtureId)],
      queryFn: async () => (await queryApi.get(`/analysis/${fixtureId}`)).data,
      staleTime: 5 * 60 * 1000,
    });
  }, [queryClient]);

  // ─── Mobile tab routing via URL search params ─────────────────
  const [searchParams, setSearchParams] = useSearchParams();
  const mobileTab = ['leagues', 'ai'].find((t) => t === searchParams.get('tab')) ?? 'home';
  const teamParam = searchParams.get('team');
  const matchParam = searchParams.get('match');
  // League filter is URL state (?league=PL) so Back/Forward + swipe can undo it.
  const activeLeague = searchParams.get('league') || 'ALL';

  // ─── Fixture filtering ─────────────────────────────────────────
  const allFixtures = useMemo(() => {
    const liveIds = new Set((liveMatches || []).map(l => l.id));
    return [...(liveMatches || []), ...fixtures.filter(f => !liveIds.has(f.id))];
  }, [fixtures, liveMatches]);

  // The open match lives in the URL (?match=<id>). It comes from the feed, so its score stays
  // current; a match outside the feed (older results, shared links) is fetched on its own.
  const inFeed = matchParam ? allFixtures.find(f => String(f.id) === matchParam) : null;
  const { data: fetchedFixture, isError: matchMissing } = useFixture(matchParam && !inFeed ? matchParam : null);
  const selectedFixture = matchParam ? inFeed || fetchedFixture || null : null;
  const { data: analysis, isLoading: analysisLoading, isError: analysisError, refetch: refetchAnalysis } = useAnalysis(selectedFixture ? matchParam : null);

  // Every view starts at the top. Going back returns to where the visitor was.
  const navigate = useNavigate();
  const navType = useNavigationType();
  const mainRef = useRef(null);
  const scrolls = useRef({});
  const rememberScroll = useCallback(() => {
    scrolls.current[window.location.search] = mainRef.current?.scrollTop || window.scrollY;
  }, []);
  useLayoutEffect(() => {
    const top = navType === 'POP' ? scrolls.current[window.location.search] || 0 : 0;
    mainRef.current?.scrollTo({ top, behavior: 'instant' });
    window.scrollTo({ top, behavior: 'instant' });
  }, [mobileTab, activeLeague, teamParam, matchParam]); // eslint-disable-line react-hooks/exhaustive-deps

  const filteredFixtures = useMemo(() => {
    if (activeLeague === 'ALL') return allFixtures;
    if (activeLeague === 'LIVE') return allFixtures.filter(f => f.status === 'IN_PLAY' || f.status === 'PAUSED');
    if (activeLeague === 'TODAY') {
      const today = new Date().toDateString();
      return allFixtures.filter(f => new Date(f.date).toDateString() === today || f.status === 'IN_PLAY' || f.status === 'PAUSED');
    }
    if (activeLeague === 'TOMORROW') {
      const tom = new Date(); tom.setDate(tom.getDate() + 1);
      return allFixtures.filter(f => new Date(f.date).toDateString() === tom.toDateString());
    }
    return allFixtures.filter(f => f.league?.code === activeLeague);
  }, [allFixtures, activeLeague]);

  // ─── Shared-slip deep links ───────────────────────────────────
  // ?slip=CODE (server short code) or #slip=od1.… (self-contained)
  // restores the sender's exact parlay in the builder. Seeds ONCE per
  // page load; on mobile it switches to the Market tab so the loaded
  // slip is actually on screen.
  const slipSeeded = useRef(false);
  const [slipToast, setSlipToast] = useState(null);
  useEffect(() => {
    if (slipSeeded.current) return;
    const hasSlip = new URLSearchParams(window.location.search).get('slip') || window.location.hash.includes('slip=');
    if (!hasSlip) return;
    slipSeeded.current = true;
    loadSlipFromUrl().then(r => {
      if (!r?.legs?.length) return;
      clearParlay();
      r.legs.forEach(l => addParlaySelection(l));
      const odds = r.legs.reduce((p, l) => p * l.odds, 1);
      track('slip_link_opened', { legs: r.legs.length, source: r.source });
      setSearchParams(prev => ({ ...Object.fromEntries(prev), tab: 'ai' }), { replace: true });
      setSlipToast({ n: r.legs.length, odds });
      setTimeout(() => setSlipToast(null), 5000);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Handlers ─────────────────────────────────────────────────
  const handleSelectFixture = useCallback((fixture) => {
    if (!fixture?.id) return;
    rememberScroll();
    // Matches opened from a team page or the results may not be in the feed.
    if (fixture.homeTeam) queryClient.setQueryData(['fixture', String(fixture.id)], fixture);
    setSearchParams(prev => {
      const n = { tab: 'home', match: String(fixture.id) };
      const team = prev.get('team'); if (team) n.team = team;
      const league = prev.get('league'); if (league) n.league = league;
      return n;
    });
  }, [setSearchParams, queryClient, rememberScroll]);

  const handleDeselectFixture = useCallback(() => {
    // Drop ?match= but keep a team page / league browse open if we came from one.
    setSearchParams(prev => {
      const n = { tab: 'home' };
      const team = prev.get('team'); if (team) n.team = team;
      const league = prev.get('league'); if (league) n.league = league;
      return n;
    });
  }, [setSearchParams]);

  // Search → a team's page (center panel). Clears any open match.
  const handleSelectTeam = useCallback((team) => {
    if (!team?.id) return;
    rememberScroll();
    setSearchParams(prev => { const n = { tab: 'home', team: String(team.id) }; const league = prev.get('league'); if (league) n.league = league; return n; });
  }, [setSearchParams, rememberScroll]);

  const handleCloseTeam = useCallback(() => {
    setSearchParams(prev => { const n = { tab: 'home' }; const league = prev.get('league'); if (league) n.league = league; return n; });
  }, [setSearchParams]);

  // Bottom bar. Home is always the front page; the other tabs keep the league
  // and close the open match, which the browser's Back button brings back.
  const onMobileTab = useCallback((tab) => {
    rememberScroll();
    setSearchParams(prev => {
      const n = tab === 'home' ? {} : Object.fromEntries(prev);
      delete n.match;
      return { ...n, tab };
    });
  }, [setSearchParams, rememberScroll]);

  // Logo → true home: clear match, team, AND the league filter, so the
  // "Good morning" board (which only shows when activeLeague === 'ALL') is
  // always one tap away.
  const handleGoHome = useCallback(() => {
    setSearchParams({ tab: 'home' });
  }, [setSearchParams]);

  // League selection writes the URL (?league=) so it's a real history entry —
  // Back/Forward and the swipe-back gesture undo it like any other navigation.
  const handleSelectLeague = useCallback((league) => {
    const code = league?.code;
    rememberScroll();
    setSearchParams(prev => {
      const n = Object.fromEntries(prev);
      n.tab = 'home';
      delete n.match;
      delete n.team;
      if (!code || code === 'ALL') delete n.league; else n.league = code;
      return n;
    });
  }, [setSearchParams, rememberScroll]);

  // The Back button returns to the previous view when there is one inside the site.
  const goBack = useCallback((fallback) => { if (window.history.state?.idx > 0) navigate(-1); else fallback(); }, [navigate]);

  // Contextual back for the mobile swipe gesture: peel ONE layer at a time
  // (match → team → non-home tab → league filter) and never walk out of the app.
  const handleBack = useCallback(() => {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('match')) { handleDeselectFixture(); return; }
    if (sp.get('team')) { handleCloseTeam(); return; }
    if ((sp.get('tab') || 'home') !== 'home') { setSearchParams(prev => { const n = Object.fromEntries(prev); n.tab = 'home'; return n; }); return; }
    if (sp.get('league')) { handleGoHome(); return; }
  }, [handleDeselectFixture, handleCloseTeam, handleGoHome, setSearchParams]);
  useSwipeBack(handleBack);

  // Pull-to-refresh (mobile) — re-fetch fixtures + live data on a downward pull
  const handleRefresh = useCallback(async () => {
    await queryClient.invalidateQueries();
  }, [queryClient]);
  const ptr = usePullToRefresh(handleRefresh, mainRef);

  // ─── Keyboard shortcuts ───────────────────────────────────────
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape' || !matchParam || document.querySelector('dialog[open]') || document.activeElement?.tagName === 'INPUT') return;
      handleDeselectFixture();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleDeselectFixture, matchParam]);

  // First-visit gate: new visitors pass through the intro once, but never when they
  // followed a link to a match, a league, a club or a shared slip.
  const firstVisit = (() => { try { return !localStorage.getItem('oddyessa_welcomed'); } catch { return false; } })();
  // slipSeeded covers the re-render AFTER the loader consumed the #slip=
  // fragment from the URL — without it the gate fires once the URL is
  // cleaned and yanks the new visitor off their freshly loaded slip.
  const hasSlipLink = !!searchParams.get('slip') || window.location.hash.includes('slip=') || slipSeeded.current;
  if (firstVisit && !matchParam && !teamParam && !searchParams.get('league') && !hasSlipLink) return <Navigate to="/how-it-works" replace />;

  return (
    <div className="flex flex-col app-shell overflow-hidden" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)', fontSize: '14px' }}>
      <LiquidBackground />
      {slipToast && (
        <div role="status" style={{ position: 'fixed', top: 64, left: '50%', transform: 'translateX(-50%)', zIndex: 340, display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px', borderRadius: 999, background: '#0B0B0D', border: '1px solid rgba(192,57,43,0.6)', whiteSpace: 'nowrap', fontSize: 13, fontWeight: 700, color: 'var(--text-primary)', boxShadow: '0 10px 30px rgba(0,0,0,0.45)' }}>
          <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--accent)', flexShrink: 0 }} />
          Slip loaded: {slipToast.n} {slipToast.n > 1 ? 'picks' : 'pick'}, odds {slipToast.odds.toFixed(2)}
        </div>
      )}
      <AuthModal />
      <SavedSlipsModal />
      {/* Our record comes first, on every device and tab.
          Wrapped so it can pin as one header below the Dynamic Island
          on mobile (see .app-header in index.css). */}
      <div className="app-header">
        <LedgerStrip onJumpToReceipts={() => {
          setSearchParams({ tab: 'home' });
          setTimeout(() => document.getElementById('receipts')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
        }} />
        <TopNav onGoHome={handleGoHome} />
      </div>

      <div className="panel-row flex flex-1 overflow-hidden">
        {/* ═══ LEFT SIDEBAR ═══ */}
        <aside className="left-panel flex flex-col h-full" style={{ width: 'clamp(240px, 21vw, 290px)', flexShrink: 0, overflowY: 'auto', background: 'var(--bg-surface)', borderRight: '1px solid var(--border-subtle)', position: 'relative', zIndex: 1 }}>
          <SearchBar onSelectTeam={handleSelectTeam} />

          <LeagueSidebar
            fixtures={fixtures}
            liveMatches={liveMatches}
            activeLeague={activeLeague}
            onSelectLeague={handleSelectLeague}
          />

          <div style={{ padding: '14px 8px' }}>
            {fixturesLoading && (
              <div className="flex flex-col gap-2 p-2">
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
                <SkeletonCard />
              </div>
            )}

            {fixturesError && !fixtures.length && (
              <p style={{ padding: '24px 12px', textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
                We couldn't load the matches. <button type="button" className="link-btn" onClick={() => refetchFixtures()}>Try again</button>
              </p>
            )}

            {(fixtures.length > 0 || (!fixturesLoading && !fixturesError)) && (
              <FixtureList
                fixtures={filteredFixtures}
                selectedId={matchParam}
                onSelect={handleSelectFixture}
                onPrefetch={prefetchAnalysis}
                emptyLabel="No matches here right now"
              />
            )}

          </div>
        </aside>

        {/* ═══ CENTER PANEL ═══ */}
        {/* transparent, so the moving oxblood background shows through */}
        <main ref={mainRef} className="center-panel flex-col flex-1 overflow-y-auto" style={{ background: 'transparent', position: 'relative', zIndex: 1 }}>
          {/* Pull-to-refresh indicator */}
          <div style={{ height: ptr.pull, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', transition: (ptr.pull > 0 && !ptr.refreshing) ? 'none' : 'height 220ms ease' }}>
            {ptr.refreshing
              ? <Spinner size={22} />
              : <span style={{ opacity: Math.min(ptr.pull / 70, 1), display: 'flex', transform: `rotate(${Math.min(ptr.pull * 2.4, 270)}deg)` }}>
                  <OrbitMark size={20} />
                </span>}
          </div>
          <div style={{ width: '100%', maxWidth: 1040, margin: '0 auto' }}>
            {selectedFixture ? (
              <React.Suspense fallback={<SkeletonDashboard />}>
                <MatchAnalysisPanel key={matchParam} fixture={selectedFixture} analysis={analysis} isLoading={analysisLoading} isError={analysisError} onRetry={refetchAnalysis} onBack={() => goBack(handleDeselectFixture)} />
              </React.Suspense>
            ) : matchParam ? (
              matchMissing
                ? <div style={{ padding: 24 }}><EmptyState title="We couldn't find this match" sub="It may have been moved, or it is from a league we don't follow." /></div>
                : <SkeletonDashboard />
            ) : teamParam ? (
              <React.Suspense fallback={<SkeletonDashboard />}>
                <TeamPanel teamId={teamParam} onSelectFixture={handleSelectFixture} onBack={() => goBack(handleCloseTeam)} />
              </React.Suspense>
            ) : fixturesLoading && !leagueOf(activeLeague) ? (
              <SkeletonDashboard />
            ) : (
              <AnalystDashboard fixtures={filteredFixtures} onSelect={handleSelectFixture} onSelectLeague={handleSelectLeague} onSelectTeam={handleSelectTeam} activeLeague={activeLeague} isError={fixturesError} onRetry={fixturesError ? refetchFixtures : undefined} />
            )}
            <ComplianceFooter>
              <Link to="/privacy" style={{ display: 'inline-block', padding: 8, textDecoration: 'underline', textUnderlineOffset: 2 }}>Privacy</Link>
            </ComplianceFooter>
          </div>
        </main>

        {/* ═══ RIGHT PANEL: us against the bookmakers, our favourites, the visitor's slip ═══ */}
        <aside className="right-panel flex flex-col" style={{ width: 'clamp(270px, 23vw, 330px)', flexShrink: 0, background: 'var(--bg-surface)', borderLeft: '1px solid var(--border-subtle)', overflowY: 'auto', position: 'relative', zIndex: 1 }}>
          <React.Suspense fallback={<div className="p-4"><SkeletonCard /></div>}>
            <AIInsightsPanel fixture={selectedFixture} fixtures={filteredFixtures} onSelect={handleSelectFixture} onSelectTeam={handleSelectTeam} />
            {!selectedFixture && <SuggestedSlips fixtures={filteredFixtures} />}
            <ParlayBuilderPanel />
          </React.Suspense>
        </aside>
      </div>

      <MobileNav activeTab={mobileTab} onTabChange={onMobileTab} />

      <style>{`
        @media (min-width: 1024px) {
          .left-panel { display: flex !important; }
          .center-panel { display: flex !important; }
          .right-panel { display: flex !important; }
        }
        @media (max-width: 1023px) {
          .left-panel { display: ${mobileTab === 'leagues' ? 'flex' : 'none'} !important; width: 100% !important; border-right: none !important; padding-bottom: calc(80px + env(safe-area-inset-bottom) + 8px); }
          .center-panel { display: ${mobileTab === 'home' ? 'flex' : 'none'} !important; width: 100% !important; padding-bottom: calc(80px + env(safe-area-inset-bottom) + 8px); }
          .right-panel { display: ${mobileTab === 'ai' ? 'flex' : 'none'} !important; width: 100% !important; border-left: none !important; padding-bottom: calc(80px + env(safe-area-inset-bottom) + 8px); }
        }
      `}</style>
    </div>
  );
}

// ─── ROOT ROUTER ──────────────────────────────────────────────────────
// The public app lives at "/*", the owner's pages at "/admin".
export default function App() {
  // Count every page someone opens. The short wait skips addresses that redirect, like a first visit to "/".
  const page = pageOf(useLocation());
  useEffect(() => {
    if (page.startsWith('/admin')) return undefined;
    const timer = setTimeout(() => track('$pageview'), 500);
    return () => clearTimeout(timer);
  }, [page]);

  return (
    <Routes>
      <Route
        path="/admin/*"
        element={<React.Suspense fallback={<Splash />}><AdminDashboard /></React.Suspense>}
      />
      <Route
        path="/how-it-works"
        element={<React.Suspense fallback={<Splash />}><HowItWorks /></React.Suspense>}
      />
      <Route
        path="/privacy"
        element={<React.Suspense fallback={<Splash />}><Privacy /></React.Suspense>}
      />
      <Route
        path="/logos"
        element={<React.Suspense fallback={<Splash />}><LogoOptions /></React.Suspense>}
      />
      <Route
        path="/auth"
        element={<React.Suspense fallback={<Splash />}><AuthVerify /></React.Suspense>}
      />
      <Route path="*" element={<MainApp />} />
    </Routes>
  );
}
