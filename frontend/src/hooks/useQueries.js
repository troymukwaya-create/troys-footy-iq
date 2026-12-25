// ─── React Query hooks for all data fetching ───────────────────────
// Centralized data hooks with caching, error handling, and deduplication.
// IMPORTANT: Each hook specifies staleTime, retry, and enabled conditions
// to prevent rendering partial or invalid data.

import { useQuery, useMutation } from '@tanstack/react-query';
import axios from 'axios';

// Normalise like client.js/adminClient: VITE_API_URL may be a bare host or
// already end in /api — both must work (blindly appending broke one form).
const RAW_API = import.meta.env.VITE_API_URL || '/api';
const API_BASE = RAW_API.endsWith('/api') ? RAW_API : `${RAW_API.replace(/\/+$/, '')}/api`;

const api = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
});

// Retry interceptor for network errors
api.interceptors.response.use(
  response => response,
  async error => {
    const config = error.config;
    if (!config._retried && (error.code === 'ERR_NETWORK' || error.response?.status >= 500)) {
      config._retried = true;
      await new Promise(r => setTimeout(r, 2000));
      return api(config);
    }
    return Promise.reject(error);
  }
);

// ─── FIXTURES ───────────────────────────────────────────────────────

// Persist the last good fixtures payload to localStorage so a page reload
// paints instantly from cache (stale-while-revalidate) — even while the
// backend is still waking from a cold start. Fresh data swaps in silently.
// Raise the number whenever the cards change shape: old ones would crash the page.
const FIXTURES_CACHE_KEY = 'oddyessa_fixtures_v3';
function readFixturesCache() {
  try {
    const raw = localStorage.getItem(FIXTURES_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && Array.isArray(parsed.fixtures) && parsed.fixtures.length ? parsed : undefined;
  } catch { return undefined; }
}
function writeFixturesCache(value) {
  try { localStorage.setItem(FIXTURES_CACHE_KEY, JSON.stringify(value)); } catch { /* quota / private mode */ }
}

const MIN = 60 * 1000;
// A minute while a match is on, otherwise until the next kickoff, half an hour at most.
// An open tab must not keep the free database awake.
function nextPoll(fixtures = []) {
  const waits = fixtures
    .filter((f) => f.status !== 'FINISHED')
    .map((f) => new Date(f.date) - Date.now())
    .filter((ms) => ms > -4 * 60 * MIN);
  return Math.max(MIN, Math.min(30 * MIN, ...waits));
}

export function useFixtures() {
  return useQuery({
    queryKey: ['fixtures'],
    queryFn: async () => {
      const { data } = await api.get('/fixtures/all');
      const fixtures = Array.isArray(data) ? data : (data?.fixtures || []);
      const source = data?.source || 'api';
      const result = { fixtures, source };
      if (fixtures.length) writeFixturesCache(result); // only cache real, non-empty data
      return result;
    },
    // Instant paint on reload from last good data; marked stale (updatedAt 0)
    // so it still refetches fresh data in the background immediately.
    initialData: readFixturesCache,
    initialDataUpdatedAt: 0,
    refetchInterval: (query) => Math.max(10 * MIN, nextPoll(query.state.data?.fixtures)),
    staleTime: 5 * MIN,
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10000),
  });
}

export function useLiveMatches(fixtures) {
  return useQuery({
    queryKey: ['live-matches'],
    queryFn: async () => {
      const { data } = await api.get('/fixtures/live');
      return Array.isArray(data) ? data : [];
    },
    refetchInterval: () => nextPoll(fixtures),
    staleTime: 30 * 1000,
    retry: 2,
  });
}

// ─── TEAM SEARCH + TEAM FIXTURES ────────────────────────────────────

// Any club in the leagues we follow.
export function useTeamSearch(query) {
  const q = String(query || '').trim();
  return useQuery({
    queryKey: ['team-search', q],
    queryFn: async () => {
      const { data } = await api.get('/fixtures/search', { params: { q } });
      return Array.isArray(data?.results) ? data.results : [];
    },
    enabled: q.length >= 2,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: 1,
  });
}

