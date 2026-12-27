import { useQuery } from '@tanstack/react-query';
import adminApi from '../api/adminClient.js';

/** One admin address, read again every minute while someone looks at the page. With a `body` it is a question, asked once. */
export function useAdmin(path, params, body) {
  return useQuery({
    queryKey: ['admin', path, params, body],
    queryFn: async () => (await (body ? adminApi.post(path, body) : adminApi.get(path, { params }))).data,
    placeholderData: (old, query) => (query?.queryKey[1] === path ? old : undefined), // another period keeps the old numbers until the new ones are in
    // After half an hour only now and then: a forgotten tab must not use up the free database hours.
    refetchInterval: (query) => !body && (query.state.dataUpdateCount < 30 ? 60_000 : 30 * 60_000),
    refetchOnWindowFocus: true,
    staleTime: 30_000,
    retry: (failures, error) => failures < 1 && !(error.response?.status < 500),
  });
}
