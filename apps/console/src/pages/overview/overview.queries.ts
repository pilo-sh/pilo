import {
  keepPreviousData,
  useIsFetching,
  useQueries,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { analyticsParams } from './overview.rules';
import type { UseQueryResult } from '@tanstack/react-query';
import { useCallback } from 'react';
import { get } from '@/lib/api';
import { HEALTH_API } from '@/lib/api.constants';
import {
  ANALYTICS_PATH,
  ANALYTICS_QUERY_KEY,
  HEALTH_QUERY_KEY,
  OVERVIEW_QUERY_KEY,
  OVERVIEW_READS,
  OVERVIEW_SOURCE_NAMES,
} from './overview.constants';
import type {
  Analytics,
  AnalyticsQuery,
  CheckState,
  InstanceHealth,
  OverviewSources,
} from './overview.types';

async function readSource(name: keyof OverviewSources): Promise<unknown> {
  const { path, pick } = OVERVIEW_READS[name];
  const body = await get<Record<string, unknown>>(path);
  return pick === 'body' ? body : body[pick];
}

// The overview's sources, each its own read. A read the admin's role may not make, or that fails,
// leaves its source absent: its block is not shown. Undefined until every read has answered.
export function useOverviewSources(): OverviewSources | undefined {
  return useQueries({
    queries: OVERVIEW_SOURCE_NAMES.map((name) => ({
      queryKey: [...OVERVIEW_QUERY_KEY, 'source', name],
      queryFn: () => readSource(name),
    })),
    combine: (results) => {
      if (results.some((result) => result.isPending)) return undefined;
      const sources: Record<string, unknown> = {};
      results.forEach((result, index) => {
        if (result.data !== undefined) sources[OVERVIEW_SOURCE_NAMES[index]!] = result.data;
      });
      return sources as OverviewSources;
    },
  });
}

async function answers(path: string): Promise<CheckState> {
  try {
    await get(path);
    return 'operational';
  } catch {
    return 'down';
  }
}

// Liveness for the API, readiness for the database (the API answers 503 when PostgreSQL is
// unreachable). Nothing is assumed: the database is unknown while the API is down.
async function checkHealth(): Promise<InstanceHealth> {
  const api = await answers(HEALTH_API.live);
  const database: CheckState = api === 'operational' ? await answers(HEALTH_API.ready) : 'unknown';
  return { api, database, checkedAt: new Date() };
}

// Asked only where the health line is shown (HealthLine).
export function useInstanceHealth(): InstanceHealth {
  const query = useQuery({ queryKey: HEALTH_QUERY_KEY, queryFn: checkHealth });
  return query.data ?? { api: 'unknown', database: 'unknown', checkedAt: null };
}

// Asks every source and the health again; `refreshing` while any of them is on its way.
export function useOverviewRefresh(): { refresh: () => void; refreshing: boolean } {
  const queryClient = useQueryClient();
  const refreshing = useIsFetching({ queryKey: OVERVIEW_QUERY_KEY }) > 0;
  const refresh = useCallback(() => {
    void queryClient.refetchQueries({ queryKey: OVERVIEW_QUERY_KEY, type: 'active' });
  }, [queryClient]);
  return { refresh, refreshing };
}

// The sales figures over a period or a range of days, against the previous span of the same
// length.
export function useAnalytics(query: AnalyticsQuery): UseQueryResult<Analytics> {
  const params = analyticsParams(query);
  return useQuery({
    queryKey: [...ANALYTICS_QUERY_KEY, params],
    queryFn: () => get<Analytics>(ANALYTICS_PATH, params),
    // A new period keeps the last figures on screen until its own arrive.
    placeholderData: keepPreviousData,
  });
}
