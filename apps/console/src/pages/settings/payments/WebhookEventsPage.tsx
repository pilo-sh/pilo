import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { FilterTabs } from '@shadcnstack/react/components/filter-tabs';
import { CircleAlert } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { formatDateTime, formatNumber } from '@/lib/format';
import { PaymentsLayout } from './PaymentsLayout';
import {
  WEBHOOK_EVENT_FILTERS,
  WEBHOOK_EVENT_TONES,
  WEBHOOK_EVENTS_PAGE,
  WEBHOOK_STATUS_PARAM,
} from './payments.constants';
import { useWebhookEvents } from './payments.queries';
import type { WebhookEvent, WebhookEventFilter, WebhookEventStatus } from './payments.types';

// The payments webhooks tab: the provider's 100 most recent events, all or of one status (the
// address keeps the filter). Failed ones are retried automatically. Event contents are not kept
// and nothing is replayed from here.
export function WebhookEventsPage() {
  const { t, locale } = useI18n();
  const [params, setParams] = useSearchParams();
  const asked = params.get(WEBHOOK_STATUS_PARAM);
  const filter: WebhookEventFilter = WEBHOOK_EVENT_FILTERS.find((one) => one === asked) ?? 'ALL';
  const status = filter === 'ALL' ? undefined : (filter as WebhookEventStatus);
  const events = useWebhookEvents(status);
  const failed = useWebhookEvents('FAILED').data?.length ?? 0;
  const failedCount = failed >= WEBHOOK_EVENTS_PAGE ? `${failed}+` : String(failed);

  const choose = (next: WebhookEventFilter) =>
    setParams(next === 'ALL' ? {} : { [WEBHOOK_STATUS_PARAM]: next }, { replace: true });

  const columns: DataColumn<WebhookEvent>[] = [
    {
      id: 'received',
      header: t('payments.webhooks.received'),
      className: 'whitespace-nowrap text-foreground-secondary',
      cell: (event) => (
        <time dateTime={event.receivedAt}>{formatDateTime(locale, event.receivedAt)}</time>
      ),
    },
    {
      id: 'event',
      header: t('payments.webhooks.event'),
      cell: (event) => (
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate font-medium">{event.type}</span>
          <span className="truncate font-mono text-xs text-foreground-secondary">
            {event.externalEventId}
          </span>
        </div>
      ),
    },
    {
      id: 'status',
      header: t('payments.webhooks.status'),
      cell: (event) => (
        <StatusBadge tone={WEBHOOK_EVENT_TONES[event.status]}>
          {t(`payments.webhooks.state.${event.status}`)}
        </StatusBadge>
      ),
    },
    {
      id: 'attempts',
      header: t('payments.webhooks.attempts'),
      numeric: true,
      cell: (event) => formatNumber(locale, event.attempts),
    },
    {
      id: 'error',
      header: t('payments.webhooks.lastError'),
      className: 'max-w-72',
      cell: (event) => (
        <span
          className="block truncate text-foreground-secondary"
          title={event.lastError ?? undefined}
        >
          {event.lastError ?? '—'}
        </span>
      ),
    },
  ];

  return (
    <PaymentsLayout>
      {failed > 0 && (
        <Alert variant="destructive">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>
            {t('payments.webhooks.failedTitle', failed, { count: failedCount })}
          </AlertTitle>
          <AlertDescription>{t('payments.webhooks.failedLead')}</AlertDescription>
        </Alert>
      )}
      <div>
        <FilterTabs
          label={t('payments.webhooks.filter')}
          value={filter}
          onValueChange={choose}
          options={WEBHOOK_EVENT_FILTERS.map((id) => ({
            id,
            label: t(`payments.webhooks.statuses.${id}`),
            count: id === 'FAILED' && failed > 0 ? failed : undefined,
          }))}
        />
      </div>
      {events.isError ? (
        <ErrorAlert error={events.error} onRetry={() => void events.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={events.data}
          loading={events.isPending}
          rowKey={(event) => event.id}
          empty={{
            title: t(
              filter === 'ALL' ? 'payments.webhooks.empty' : 'payments.webhooks.emptyFilter',
            ),
            description: t('payments.webhooks.emptyLead'),
          }}
        />
      )}
      <p className="-mt-3 text-[13px] text-foreground-secondary">{t('payments.webhooks.note')}</p>
    </PaymentsLayout>
  );
}
