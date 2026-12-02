import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Button } from '@shadcnstack/react/components/button';
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@shadcnstack/react/components/card';
import { CopyButton } from '@shadcnstack/react/components/copy-button';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';
import { routePath } from '@/app/routes';
import { BrandMark } from '@/components/patterns/BrandMark';
import { ConfirmDialog } from '@/components/patterns/ConfirmDialog';
import { FactList } from '@/components/patterns/FormRow';
import { QueryState } from '@/components/patterns/QueryState';
import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { ConnectSheet } from './ConnectSheet';
import { PaymentConnections } from './PaymentConnections';
import { PaymentsLayout } from './PaymentsLayout';
import { BILLING_PROVIDER_NAMES } from './payments.constants';
import { billingProviderName, paymentWebhookUrl } from './payments.helpers';
import {
  useBillingProvider,
  useDisconnectProvider,
  usePaymentConnections,
} from './payments.queries';
import type { BillingProvider, RetiredPaymentConnection } from './payments.types';
import { ProviderErrorAlert } from './ProviderErrorAlert';

function connectHref(provider: string): string {
  return `${routePath('paymentConnect')}?provider=${encodeURIComponent(provider)}`;
}

// The payments provider tab. Connected: the account, its mode and webhook endpoint, with
// « Disconnect » and « Replace key ». Otherwise each provider Platform ships with « Connect ». The
// connect route opens its sheet over the tab (`?provider=` names it).
export function PaymentProviderPage({ sheet }: { sheet?: 'connect' }) {
  const { t, te } = useI18n();
  const canWrite = useCan('write');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const provider = useBillingProvider();
  const connections = usePaymentConnections();
  // A retirement whose endpoint is left at the provider: the admin deletes it by hand.
  const [left, setLeft] = useState<RetiredPaymentConnection>();
  const [announced, setAnnounced] = useState('');

  const leave = () => void navigate(routePath('paymentSettings'));
  if (sheet === 'connect' && !canWrite)
    return <Navigate to={routePath('paymentSettings')} replace />;
  const requested =
    params.get('provider') ??
    provider.data?.provider ??
    Object.keys(BILLING_PROVIDER_NAMES)[0] ??
    '';
  if (sheet === 'connect' && !(requested in BILLING_PROVIDER_NAMES)) {
    return <Navigate to={routePath('paymentSettings')} replace />;
  }

  // What connecting does, in the provider's own words when the console has them.
  const connectLead = (name: string) => {
    const own = `payments.providers.${name}.connectLead`;
    return t(te(own) ? own : 'payments.providers.default.connectLead', {
      provider: billingProviderName(name),
    });
  };

  const retired = (connection: RetiredPaymentConnection) => {
    setLeft(connection.webhookEndpointLeft ? connection : undefined);
    setAnnounced(t('payments.retire.done'));
  };

  return (
    <PaymentsLayout>
      <p className="sr-only" role="status">
        {announced}
      </p>
      {left && (
        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle className="flex items-start justify-between gap-4">
            <span>
              {t('payments.retire.leftTitle', {
                account: left.accountName ?? left.externalAccountId,
                provider: billingProviderName(left.provider),
              })}
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="-my-1.5 shrink-0"
              onClick={() => setLeft(undefined)}
            >
              {t('payments.retire.dismiss')}
            </Button>
          </AlertTitle>
          <AlertDescription className="flex flex-col items-start gap-2">
            <p>{t('payments.retire.leftLead', { provider: billingProviderName(left.provider) })}</p>
            <span className="flex max-w-full items-center gap-1 rounded-control border border-border bg-card py-0.5 pr-0.5 pl-2">
              <code className="min-w-0 font-mono text-xs break-all text-foreground">
                {paymentWebhookUrl(left.webhookPath)}
              </code>
              <CopyButton
                value={paymentWebhookUrl(left.webhookPath)}
                label={t('payments.copy')}
                copiedLabel={t('payments.copied')}
                variant="ghost"
                size="sm"
              />
            </span>
          </AlertDescription>
        </Alert>
      )}
      <QueryState query={provider}>
        {(current) => (
          <>
            {current.configured && current.provider ? (
              <ConnectedCard current={current} provider={current.provider} />
            ) : (
              Object.keys(BILLING_PROVIDER_NAMES).map((name) => (
                <Card key={name}>
                  <CardHeader>
                    <div className="flex items-center gap-3">
                      <ProviderIcon provider={name} />
                      <div className="flex flex-col gap-1">
                        <CardTitle>{billingProviderName(name)}</CardTitle>
                        <CardDescription>{t('payments.notConnected')}</CardDescription>
                      </div>
                    </div>
                    {canWrite && (
                      <CardAction>
                        <Button asChild>
                          <Link to={connectHref(name)}>
                            {t('payments.connect', { provider: billingProviderName(name) })}
                          </Link>
                        </Button>
                      </CardAction>
                    )}
                  </CardHeader>
                  <CardContent className="border-t border-border pt-4 text-sm text-foreground-secondary">
                    {connectLead(name)}
                  </CardContent>
                </Card>
              ))
            )}
            {connections.data && (
              <PaymentConnections connections={connections.data} onRetired={retired} />
            )}
            {sheet === 'connect' && (
              <ConnectSheet provider={requested} replacing={current.configured} onClose={leave} />
            )}
          </>
        )}
      </QueryState>
    </PaymentsLayout>
  );
}

