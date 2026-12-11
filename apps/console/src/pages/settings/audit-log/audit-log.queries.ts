import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { get } from '@/lib/api';
import { AUDIT_LOG_API, AUDIT_LOG_KEY, AUDIT_LOG_PAGE_SIZE } from './audit-log.constants';
import { auditQuery } from './audit-log.rules';
import type { AuditLogFilters, AuditLogPage } from './audit-log.types';

// The application's audit log, newest first, a page at a time, filtered on the server.
export function useAuditLog(filters: AuditLogFilters, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: [...AUDIT_LOG_KEY, filters],
    queryFn: ({ pageParam }) =>
      get<AuditLogPage>(AUDIT_LOG_API, {
        ...auditQuery(filters),
        cursor: pageParam,
        limit: AUDIT_LOG_PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.pageInfo.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    enabled,
  });
}