// A single team's recent and upcoming matches.
export function useTeamFixtures(teamId) {
  return useQuery({
    queryKey: ['team-fixtures', teamId],
    queryFn: async () => {
      const { data } = await api.get(`/fixtures/team-fixtures/${teamId}`);
      return Array.isArray(data) ? data : [];
    },
    enabled: !!teamId,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

// Basic team info (name, logo, country) for the team page header.
export function useTeamInfo(teamId) {
  return useQuery({
    queryKey: ['team-info', teamId],
    queryFn: async () => {
      const { data } = await api.get(`/fixtures/team/${teamId}`);
      return data && Object.keys(data).length ? data : null;
    },
    enabled: !!teamId,
    staleTime: 60 * 60 * 1000,
    retry: 1,
  });
}

// ─── ANALYSIS ───────────────────────────────────────────────────────

export function useAnalysis(matchId) {
  return useQuery({
    queryKey: ['analysis', matchId],
    queryFn: async () => {
      const { data } = await api.get(`/analysis/${matchId}`);

      // Validate response structure
      if (!data || data.error) {
        throw new Error(data?.message || 'Analysis request failed');
      }

      return data;
    },
    enabled: !!matchId,
    refetchInterval: (query) => nextPoll(query.state.data ? [query.state.data.match] : []),
    staleTime: (query) => {
      // Dynamic staleTime based on data quality
      const quality = query?.state?.data?.dataQuality;
      if (quality === 'COMPLETE' || quality === 'PARTIAL') return 5 * 60 * 1000; // odds and scores move
      return 60 * 1000; // 1 min for insufficient — retry aggressively
    },
    gcTime: 24 * 60 * 60 * 1000,
    retry: 2,
    retryDelay: (attempt) => Math.min(2000 * 2 ** attempt, 15000),
  });
}

// Legacy hook — kept for backward compat with older components
export function useAIAnalysis(matchId, fixture) {
  return useQuery({
    queryKey: ['ai-analysis-legacy', matchId],
    queryFn: async () => {
      const { data } = await api.post(`/ai/analyze/${matchId}`, { fixture }, { timeout: 30000 });
      return data;
    },
    enabled: !!matchId && !!fixture,
    staleTime: 24 * 60 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });
}

// ─── AI CHAT ────────────────────────────────────────────────────────

export function useAIChat() {
  return useMutation({
    mutationFn: async ({ message, context, history }) => {
      const { data } = await api.post('/ai/chat', { message, context, history });
      return data?.reply || 'No response';
    },
  });
}

// ─── BRIEFING ───────────────────────────────────────────────────────

export function useBriefing(fixtures) {
  const hasFixtures = Array.isArray(fixtures) && fixtures.length > 0;

  return useQuery({
    queryKey: ['briefing', hasFixtures ? fixtures.length : 0],
    queryFn: async () => {
      const { data } = await api.post('/ai/briefing', { fixtures: fixtures || [] });
      return data;
    },
    // Only fire when we actually have fixture data
    enabled: hasFixtures,
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });
}

// ─── LEAGUES ────────────────────────────────────────────────────────
// { league, table, next, latest }

export function useLeague(code) {
  return useQuery({
    queryKey: ['league', code],
    queryFn: async () => (await api.get(`/leagues/${code}`)).data,
    enabled: !!code,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

// One match, for links to a match that is not in the main feed.
export function useFixture(id) {
  return useQuery({
    queryKey: ['fixture', id],
    queryFn: async () => (await api.get(`/fixtures/${id}`)).data,
    enabled: !!id,
    staleTime: 60 * 1000,
    retry: (count, error) => error.response?.status !== 404 && count < 1,
  });
}

// ─── PERFORMANCE (the public ledger) ────────────────────────────────
// { overall, open, backtest, factors, worldCup, perLeague, ledger }

export function usePerformance() {
  return useQuery({
    queryKey: ['performance'],
    queryFn: async () => {
      const { data } = await api.get('/performance');
      return data?.data || null;
    },
    staleTime: 30 * MIN,
    retry: 1,
  });
}

// How far ahead of saying 33/33/33 before every match, in percent. That guess has an error of 2/9.
export const betterThanGuess = (brier) => 100 * (1 - Number(brier) * 4.5);

// The latest graded matches.
export function useRecentResults(limit = 12) {
  return useQuery({
    queryKey: ['recent-results', limit],
    queryFn: async () => (await api.get('/results/recent', { params: { limit } })).data?.data || [],
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
}

// ─── STATUS ─────────────────────────────────────────────────────────

export function useStatus() {
  return useQuery({
    queryKey: ['status'],
    queryFn: async () => {
      const { data } = await api.get('/status');
      return data;
    },
    staleTime: 60 * 1000,
    retry: 1,
  });
}

// ─── ODDS (NEW: OUTCOME-GROUPED MARKETS) ─────────────────────────

export function useMarkets(fixtureId) {
  return useQuery({
    queryKey: ['markets', fixtureId],
    queryFn: async () => {
      const { data } = await api.get(`/odds/${fixtureId}/markets`);
      return data?.data || [];
    },
    enabled: !!fixtureId,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: 1,
  });
}

// Legacy hooks — kept for backward compatibility
export function useOdds(fixtureId) {
  return useQuery({
    queryKey: ['odds', fixtureId],
    queryFn: async () => {
      const { data } = await api.get(`/odds/${fixtureId}`);
      return data?.data || null;
    },
    enabled: !!fixtureId,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: 1,
  });
}

export function useValueEdges(fixtureId) {
  return useQuery({
    queryKey: ['value-edges', fixtureId],
    queryFn: async () => {
      const { data } = await api.get(`/odds/${fixtureId}/value`);
      return data?.data || null;
    },
    enabled: !!fixtureId,
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });
}

// ─── DEMO APP BOOT (PARALLEL FETCH) ─────────────────────────────────
// Fetches all critical demo data in parallel for <1s perceived load

export function useAppBootData() {
  return useQuery({
    queryKey: ['app-boot'],
    queryFn: async () => {
      // Parallelize requests! No sequential chaining.
      const [demoStatus, demoDash, demoPreds] = await Promise.all([
        api.get('/demo/status').catch(() => ({ data: { system: { demoMode: true } } })),
        api.get('/demo/dashboard').catch(() => ({ data: { dashboard: null } })),
        api.get('/demo/predictions').catch(() => ({ data: { data: { matches: [] } } }))
      ]);

      return {
        status: demoStatus.data,
        dashboard: demoDash.data.dashboard,
        predictions: demoPreds.data.data?.matches || [],
      };
    },
    staleTime: Infinity,
    gcTime: Infinity,
  });
}

export { api };
