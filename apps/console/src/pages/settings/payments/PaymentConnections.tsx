import { Button } from '@shadcnstack/react/components/button';
import { useState } from 'react';
import { BrandMark } from '@/components/patterns/BrandMark';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { DataTable } from '@/components/patterns/DataTable';
import { Section } from '@/components/patterns/Page';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import type { DataColumn } from '@/components/patterns/patterns.types';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { useCan } from '@/lib/roles';
import { CONNECTION_STATUS_TONES } from './payments.constants';
import { billingProviderName, inUse, usageLabel } from './payments.helpers';
import { useRetireConnection } from './payments.queries';
import type { PaymentConnection, RetiredPaymentConnection } from './payments.types';
import { ProviderErrorAlert } from './ProviderErrorAlert';

// The connections that no longer take new payments (ADR-016): disconnected ones still serve their
// customers and retire once nothing uses them; retired ones stay listed for the record. The active
// connection is the card above.
export function PaymentConnections({
  connections,
  onRetired,
}: {
  connections: readonly PaymentConnection[];
  onRetired: (connection: RetiredPaymentConnection) => void;
}) {
  const { t, locale } = useI18n();
  const canRetire = useCan('write');
  const retire = useRetireConnection();
  const [target, setTarget] = useState<PaymentConnection>();
  const previous = connections.filter((connection) => connection.status !== 'ACTIVE');
  if (previous.length === 0) return null;
  const providerName = billingProviderName(previous[0]?.provider);

  const ended = (connection: PaymentConnection) => {
    const disconnected = formatDate(locale, connection.deactivatedAt);
    return connection.retiredAt
      ? t('payments.previous.retiredOn', {
          date: disconnected,
          retired: formatDate(locale, connection.retiredAt),
        })
      : disconnected;
  };

  const columns: DataColumn<PaymentConnection>[] = [
    {
      id: 'account',
      header: t('payments.previous.account'),
      cell: (connection) => (
        <div className="flex items-center gap-3">
          <BrandMark
            id={connection.provider}
            name={billingProviderName(connection.provider)}
            size="sm"
          />
          <div className="flex min-w-0 flex-col gap-0.5">
            {connection.accountName && (
              <span className="font-medium">{connection.accountName}</span>
            )}
            <span className="font-mono text-xs text-foreground-secondary">
              {connection.externalAccountId}
            </span>
          </div>
        </div>
      ),
    },
    {
      id: 'mode',
      header: t('payments.previous.mode'),
      cell: (connection) => t(connection.livemode ? 'payments.live' : 'payments.test'),
    },
    {
      id: 'status',
      header: t('payments.previous.status'),
      cell: (connection) => (
        <StatusBadge tone={CONNECTION_STATUS_TONES[connection.status]}>
          {t(`payments.previous.state.${connection.status}`)}
        </StatusBadge>
      ),
    },
    {
      id: 'usage',
      header: t('payments.previous.usedBy'),
      cell: (connection) =>
        connection.status === 'RETIRED' ? (
          <span className="text-foreground-secondary">—</span>
        ) : inUse(connection.usage) ? (
          <div className="flex flex-col gap-0.5">
            <span>{usageLabel(t, connection.usage)}</span>
            <span className="text-xs text-foreground-secondary">
              {t('payments.previous.retireLater')}
            </span>
          </div>
        ) : (
          <span className="text-foreground-secondary">{t('payments.previous.nothing')}</span>
        ),
    },
    {
      id: 'ended',
      header: t('payments.previous.disconnected'),
      cell: (connection) => <span className="text-foreground-secondary">{ended(connection)}</span>,
    },
    {
      id: 'actions',
      header: <span className="sr-only">{t('payments.previous.actions')}</span>,
      className: 'text-right',
      cell: (connection) =>
        connection.status === 'DISCONNECTED' && canRetire ? (
          <Button
            variant="outline"
            size="sm"
            className="text-destructive hover:text-destructive"
            disabled={inUse(connection.usage)}
            onClick={() => {
              retire.reset();
              setTarget(connection);
            }}
          >
            {t('payments.retire.action')}
          </Button>
        ) : null,
    },
  ];

  const provider = billingProviderName(target?.provider);
  return (
    <Section
      title={t('payments.previous.title')}
      description={t('payments.previous.lead', { provider: providerName })}
    >
      <DataTable
        columns={columns}
        rows={previous}
        rowKey={(connection) => connection.id}
        empty={{ title: '' }}
      />
      {target && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setTarget(undefined)}
          title={t('payments.retire.title', {
            account: target.accountName ?? target.externalAccountId,
          })}
          description={
            <span className="flex flex-col gap-2">
              <span>
                {t(
                  target.webhookSource === 'CREATED'
                    ? 'payments.retire.whatCreated'
                    : 'payments.retire.whatManual',
                  { provider, id: target.externalAccountId },
                )}
              </span>
              <span>{t('payments.retire.undone', { provider })}</span>
            </span>
          }
          confirmLabel={t('payments.retire.submit')}
          destructive
          pending={retire.isPending}
          onConfirm={() =>
            retire.mutate(target.id, {
              onSuccess: (retired) => {
                setTarget(undefined);
                onRetired(retired);
              },
            })
          }
        >
          {retire.error ? <ProviderErrorAlert error={retire.error} provider={provider} /> : null}
        </ConfirmDialog>
      )}
    </Section>
  );
}
