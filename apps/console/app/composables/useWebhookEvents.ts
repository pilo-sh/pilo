import { ADMIN_API } from '~/console.constants';
import type { WebhookEvent, WebhookEventStatus } from '~/console.types';

// The webhook inbox (libs/domains/billing, billing-admin.controller.ts): the 100 most recent events,
// all or of one status, and how many of them failed (the Webhooks tab's count). Undefined until
// read.
export function useWebhookEvents() {
  const events = useState<WebhookEvent[] | undefined>('webhook-events', () => undefined);
  const failed = useState<number | undefined>('webhook-events-failed', () => undefined);
  const { call } = useAdminSession();

  async function refreshFailed(): Promise<void> {
    const answer = await call<{ items: WebhookEvent[] }>(
      'GET',
      `${ADMIN_API.webhookEvents}?status=FAILED`,
    );
    if (answer.ok) {
      failed.value = answer.data.items.length;
    }
  }

  async function refresh(status?: WebhookEventStatus): Promise<void> {
    const answer = await call<{ items: WebhookEvent[] }>(
      'GET',
      status ? `${ADMIN_API.webhookEvents}?status=${status}` : ADMIN_API.webhookEvents,
    );
    if (answer.ok) {
      events.value = answer.data.items;
    }
  }

  return { events, failed, refresh, refreshFailed };
}
