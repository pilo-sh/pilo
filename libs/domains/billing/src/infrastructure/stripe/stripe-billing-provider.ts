import { Stripe } from 'stripe';
import type {
  BillingProvider,
  ProviderEvent,
  WebhookHeaders,
} from '../../application/billing.types.js';
import type {
  CheckoutMode,
  ComparablePrice,
  ProviderCheckout,
  ProviderSubscription,
  PlanChangeTiming,
} from '../../domain/billing.types.js';
import {
  ProviderCredentialsRejectedError,
  ProviderUnavailableError,
  WebhookSignatureError,
} from '../../domain/errors.js';
import {
  STRIPE_API_VERSION,
  STRIPE_ENDED_STATUSES,
  STRIPE_EVENT_KINDS,
  STRIPE_INVOICE_EVENTS,
  STRIPE_PAST_DUE_STATUSES,
  STRIPE_SIGNATURE_HEADER,
} from '../billing.constants.js';

// Stripe, the first adapter (ADR-009 § 9). The SDK stays in this folder; it uses `fetch`, so
// tests intercept the provider like any other HTTP dependency.
export class StripeBillingProvider implements BillingProvider {
  private readonly stripe: Stripe;

  constructor(
    apiSecret: string,
    private readonly webhookSecret: string,
  ) {
    this.stripe = new Stripe(apiSecret, {
      apiVersion: STRIPE_API_VERSION,
      httpClient: Stripe.createFetchHttpClient(),
      maxNetworkRetries: 2,
    });
  }

  async verifyCredentials(): Promise<{ externalAccountId: string }> {
    try {
      const account = await this.stripe.accounts.retrieveCurrent();
      return { externalAccountId: account.id };
    } catch (error) {
      if (
        error instanceof Stripe.errors.StripeAuthenticationError ||
        error instanceof Stripe.errors.StripePermissionError
      ) {
        throw new ProviderCredentialsRejectedError();
      }
      throw sanitized(error);
    }
  }

  async retrievePrice(externalPriceId: string): Promise<ComparablePrice | null> {
    let price: Stripe.Price;
    try {
      price = await this.stripe.prices.retrieve(externalPriceId);
    } catch (error) {
      if (error instanceof Stripe.errors.StripeInvalidRequestError && error.statusCode === 404) {
        return null;
      }
      throw sanitized(error);
    }
    // Stripe's enums are open: anything unknown never matches a catalog price.
    const interval = price.recurring?.interval;
    return {
      type: price.type === 'recurring' ? 'recurring' : 'one_time',
      amount: price.unit_amount ?? 0,
      currency: price.currency.toUpperCase(),
      interval: interval === 'month' ? 'month' : interval === 'year' ? 'year' : null,
      intervalCount: price.recurring?.interval_count ?? 1,
      active: price.active,
    };
  }

  async createCustomer(input: {
    organizationId: string;
    email: string | null;
  }): Promise<{ externalCustomerId: string }> {
    try {
      const customer = await this.stripe.customers.create(
        { email: input.email ?? undefined, metadata: { organizationId: input.organizationId } },
        // A retry within Stripe's idempotency window returns the same customer.
        { idempotencyKey: `customer-${input.organizationId}` },
      );
      return { externalCustomerId: customer.id };
    } catch (error) {
      throw sanitized(error);
    }
  }

  async createCheckout(input: {
    mode: CheckoutMode;
    externalCustomerId: string;
    externalPriceId: string;
    quantity: number;
    reference: string;
    successUrl: string;
    cancelUrl: string;
  }): Promise<{ externalSessionId: string; url: string }> {
    try {
      const session = await this.stripe.checkout.sessions.create(
        {
          mode: input.mode,
          customer: input.externalCustomerId,
          line_items: [{ price: input.externalPriceId, quantity: input.quantity }],
          client_reference_id: input.reference,
          metadata: { checkoutId: input.reference },
          ...(input.mode === 'subscription'
            ? { subscription_data: { metadata: { checkoutId: input.reference } } }
            : {}),
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
        },
        { idempotencyKey: `checkout-${input.reference}` },
      );
      if (!session.url) {
        throw new ProviderUnavailableError('missing_checkout_url');
      }
      return { externalSessionId: session.id, url: session.url };
    } catch (error) {
      if (error instanceof ProviderUnavailableError) {
        throw error;
      }
      throw sanitized(error);
    }
  }

  async retrieveCheckout(externalSessionId: string): Promise<ProviderCheckout> {
    let session: Stripe.Checkout.Session;
    try {
      session = await this.stripe.checkout.sessions.retrieve(externalSessionId);
    } catch (error) {
      throw sanitized(error);
    }
    const intent = session.payment_intent;
    const subscription = session.subscription;
    return {
      externalSessionId: session.id,
      reference: session.client_reference_id,
      sessionStatus:
        session.status === 'complete'
          ? 'complete'
          : session.status === 'expired'
            ? 'expired'
            : 'open',
      paymentStatus:
        session.payment_status === 'paid'
          ? 'paid'
          : session.payment_status === 'no_payment_required'
            ? 'no_payment_required'
            : 'unpaid',
      externalPaymentId: typeof intent === 'string' ? intent : (intent?.id ?? null),
      externalSubscriptionId:
        typeof subscription === 'string' ? subscription : (subscription?.id ?? null),
      amountTotal: session.amount_total,
      currency: session.currency,
    };
  }

