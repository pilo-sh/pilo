import { Alert, AlertDescription } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import { NativeSelect, NativeSelectOption } from '@shadcnstack/react/components/native-select';
import { CircleCheck, History, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { LoadMore } from '@/components/patterns/ListToolbar';
import { Section } from '@/components/patterns/Page';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { routePath } from '@/app/routes';
import { useI18n } from '@/i18n/i18n';
import { formatDateTime, formatNumber } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { WebhookAttemptPill } from './WebhookAttemptPill';
import {
  WEBHOOK_DELIVERY_STATUSES,
  WEBHOOK_DELIVERY_TONES,
  WEBHOOK_RESEND_DEFAULT_WINDOW,
  WEBHOOK_RESEND_WINDOWS,
} from './webhooks.constants';
import { useResendFailedWebhookDeliveries, useWebhookDeliveries } from './webhooks.queries';
import { resendPeriod } from './webhooks.rules';
import type { WebhookDelivery, WebhookDeliveryFilter, WebhookEndpoint } from './webhooks.types';

// An endpoint's deliveries, newest first, kept 30 days: the event, its status, what the latest
// attempt got and when. A row opens the delivery. Owners and admins send again the failed
// deliveries of a period, for an endpoint that was down.
export function WebhookDeliveriesSection({ endpoint }: { endpoint: WebhookEndpoint }) {
  const { t, locale } = useI18n();
  const writable = useCan('write');
  const [status, setStatus] = useState<WebhookDeliveryFilter>('all');
  const query = useWebhookDeliveries(endpoint.id, status);
  const resend = useResendFailedWebhookDeliveries(endpoint.id);
  const [asking, setAsking] = useState(false);
  const [hours, setHours] = useState<number>(WEBHOOK_RESEND_DEFAULT_WINDOW);
  const [resent, setResent] = useState<number>();
  const rows = query.data?.pages.flatMap((page) => page.items);

  const columns: DataColumn<WebhookDelivery>[] = [
    {
      id: 'event',
      header: t('webhooks.deliveries.columns.event'),
      cell: (one) => <span className="font-mono text-[13px]">{one.eventType}</span>,
    },
    {
      id: 'status',
      header: t('webhooks.deliveries.columns.status'),
      cell: (one) => (
        <StatusBadge tone={WEBHOOK_DELIVERY_TONES[one.status]}>
          {t(`webhooks.deliveries.status.${one.status}`)}
        </StatusBadge>
      ),
    },
    {
      id: 'response',
      header: t('webhooks.deliveries.columns.response'),
      cell: (one) => <WebhookAttemptPill result={one.lastAttempt} />,
    },
    {
      id: 'attempts',
      header: t('webhooks.deliveries.columns.attempts'),
      numeric: true,
      className: 'hidden sm:table-cell',
      cell: (one) => <span className="tabular-nums">{formatNumber(locale, one.attempts)}</span>,
    },
    {
      id: 'created',
      header: t('webhooks.deliveries.columns.created'),
      numeric: true,
      cell: (one) => (
        <span className="whitespace-nowrap text-foreground-secondary tabular-nums">
          {formatDateTime(locale, one.createdAt)}
        </span>
      ),
    },
  ];

  const closeResend = (open: boolean) => {
    if (open) return;
    setAsking(false);
    resend.reset();
  };

  return (
    <Section
      title={t('webhooks.endpoint.deliveries')}
      description={t('webhooks.deliveries.lead')}
      actions={
        <>
          <NativeSelect
            size="sm"
            aria-label={t('webhooks.deliveries.statusFilter')}
            value={status}
            onChange={(event) => setStatus(event.target.value as WebhookDeliveryFilter)}
            className="w-40"
          >
            <NativeSelectOption value="all">
              {t('webhooks.deliveries.status.all')}
            </NativeSelectOption>
            {WEBHOOK_DELIVERY_STATUSES.map((one) => (
              <NativeSelectOption key={one} value={one}>
                {t(`webhooks.deliveries.status.${one}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {writable && (
            <Button
              variant="outline"
              size="sm"
              disabled={!endpoint.enabled}
              title={endpoint.enabled ? undefined : t('webhooks.deliveries.resendOff')}
              onClick={() => {
                setResent(undefined);
                setAsking(true);
              }}
            >
              <RotateCcw aria-hidden="true" />
              {t('webhooks.deliveries.resendFailed')}
            </Button>
          )}
        </>
      }
    >
      {resent !== undefined && (
        <Alert>
          <CircleCheck className="text-success-foreground" aria-hidden="true" />
          <AlertDescription>{t('webhooks.deliveries.resentFailed', resent)}</AlertDescription>
        </Alert>
      )}
      {query.isError ? (
        <ErrorAlert error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(one) => one.id}
          rowHref={(one) => routePath('webhookDelivery', { id: endpoint.id, delivery: one.id })}
          loading={query.isPending}
          empty={{
            icon: History,
            title: t(
              status === 'all'
                ? 'webhooks.deliveries.emptyTitle'
                : 'webhooks.deliveries.emptyFilteredTitle',
            ),
            description: t(
              status === 'all'
                ? 'webhooks.deliveries.emptyLead'
                : 'webhooks.deliveries.emptyFilteredLead',
            ),
          }}
        />
      )}
      <LoadMore
        hasMore={query.hasNextPage}
        loading={query.isFetchingNextPage}
        onLoad={() => void query.fetchNextPage()}
      />

      <ConfirmDialog
        open={asking}
        onOpenChange={closeResend}
        title={t('webhooks.deliveries.resendFailedTitle')}
        description={t('webhooks.deliveries.resendFailedLead')}
        confirmLabel={t('webhooks.deliveries.resendFailedSubmit')}
        pending={resend.isPending}
        error={resend.error}
        onConfirm={() =>
          resend.mutate(resendPeriod(hours), {
            onSuccess: (answer) => {
              setAsking(false);
              setResent(answer.resent);
            },
          })
        }
      >
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          {t('webhooks.deliveries.resendWindow')}
          <NativeSelect value={hours} onChange={(event) => setHours(Number(event.target.value))}>
            {WEBHOOK_RESEND_WINDOWS.map((one) => (
              <NativeSelectOption key={one} value={one}>
                {t(`webhooks.deliveries.windows.h${one}`)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </label>
      </ConfirmDialog>
    </Section>
  );
}
