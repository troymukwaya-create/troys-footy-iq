// The address a visit is counted under: what is on screen, and nothing else from the
// query, which can hold a shared slip. backend/services/siteStats.js reads these back.
export function pageOf({ pathname, search }) {
  if (pathname !== '/') return pathname;
  const q = new URLSearchParams(search);
  if (q.get('match')) return `/?match=${q.get('match')}`;
  if (['leagues', 'ai'].includes(q.get('tab'))) return `/?tab=${q.get('tab')}`;
  const open = ['team', 'league'].find((key) => q.get(key));
  return open ? `/?${open}=${q.get(open)}` : '/';
}
