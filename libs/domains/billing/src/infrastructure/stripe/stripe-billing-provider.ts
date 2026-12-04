import { Stripe } from 'stripe';
import type {
  BillingProvider,
  ProviderAccount,
  ProviderCredentials,
  ProviderEvent,
  WebhookHeaders,
} from '../../application/billing.types.js';
import type {
  CancellationTiming,
  CheckoutMode,
  ComparablePrice,
  DiscountState,
  PlanChangeTiming,
  ProviderCheckout,
  ProviderSubscription,
} from '../../domain/billing.types.js';
import {
  ProviderCredentialsInsufficientError,
  ProviderCredentialsRejectedError,
  ProviderUnavailableError,
  WebhookSignatureError,
  WebhookUrlRejectedError,
} from '../../domain/errors.js';
import {
  STRIPE_API_VERSION,
  STRIPE_COUPON_DURATIONS,
  STRIPE_COUPON_ID_PREFIX,
  STRIPE_COUPON_METADATA_KEY,
  STRIPE_COUPON_NAME_MAX_LENGTH,
  STRIPE_ENDED_STATUSES,
  STRIPE_EVENT_KINDS,
  STRIPE_INVOICE_EVENTS,
  STRIPE_LIVE_KEY_PREFIXES,
  STRIPE_MAX_NETWORK_RETRIES,
  STRIPE_PAST_DUE_STATUSES,
  STRIPE_PERMISSIONS,
  STRIPE_PORTAL_CUSTOMER_UPDATES,
  STRIPE_PORTAL_METADATA_KEY,
  STRIPE_PORTAL_NAME,
  STRIPE_PORTAL_VERSION,
  STRIPE_RESOURCE_EXISTS,
  STRIPE_SIGNATURE_HEADER,
  STRIPE_TEST_KEY_PREFIXES,
  STRIPE_TIMEOUT_MS,
  STRIPE_WEBHOOK_DESCRIPTION,
  STRIPE_WEBHOOK_METADATA_KEY,
} from './stripe.constants.js';

// Stripe behind the BillingProvider port (ADR-016): the only place the Stripe SDK and Stripe's
// concepts exist (Checkout Session, PaymentIntent, Subscription Schedule, portal configuration).
// Built per configuration from its decrypted secrets, then forgotten. The SDK uses `fetch`, so
// tests intercept Stripe like any other HTTP dependency.
export class StripeBillingProvider implements BillingProvider {
  private readonly stripe: Stripe;
  private readonly webhookSecret: string;
  private readonly apiSecret: string;

  constructor(credentials: ProviderCredentials) {
    this.webhookSecret = credentials.webhookSecret;
    this.apiSecret = credentials.apiSecret;
    this.stripe = new Stripe(credentials.apiSecret, {
      apiVersion: STRIPE_API_VERSION,
      httpClient: Stripe.createFetchHttpClient(),
      maxNetworkRetries: STRIPE_MAX_NETWORK_RETRIES,
      timeout: STRIPE_TIMEOUT_MS,
    });
  }

  // The account, then every read Platform needs, probed at once: a restricted key missing any of
  // them is refused with the list, so the admin fixes it in one go.
  async verifyCredentials(): Promise<ProviderAccount> {
    const livemode = keyMode(this.apiSecret);
    let account: Stripe.Account | null;
    try {
      account = await this.stripe.accounts.retrieveCurrent();
    } catch (error) {
      if (error instanceof Stripe.errors.StripeAuthenticationError) {
        throw new ProviderCredentialsRejectedError();
      }
      if (!(error instanceof Stripe.errors.StripePermissionError)) {
        throw sanitized(error);
      }
      account = null;
    }
    const probes: [string, () => Promise<unknown>][] = [
      [STRIPE_PERMISSIONS.customers, () => this.stripe.customers.list({ limit: 1 })],
      [STRIPE_PERMISSIONS.prices, () => this.stripe.prices.list({ limit: 1 })],
      [STRIPE_PERMISSIONS.checkoutSessions, () => this.stripe.checkout.sessions.list({ limit: 1 })],
      [STRIPE_PERMISSIONS.subscriptions, () => this.stripe.subscriptions.list({ limit: 1 })],
      [
        STRIPE_PERMISSIONS.subscriptionSchedules,
        () => this.stripe.subscriptionSchedules.list({ limit: 1 }),
      ],
      [
        STRIPE_PERMISSIONS.customerPortal,
        () => this.stripe.billingPortal.configurations.list({ limit: 1 }),
      ],
      [STRIPE_PERMISSIONS.coupons, () => this.stripe.coupons.list({ limit: 1 })],
    ];
    const results = await Promise.allSettled(probes.map(([, probe]) => probe()));
    const missing: string[] = account === null ? [STRIPE_PERMISSIONS.account] : [];
    for (const [index, result] of results.entries()) {
      if (result.status === 'fulfilled') {
        continue;
      }
      if (result.reason instanceof Stripe.errors.StripePermissionError) {
        missing.push(probes[index]![0]);
      } else {
        throw sanitized(result.reason);
      }
    }
    if (missing.length > 0 || account === null) {
      throw new ProviderCredentialsInsufficientError(missing);
    }
    return {
      externalAccountId: account.id,
      accountName:
        account.settings?.dashboard?.display_name || account.business_profile?.name || null,
      livemode,
    };
  }

