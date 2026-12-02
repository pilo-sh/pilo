import { StatusBadge } from '@/components/patterns/StatusBadge';
import { useI18n } from '@/i18n/i18n';
import { formatDate } from '@/lib/format';
import { WEBHOOK_STATE_TONES } from './webhooks.constants';
import { endpointState } from './webhooks.rules';
import type { WebhookEndpoint } from './webhooks.types';

// An endpoint's state: enabled in green, turned off in grey, stopped after failures in red with
// the day its deliveries began to fail.
export function WebhookStatusBadge({ endpoint }: { endpoint: WebhookEndpoint }) {
  const { t, locale } = useI18n();
  const state = endpointState(endpoint);
  return (
    <StatusBadge tone={WEBHOOK_STATE_TONES[state]}>
      {state === 'failing' && endpoint.failingSince
        ? t('webhooks.states.failingSince', { date: formatDate(locale, endpoint.failingSince) })
        : t(`webhooks.states.${state}`)}
    </StatusBadge>
  );
}
