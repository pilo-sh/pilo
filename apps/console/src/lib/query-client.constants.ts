import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';
import { QUERY_RETRIES, QUERY_STALE_MS } from './api.constants';

// The console's one cache of API reads.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: QUERY_STALE_MS,
      refetchOnWindowFocus: false,
      // A refusal (4xx) is an answer, not a failure to retry.
      retry: (count, error) =>
        !(error instanceof ApiError && error.status >= 400 && error.status < 500) &&
        count < QUERY_RETRIES,
    },
  },
});
