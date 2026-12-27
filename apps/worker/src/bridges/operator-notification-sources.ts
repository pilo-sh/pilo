import type { PostgresAdminContacts } from '@pilo/admins';
import type { DescribePublication } from '@pilo/catalog';
import type {
  OperatorEvent,
  OperatorEventDescription,
  OperatorEventDetails,
  OperatorEventFeed,
  OperatorNotificationCursor,
  OperatorRecipient,
  OperatorRecipients,
} from '@pilo/notifications';
import type { PostgresOrganizationNames } from '@pilo/organizations';
import type { PostgresWebhookEventFeed } from '@pilo/webhooks';

// Connects the admins' sales emails (#544, notifications domain) to what other domains hold:
// the events of the webhooks outbox, the admins who may receive them, and what an email says
// about the sale (organization, catalog).
export class WebhooksOperatorEventFeed implements OperatorEventFeed {
  constructor(private readonly feed: PostgresWebhookEventFeed) {}

  after(input: {
    cursor: OperatorNotificationCursor;
    types: readonly string[];
    until: Date;
    limit: number;
  }): Promise<OperatorEvent[]> {
    return this.feed.after(input);
  }
}

export class AdminsOperatorRecipients implements OperatorRecipients {
  constructor(private readonly contacts: PostgresAdminContacts) {}

  of(adminIds: string[]): Promise<OperatorRecipient[]> {
    return this.contacts.of(adminIds);
  }
}

export class CommerceOperatorEventDetails implements OperatorEventDetails {
  constructor(
    private readonly organizations: PostgresOrganizationNames,
    private readonly catalog: DescribePublication,
  ) {}

  async describe(event: OperatorEvent): Promise<OperatorEventDescription> {
    const organizationId = stringOf(event.data.organizationId);
    const productId = stringOf(event.data.productId);
    const priceId = stringOf(event.data.priceId);
    const quantity = typeof event.data.quantity === 'number' ? event.data.quantity : 1;
    const [organizationName, product] = await Promise.all([
      organizationId ? this.organizations.nameOf(organizationId) : null,
      productId
        ? this.catalog.product({ productId })
        : priceId
          ? this.catalog.productOfPrice({ priceId })
          : null,
    ]);
    const price = product?.prices.find((candidate) => candidate.id === priceId);
    return {
      organizationName,
      productName: product?.name ?? null,
      amount: price ? { amount: price.amount * quantity, currency: price.currency } : null,
    };
  }
}

function stringOf(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}