  async retrieveSubscription(externalSubscriptionId: string): Promise<ProviderSubscription> {
    try {
      return toProviderSubscription(
        await this.stripe.subscriptions.retrieve(externalSubscriptionId),
      );
    } catch (error) {
      throw sanitized(error);
    }
  }

  async changeSubscription(
    externalSubscriptionId: string,
    change: { externalPriceId: string; quantity: number; timing: PlanChangeTiming },
  ): Promise<void> {
    try {
      const subscription = await this.stripe.subscriptions.retrieve(externalSubscriptionId);
      const item = subscription.items.data[0];
      if (!item) {
        throw new ProviderUnavailableError('missing_subscription_item');
      }
      const scheduleId =
        typeof subscription.schedule === 'string'
          ? subscription.schedule
          : (subscription.schedule?.id ?? null);
      if (change.timing === 'IMMEDIATE') {
        // Replaces a change planned for the renewal.
        if (scheduleId) {
          await this.stripe.subscriptionSchedules.release(scheduleId);
        }
        // Prorated and invoiced now; Stripe applies the new price only once that invoice is
        // paid.
        await this.stripe.subscriptions.update(externalSubscriptionId, {
          items: [{ id: item.id, price: change.externalPriceId, quantity: change.quantity }],
          proration_behavior: 'always_invoice',
          payment_behavior: 'pending_if_incomplete',
        });
        return;
      }
      // At the renewal: the current phase ends with the paid period, the next one bills the new
      // price, then the schedule releases the subscription.
      const schedule = scheduleId
        ? await this.stripe.subscriptionSchedules.retrieve(scheduleId)
        : await this.stripe.subscriptionSchedules.create({
            from_subscription: externalSubscriptionId,
          });
      const next = await this.stripe.prices.retrieve(change.externalPriceId);
      if (!next.recurring) {
        throw new ProviderUnavailableError('price_not_recurring');
      }
      const startDate = schedule.current_phase?.start_date ?? schedule.phases[0]?.start_date;
      await this.stripe.subscriptionSchedules.update(schedule.id, {
        end_behavior: 'release',
        phases: [
          {
            items: [{ price: item.price.id, quantity: item.quantity ?? 1 }],
            ...(startDate === undefined ? {} : { start_date: startDate }),
            end_date: item.current_period_end,
          },
          {
            items: [{ price: change.externalPriceId, quantity: change.quantity }],
            duration: {
              interval: next.recurring.interval,
              interval_count: next.recurring.interval_count,
            },
          },
        ],
      });
    } catch (error) {
      if (error instanceof ProviderUnavailableError) {
        throw error;
      }
      throw sanitized(error);
    }
  }

  async cancelSubscription(
    externalSubscriptionId: string,
    timing: { atPeriodEnd: boolean },
  ): Promise<ProviderSubscription> {
    try {
      const subscription = timing.atPeriodEnd
        ? await this.stripe.subscriptions.update(externalSubscriptionId, {
            cancel_at_period_end: true,
          })
        : await this.stripe.subscriptions.cancel(externalSubscriptionId);
      return toProviderSubscription(subscription);
    } catch (error) {
      throw sanitized(error);
    }
  }

  verifyWebhook(rawBody: Buffer, headers: WebhookHeaders): ProviderEvent {
    const signature = headers[STRIPE_SIGNATURE_HEADER];
    if (typeof signature !== 'string') {
      throw new WebhookSignatureError();
    }
    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
    } catch {
      throw new WebhookSignatureError();
    }
    const object = event.data.object as {
      id?: unknown;
      parent?: { subscription_details?: { subscription?: unknown } | null } | null;
    };
    // An invoice event is about its subscription, which the worker re-reads.
    const subject = STRIPE_INVOICE_EVENTS.includes(event.type)
      ? object.parent?.subscription_details?.subscription
      : object.id;
    return {
      id: event.id,
      type: event.type,
      kind: STRIPE_EVENT_KINDS[event.type] ?? null,
      externalObjectId: typeof subject === 'string' ? subject : null,
    };
  }
}

// Stripe's messages may echo part of a key: only its error kind leaves the adapter
// (docs/SECURITY.md → Secrets configured at runtime).
function sanitized(error: unknown): ProviderUnavailableError {
  return new ProviderUnavailableError(
    error instanceof Stripe.errors.StripeError ? error.type : 'unknown_error',
  );
}

// Stripe keeps the period on the subscription's items (one item here: one price).
function toProviderSubscription(subscription: Stripe.Subscription): ProviderSubscription {
  const item = subscription.items.data[0];
  const status = subscription.status;
  return {
    externalSubscriptionId: subscription.id,
    status:
      status === 'active' || status === 'trialing'
        ? 'active'
        : STRIPE_PAST_DUE_STATUSES.includes(status)
          ? 'past_due'
          : STRIPE_ENDED_STATUSES.includes(status)
            ? 'ended'
            : 'incomplete',
    currentPeriodStart: new Date((item?.current_period_start ?? subscription.start_date) * 1000),
    currentPeriodEnd: new Date((item?.current_period_end ?? subscription.start_date) * 1000),
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
    externalPriceId: item?.price.id ?? '',
    quantity: item?.quantity ?? 1,
  };
}
