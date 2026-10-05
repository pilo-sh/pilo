import { Stripe } from 'stripe';
import type {
  BillingProvider,
  ProviderEvent,
  WebhookHeaders,
} from '../../application/billing.types.js';
import type { ComparablePrice, ProviderCheckout } from '../../domain/billing.types.js';
import {
  ProviderCredentialsRejectedError,
  ProviderUnavailableError,
  WebhookSignatureError,
} from '../../domain/errors.js';
import {
  STRIPE_API_VERSION,
  STRIPE_EVENT_KINDS,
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
          mode: 'payment',
          customer: input.externalCustomerId,
          line_items: [{ price: input.externalPriceId, quantity: input.quantity }],
          client_reference_id: input.reference,
          metadata: { checkoutId: input.reference },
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
      amountTotal: session.amount_total,
      currency: session.currency,
    };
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
    const object = event.data.object as { id?: unknown };
    return {
      id: event.id,
      type: event.type,
      kind: STRIPE_EVENT_KINDS[event.type] ?? null,
      externalObjectId: typeof object.id === 'string' ? object.id : null,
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