  // Subscribed to the events this adapter translates, on the pinned API version.
  async createWebhookEndpoint(
    url: string,
    key: string,
  ): Promise<{ externalEndpointId: string; secret: string }> {
    let endpoint: Stripe.WebhookEndpoint;
    try {
      endpoint = await this.stripe.webhookEndpoints.create(
        {
          url,
          enabled_events: Object.keys(
            STRIPE_EVENT_KINDS,
          ) as Stripe.WebhookEndpointCreateParams.EnabledEvent[],
          api_version: STRIPE_API_VERSION,
          description: STRIPE_WEBHOOK_DESCRIPTION,
          metadata: { [STRIPE_WEBHOOK_METADATA_KEY]: key },
        },
        { idempotencyKey: `webhook-endpoint-${key}` },
      );
    } catch (error) {
      if (error instanceof Stripe.errors.StripePermissionError) {
        throw new ProviderCredentialsInsufficientError([STRIPE_PERMISSIONS.webhookEndpoints]);
      }
      if (error instanceof Stripe.errors.StripeInvalidRequestError && error.param === 'url') {
        throw new WebhookUrlRejectedError();
      }
      throw sanitized(error);
    }
    if (!endpoint.secret) {
      throw new ProviderUnavailableError('missing_webhook_secret');
    }
    return { externalEndpointId: endpoint.id, secret: endpoint.secret };
  }

