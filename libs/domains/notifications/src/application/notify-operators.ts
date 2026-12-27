import {
  OPERATOR_NOTIFICATION_EMAIL_TYPES,
  OPERATOR_NOTIFICATION_EVENTS,
} from '../domain/notifications.constants.js';
import { isOperatorNotificationEvent } from '../domain/operator-notification-preferences.js';
import type { OperatorNotificationEvent } from '../domain/notifications.types.js';
import {
  OPERATOR_EMAIL_MISSING_VALUE,
  OPERATOR_NOTIFICATION_BATCH,
  OPERATOR_NOTIFICATION_SETTLE_MS,
} from './notifications.constants.js';
import type {
  Clock,
  EmailSettingsRepository,
  OperatorEvent,
  OperatorEventDescription,
  OperatorEventDetails,
  OperatorEventFeed,
  OperatorNotificationCursorStore,
  OperatorNotificationPreferencesRepository,
  OperatorRecipients,
} from './notifications.types.js';
import type { QueueEmail } from './queue-email.js';

// What the worker does every few seconds, per application (#544): reads the sales events written
// since last time and queues one email per admin who asked for that event. The first run starts
// from now: nobody is told about the past. Without email settings, the events are passed over.
// An event is told at most once to an admin while its email is queued (its singleton key).
export class NotifyOperators {
  constructor(
    private readonly deps: {
      feed: OperatorEventFeed;
      cursor: OperatorNotificationCursorStore;
      preferences: OperatorNotificationPreferencesRepository;
      recipients: OperatorRecipients;
      details: OperatorEventDetails;
      settings: EmailSettingsRepository;
      queueEmail: Pick<QueueEmail, 'execute'>;
    },
    private readonly clock: Clock = () => new Date(),
  ) {}

  async execute(): Promise<void> {
    const { feed, cursor } = this.deps;
    const now = this.clock();
    const from = await cursor.get();
    if (!from) {
      await cursor.save({ occurredAt: now, eventId: '' });
      return;
    }
    const events = await feed.after({
      cursor: from,
      types: OPERATOR_NOTIFICATION_EVENTS,
      until: new Date(now.getTime() - OPERATOR_NOTIFICATION_SETTLE_MS),
      limit: OPERATOR_NOTIFICATION_BATCH,
    });
    if (events.length === 0) {
      return;
    }
    if (await this.deps.settings.get()) {
      for (const event of events) {
        // In order, one event after the other.
        // oxlint-disable-next-line no-await-in-loop
        await this.notify(event);
      }
    }
    const last = events.at(-1)!;
    await cursor.save({ occurredAt: last.occurredAt, eventId: last.id });
    // A full batch may leave more.
    if (events.length === OPERATOR_NOTIFICATION_BATCH) {
      await this.execute();
    }
  }

  private async notify(event: OperatorEvent): Promise<void> {
    const { type } = event;
    if (!isOperatorNotificationEvent(type)) {
      return;
    }
    const subscribers = await this.deps.preferences.subscribersOf(type);
    if (subscribers.length === 0) {
      return;
    }
    const recipients = await this.deps.recipients.of(subscribers);
    if (recipients.length === 0) {
      return;
    }
    const variables = variablesOf(event, type, await this.deps.details.describe(event));
    await Promise.all(
      recipients.map((recipient) =>
        this.deps.queueEmail.execute(
          { type: OPERATOR_NOTIFICATION_EMAIL_TYPES[type], to: recipient.email, variables },
          { singletonKey: `operator:${event.id}:${recipient.adminId}` },
        ),
      ),
    );
  }
}

function variablesOf(
  event: OperatorEvent,
  type: OperatorNotificationEvent,
  description: OperatorEventDescription,
): Record<string, string> {
  const organizationId =
    typeof event.data.organizationId === 'string' ? event.data.organizationId : null;
  const variables: Record<string, string> = {
    organizationName:
      description.organizationName ?? organizationId ?? OPERATOR_EMAIL_MISSING_VALUE,
    productName: description.productName ?? OPERATOR_EMAIL_MISSING_VALUE,
    amount: description.amount ? formatAmount(description.amount) : OPERATOR_EMAIL_MISSING_VALUE,
    eventType: type,
    occurredAt: event.occurredAt.toISOString(),
  };
  if (type === 'subscription.canceled') {
    const cancellation = cancellationOf(event.data.cancellation);
    variables.cancellationReason = cancellation.reason ?? OPERATOR_EMAIL_MISSING_VALUE;
    variables.cancellationComment = cancellation.comment ?? OPERATOR_EMAIL_MISSING_VALUE;
  }
  return variables;
}

function cancellationOf(value: unknown): { reason: string | null; comment: string | null } {
  if (typeof value !== 'object' || value === null) {
    return { reason: null, comment: null };
  }
  const { reason, comment } = value as Record<string, unknown>;
  return {
    reason: typeof reason === 'string' ? reason : null,
    comment: typeof comment === 'string' && comment.length > 0 ? comment : null,
  };
}

// Minor units in the currency's own decimals: 2900 EUR is "29.00 EUR", 500 JPY "500 JPY".
export function formatAmount({ amount, currency }: { amount: number; currency: string }): string {
  let digits = 2;
  try {
    digits =
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2;
  } catch {
    // An unknown currency keeps two decimals.
  }
  return `${(amount / 10 ** digits).toFixed(digits)} ${currency}`;
}