// The provider's logo, beside its name in the card's header.
function ProviderIcon({ provider }: { provider: string }) {
  return <BrandMark id={provider} name={billingProviderName(provider)} size="lg" />;
}

// The active connection: its account, mode, webhook endpoint and stored key.
function ConnectedCard({ current, provider }: { current: BillingProvider; provider: string }) {
  const { t } = useI18n();
  const canWrite = useCan('write');
  const disconnect = useDisconnectProvider();
  const [disconnecting, setDisconnecting] = useState(false);
  const name = billingProviderName(provider);
  const webhookUrl = current.webhookPath ? paymentWebhookUrl(current.webhookPath) : '';

  const facts = [
    ...(current.externalAccountId
      ? [
          {
            label: t('payments.account', { provider: name }),
            value: (
              <span className="flex flex-wrap items-baseline gap-x-2">
                {current.accountName && <span>{current.accountName}</span>}
                <span className="font-mono text-xs">{current.externalAccountId}</span>
              </span>
            ),
          },
        ]
      : []),
    ...(current.livemode !== null
      ? [
          {
            label: t('payments.mode'),
            value: (
              <StatusBadge tone={current.livemode ? 'success' : 'warning'}>
                {t(current.livemode ? 'payments.live' : 'payments.test')}
              </StatusBadge>
            ),
          },
        ]
      : []),
    ...(current.webhookSource
      ? [
          {
            label: t('payments.webhookEndpoint'),
            value: t(`payments.webhookSources.${current.webhookSource}`, { provider: name }),
          },
        ]
      : []),
    // An endpoint made by hand must point here; a created one is shown to check it.
    ...(webhookUrl
      ? [
          {
            label: t('payments.webhook'),
            value: (
              <span className="flex items-center gap-2">
                <span className="min-w-0 flex-1 font-mono text-xs break-all">{webhookUrl}</span>
                <CopyButton
                  value={webhookUrl}
                  label={t('payments.copy')}
                  copiedLabel={t('payments.copied')}
                  variant="ghost"
                  size="sm"
                />
              </span>
            ),
          },
        ]
      : []),
    {
      label: t('payments.secrets', { provider: name }),
      value: <span className="text-foreground-secondary">{t('payments.secretsStored')}</span>,
    },
  ];

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center gap-3">
            <ProviderIcon provider={provider} />
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>{name}</CardTitle>
                <StatusBadge tone="success">{t('payments.connected')}</StatusBadge>
              </div>
              {current.mode && (
                <CardDescription>
                  {t(`payments.modes.${current.mode}`, { provider: name })}
                </CardDescription>
              )}
            </div>
          </div>
          {canWrite && (
            <CardAction className="flex gap-2">
              <Button
                variant="ghost"
                className="text-destructive hover:text-destructive"
                onClick={() => {
                  disconnect.reset();
                  setDisconnecting(true);
                }}
              >
                {t('payments.disconnect.action')}
              </Button>
              <Button asChild variant="outline">
                <Link to={connectHref(provider)}>{t('payments.replace')}</Link>
              </Button>
            </CardAction>
          )}
        </CardHeader>
        <CardContent className="border-t border-border pt-5">
          <FactList items={facts} />
        </CardContent>
      </Card>
      <p className="-mt-3 text-[13px] text-foreground-secondary">
        {t('payments.replaceNote', { provider: name })}
      </p>
      <ConfirmDialog
        open={disconnecting}
        onOpenChange={setDisconnecting}
        title={t('payments.disconnect.title', { provider: name })}
        description={
          <span className="flex flex-col gap-2">
            <span>{t('payments.disconnect.stops', { provider: name })}</span>
            <span>{t('payments.disconnect.keeps', { provider: name })}</span>
          </span>
        }
        confirmLabel={t('payments.disconnect.submit')}
        destructive
        pending={disconnect.isPending}
        onConfirm={() => disconnect.mutate(undefined, { onSuccess: () => setDisconnecting(false) })}
      >
        {disconnect.error ? <ProviderErrorAlert error={disconnect.error} provider={name} /> : null}
      </ConfirmDialog>
    </>
  );
}