  async deleteWebhookEndpoint(externalEndpointId: string): Promise<void> {
    try {
      await this.stripe.webhookEndpoints.del(externalEndpointId);
    } catch (error) {
      if (error instanceof Stripe.errors.StripeInvalidRequestError && error.statusCode === 404) {
        return;
      }
      // The key was revoked, or its write access removed, since the endpoint was created.
      if (error instanceof Stripe.errors.StripeAuthenticationError) {
        throw new ProviderCredentialsRejectedError();
      }
      if (error instanceof Stripe.errors.StripePermissionError) {
        throw new ProviderCredentialsInsufficientError([STRIPE_PERMISSIONS.webhookEndpoints]);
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

  // A Stripe Checkout Session, presented as a redirect.
  // Created once per discount in this account under an id derived from the discount's: a
  // second call finds it. A coupon with that id that is not Platform's is never used.
  async ensureCoupon(discount: DiscountState): Promise<{ externalCouponId: string }> {
    const id = `${STRIPE_COUPON_ID_PREFIX}${discount.id}`;
    try {
      const coupon = await this.stripe.coupons.create({
        id,
        name: discount.name.slice(0, STRIPE_COUPON_NAME_MAX_LENGTH),
        ...(discount.percentOff === null
          ? { amount_off: discount.amountOff, currency: discount.currency.toLowerCase() }
          : { percent_off: discount.percentOff }),
        duration: STRIPE_COUPON_DURATIONS[discount.duration],
        ...(discount.durationMonths === null
          ? {}
          : { duration_in_months: discount.durationMonths }),
        metadata: { [STRIPE_COUPON_METADATA_KEY]: discount.id },
      });
      return { externalCouponId: coupon.id };
    } catch (error) {
      if (error instanceof Stripe.errors.StripePermissionError) {
        throw new ProviderCredentialsInsufficientError([STRIPE_PERMISSIONS.coupons]);
      }
      if (
        !(error instanceof Stripe.errors.StripeInvalidRequestError) ||
        error.code !== STRIPE_RESOURCE_EXISTS
      ) {
        throw sanitized(error);
      }
    }
    let existing: Stripe.Coupon;
    try {
      existing = await this.stripe.coupons.retrieve(id);
    } catch (error) {
      throw sanitized(error);
    }
    if (existing.metadata?.[STRIPE_COUPON_METADATA_KEY] !== discount.id) {
      throw new ProviderUnavailableError('coupon_conflict');
    }
    return { externalCouponId: existing.id };
  }

  async createCheckout(input: {
    mode: CheckoutMode;
    externalCustomerId: string;
    externalPriceId: string;
    externalCouponId: string | null;
    quantity: number;
    trialDays: number | null;
    reference: string;
    successUrl: string;
    cancelUrl: string;
  }): Promise<{ externalSessionId: string; url: string }> {
    let session: Stripe.Checkout.Session;
    try {
      session = await this.stripe.checkout.sessions.create(
        {
          mode: input.mode,
          customer: input.externalCustomerId,
          line_items: [{ price: input.externalPriceId, quantity: input.quantity }],
          // Platform's coupon only: Stripe's promotion-code field stays off.
          ...(input.externalCouponId ? { discounts: [{ coupon: input.externalCouponId }] } : {}),
          client_reference_id: input.reference,
          metadata: { checkoutId: input.reference },
          ...(input.mode === 'subscription'
            ? {
                subscription_data: {
                  metadata: { checkoutId: input.reference },
                  ...(input.trialDays ? { trial_period_days: input.trialDays } : {}),
                },
                // A trial requires a card, charged at its end (#240).
                ...(input.trialDays ? { payment_method_collection: 'always' as const } : {}),
              }
            : {}),
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
        },
        { idempotencyKey: `checkout-${input.reference}` },
      );
    } catch (error) {
      throw sanitized(error);
    }
    if (!session.url) {
      throw new ProviderUnavailableError('missing_checkout_url');
    }
    return { externalSessionId: session.id, url: session.url };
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
      status:
        session.status === 'complete'
          ? 'COMPLETE'
          : session.status === 'expired'
            ? 'EXPIRED'
            : 'OPEN',
      paymentStatus:
        session.payment_status === 'paid'
          ? 'PAID'
          : session.payment_status === 'no_payment_required'
            ? 'NO_PAYMENT_REQUIRED'
            : 'UNPAID',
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
        await this.stripe.subscriptions.retrieve(externalSubscriptionId, {
          expand: ['latest_invoice'],
        }),
      );
    } catch (error) {
      throw sanitized(error);
    }
  }

  async createPortalSession(input: {
    externalCustomerId: string;
    returnUrl: string;
    cancellation: CancellationTiming;
  }): Promise<{ url: string }> {
    try {
      const configuration = await this.portalConfiguration(input.cancellation);
      const session = await this.stripe.billingPortal.sessions.create({
        customer: input.externalCustomerId,
        return_url: input.returnUrl,
        configuration,
      });
      return { url: session.url };
    } catch (error) {
      throw sanitized(error);
    }
  }

  // Payment methods, invoices, billing details and cancellation; plan changes stay with
  // Platform (the catalog's rules apply to every transition). In an account without any portal
  // configuration yet, Stripe makes this first one the account's default.
  private async portalConfiguration(cancellation: CancellationTiming): Promise<string> {
    const mode = cancellation === 'IMMEDIATE' ? 'immediately' : 'at_period_end';
    const marker = `${STRIPE_PORTAL_VERSION}:${mode}`;
    const existing = await this.stripe.billingPortal.configurations.list({
      active: true,
      limit: 100,
    });
    const found = existing.data.find(
      (configuration) => configuration.metadata?.[STRIPE_PORTAL_METADATA_KEY] === marker,
    );
    if (found) {
      return found.id;
    }
    const created = await this.stripe.billingPortal.configurations.create({
      name: STRIPE_PORTAL_NAME,
      metadata: { [STRIPE_PORTAL_METADATA_KEY]: marker },
      features: {
        customer_update: { enabled: true, allowed_updates: [...STRIPE_PORTAL_CUSTOMER_UPDATES] },
        invoice_history: { enabled: true },
        payment_method_update: { enabled: true },
        subscription_cancel: { enabled: true, mode, proration_behavior: 'none' },
        subscription_update: { enabled: false },
      },
    });
    return created.id;
  }

  // IMMEDIATE: prorated, applied by Stripe only once that invoice is paid. NEXT_PERIOD: a
  // Subscription Schedule, invisible outside this adapter.
  async changeSubscription(
    externalSubscriptionId: string,
    change: { externalPriceId: string; quantity: number; timing: PlanChangeTiming },
  ): Promise<void> {
    let subscription: Stripe.Subscription;
    try {
      subscription = await this.stripe.subscriptions.retrieve(externalSubscriptionId);
    } catch (error) {
      throw sanitized(error);
    }
    const item = subscription.items.data[0];
    if (!item) {
      throw new ProviderUnavailableError('missing_subscription_item');
    }
    const scheduleId =
      typeof subscription.schedule === 'string'
        ? subscription.schedule
        : (subscription.schedule?.id ?? null);
    try {
      if (change.timing === 'IMMEDIATE') {
        // Replaces a change planned for the renewal.
        if (scheduleId) {
          await this.stripe.subscriptionSchedules.release(scheduleId);
        }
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

  // Asks Stripe to end it, at the end of the paid period or now; returns its new state.
  async cancelSubscription(
    externalSubscriptionId: string,
    timing: { atPeriodEnd: boolean },
  ): Promise<ProviderSubscription> {
    try {
      const subscription = timing.atPeriodEnd
        ? await this.stripe.subscriptions.update(externalSubscriptionId, {
            cancel_at_period_end: true,
            expand: ['latest_invoice'],
          })
        : await this.stripe.subscriptions.cancel(externalSubscriptionId, {
            expand: ['latest_invoice'],
          });
      return toProviderSubscription(subscription);
    } catch (error) {
      throw sanitized(error);
    }
  }

  async verifyWebhook(rawBody: Buffer, headers: WebhookHeaders): Promise<ProviderEvent> {
    const header = headers[STRIPE_SIGNATURE_HEADER];
    const signature = Array.isArray(header) ? header[0] : header;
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
    // An invoice event is about its subscription, which Platform re-reads.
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

// Live or test, from the key's prefix; anything else is not a key Stripe issues.
function keyMode(apiSecret: string): boolean {
  if (STRIPE_LIVE_KEY_PREFIXES.some((prefix) => apiSecret.startsWith(prefix))) {
    return true;
  }
  if (STRIPE_TEST_KEY_PREFIXES.some((prefix) => apiSecret.startsWith(prefix))) {
    return false;
  }
  throw new ProviderCredentialsRejectedError();
}

// Stripe's messages may echo part of a key: only its error kind leaves the adapter
// (docs/SECURITY.md → Secrets configured at runtime).
function sanitized(error: unknown): ProviderUnavailableError {
  return new ProviderUnavailableError(
    error instanceof Stripe.errors.StripeError ? error.type : 'unknown_error',
  );
}

// Stripe keeps the period on the subscription's items (one item here: one price). At a renewal,
// Stripe opens the next period with a draft invoice, finalizes it, then charges it: the period is
// paid only once its latest invoice is (nothing to pay counts as paid).
function toProviderSubscription(subscription: Stripe.Subscription): ProviderSubscription {
  const item = subscription.items.data[0];
  const status = subscription.status;
  const invoice = subscription.latest_invoice;
  const currentPeriodPaid =
    invoice === null ||
    (typeof invoice === 'object' &&
      (invoice.status === 'paid' || invoice.status === 'void' || invoice.amount_due === 0));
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
    currentPeriodPaid,
    latestInvoice:
      typeof invoice === 'object' && invoice !== null && invoice.id
        ? {
            externalInvoiceId: invoice.id,
            paid: invoice.status === 'paid',
            amountPaid: invoice.amount_paid ?? 0,
            currency: (invoice.currency ?? '').toUpperCase(),
          }
        : null,
    trialEndsAt:
      status === 'trialing' && subscription.trial_end
        ? new Date(subscription.trial_end * 1000)
        : null,
  };
}
