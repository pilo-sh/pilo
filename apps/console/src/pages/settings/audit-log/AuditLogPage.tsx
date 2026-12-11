import { Button } from '@shadcnstack/react/components/button';
import { Input } from '@shadcnstack/react/components/input';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { useState } from 'react';
import { Navigate } from 'react-router';
import { routePath } from '@/app/routes';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Page } from '@/components/patterns/Page';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { useAdminKeys } from '../admin-keys/admin-keys.queries';
import { useAdmins } from '../admins/admins.queries';
import { AuditEventSheet } from './AuditEventSheet';
import { useManagesInstance } from '@/mode/mode';
import { AUDIT_LOG_ADMIN_EVENTS, AUDIT_LOG_EVENTS, NO_AUDIT_FILTERS } from './audit-log.constants';
import { useAuditLog } from './audit-log.queries';
import { validRange } from './audit-log.rules';
import type { AuditEvent, AuditLogFilters } from './audit-log.types';

// The application's security audit log (ADR-024 § 8), newest first: every admin operation, the
// refusals for a missing scope included, with who acted (an admin in the console, or an admin key
// and the admin who created it). Filtered by who, which event and which days; owners and admins
// only. Events from before admin keys existed name no application and are not listed.
export function AuditLogPage() {
  const { t, locale } = useI18n();
  const writable = useCan('write');
  const [filters, setFilters] = useState<AuditLogFilters>(NO_AUDIT_FILTERS);
  const [open, setOpen] = useState<AuditEvent>();
  const valid = validRange(filters);
  const log = useAuditLog(filters, writable && valid);
  const admins = useAdmins();
  const keys = useAdminKeys();
  // The events offered as a filter; any other name an event carries still shows as it is.
  const known = useManagesInstance()
    ? [...AUDIT_LOG_EVENTS, ...AUDIT_LOG_ADMIN_EVENTS]
    : AUDIT_LOG_EVENTS;

  if (!writable) return <Navigate to={routePath('admins')} replace />;

  const set = (patch: Partial<AuditLogFilters>) =>
    setFilters((current) => ({ ...current, ...patch }));
  const when = (at: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' }).format(
      new Date(at),
    );
  const adminName = (id: string | undefined) => {
    const admin = admins.data?.find((one) => one.id === id);
    return admin ? admin.name || admin.email : id;
  };
  // Who acted, by name when the console knows them.
  const actorOf = (event: AuditEvent): string => {
    const actor = event.actor;
    if (!actor) return '—';
    if (actor.credential === 'admin_session') return adminName(actor.subject) ?? '—';
    if (actor.credential === 'admin_key') {
      const key = keys.data?.find((one) => one.id === actor.tokenId);
      return t('auditLog.byKey', {
        key: key?.name ?? actor.actor ?? actor.tokenId ?? '—',
        admin: adminName(actor.subject) ?? '—',
      });
    }
    return t(`auditLog.credentials.${actor.credential}`);
  };
  const events = log.data?.pages.flatMap((page) => page.items);

  const columns: DataColumn<AuditEvent>[] = [
    {
      id: 'when',
      header: t('auditLog.columns.when'),
      className: 'w-44',
      cell: (event) => <span className="text-sm whitespace-nowrap">{when(event.occurredAt)}</span>,
    },
    {
      id: 'action',
      header: t('auditLog.columns.action'),
      cell: (event) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate font-mono text-xs">{event.action}</span>
          <span className="text-xs text-foreground-secondary">{event.event}</span>
        </div>
      ),
    },
    {
      id: 'actor',
      header: t('auditLog.columns.actor'),
      className: 'hidden md:table-cell',
      cell: (event) => <span className="text-sm">{actorOf(event)}</span>,
    },
    {
      id: 'result',
      header: t('auditLog.columns.result'),
      className: 'w-32',
      cell: (event) => (
        <StatusBadge tone={event.result === 'success' ? 'success' : 'danger'}>
          {`${t(`auditLog.results.${event.result}`)} · ${event.status}`}
        </StatusBadge>
      ),
    },
  ];

  return (
    <Page title={t('auditLog.title')} description={t('auditLog.lead')}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-xs font-medium">
          {t('auditLog.filters.actor')}
          <NativeSelect
            value={filters.actor}
            onChange={(event) => set({ actor: event.target.value })}
          >
            <NativeSelectOption value="">{t('auditLog.filters.anyone')}</NativeSelectOption>
            {(admins.data ?? []).map((admin) => (
              <NativeSelectOption key={admin.id} value={admin.id}>
                {admin.name || admin.email}
              </NativeSelectOption>
            ))}
            {(keys.data ?? []).map((key) => (
              <NativeSelectOption key={key.id} value={key.id}>
                {t('auditLog.filters.key', { name: key.name })}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium">
          {t('auditLog.filters.event')}
          <NativeSelect
            value={filters.event}
            onChange={(event) => set({ event: event.target.value })}
          >
            <NativeSelectOption value="">{t('auditLog.filters.anyEvent')}</NativeSelectOption>
            {known.map((one) => (
              <NativeSelectOption key={one} value={one}>
                {one}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium">
          {t('auditLog.filters.from')}
          <Input
            type="date"
            lang={locale}
            value={filters.from}
            max={filters.to || undefined}
            onChange={(event) => set({ from: event.target.value })}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium">
          {t('auditLog.filters.to')}
          <Input
            type="date"
            lang={locale}
            value={filters.to}
            min={filters.from || undefined}
            onChange={(event) => set({ to: event.target.value })}
          />
        </label>
        {(filters.actor || filters.event || filters.from || filters.to) && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setFilters(NO_AUDIT_FILTERS)}
          >
            {t('patterns.clear')}
          </Button>
        )}
      </div>
      {!valid ? (
        <p className="text-sm text-destructive">{t('auditLog.filters.range')}</p>
      ) : log.isError ? (
        <ErrorAlert error={log.error} onRetry={() => void log.refetch()} />
      ) : (
        <>
          <DataTable
            columns={columns}
            rows={events}
            rowKey={(event) => event.id}
            onRowClick={setOpen}
            loading={log.isPending}
            empty={{ title: t('auditLog.emptyTitle'), description: t('auditLog.emptyLead') }}
          />
          {log.hasNextPage && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              disabled={log.isFetchingNextPage}
              onClick={() => void log.fetchNextPage()}
            >
              {log.isFetchingNextPage ? t('patterns.loading') : t('patterns.loadMore')}
            </Button>
          )}
        </>
      )}
      <AuditEventSheet
        event={open}
        actor={open ? actorOf(open) : ''}
        when={open ? when(open.occurredAt) : ''}
        onClose={() => setOpen(undefined)}
      />
    </Page>
  );
}
