import { Alert, AlertDescription, AlertTitle } from '@shadcnstack/react/components/alert';
import { Skeleton } from '@shadcnstack/react/components/skeleton';
import { Switch } from '@shadcnstack/react/components/switch';
import { TriangleAlert } from 'lucide-react';
import { ErrorAlert } from '@/components/patterns/ErrorAlert';
import { Section } from '@/components/patterns/Page';
import { useI18n } from '@/i18n/i18n';
import { useCan } from '@/lib/roles';
import { useUpdateWebhookSettings, useWebhookSettings } from './webhooks.queries';

// The instance's webhook settings: whether endpoints may point to private addresses, for a
// developer testing on localhost (ADR-018 § 4). Off by default; on, the page says so in amber.
// A read-only admin sees the setting without changing it. It is whoever runs the instance who
// decides what its worker may reach: the section belongs to self-hosted mode (WebhooksPage).
export function WebhookSettingsSection() {
  const { t } = useI18n();
  const writable = useCan('write');
  const settings = useWebhookSettings();
  const update = useUpdateWebhookSettings();
  const on = settings.data?.allowPrivateAddresses ?? false;

  return (
    <Section title={t('webhooks.settings.title')}>
      {settings.isError ? (
        <ErrorAlert error={settings.error} onRetry={() => void settings.refetch()} />
      ) : settings.isPending ? (
        <Skeleton className="h-16 w-full" />
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex items-start justify-between gap-6">
            <div className="flex min-w-0 flex-col gap-0.5">
              <p id="webhook-private-label" className="text-sm font-medium">
                {t('webhooks.settings.privateAddresses')}
              </p>
              <p id="webhook-private-hint" className="text-sm text-foreground-secondary">
                {t('webhooks.settings.privateAddressesHint')}
              </p>
            </div>
            <Switch
              checked={on}
              onCheckedChange={(next) => update.mutate(next)}
              disabled={!writable || update.isPending}
              aria-labelledby="webhook-private-label"
              aria-describedby="webhook-private-hint"
            />
          </div>
          {update.error ? <ErrorAlert error={update.error} /> : null}
          {on && (
            <Alert variant="warning">
              <TriangleAlert aria-hidden="true" />
              <AlertTitle className="line-clamp-none">
                {t('webhooks.settings.warningTitle')}
              </AlertTitle>
              <AlertDescription>{t('webhooks.settings.warning')}</AlertDescription>
            </Alert>
          )}
        </div>
      )}
    </Section>
  );
}
