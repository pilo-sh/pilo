import { Stripe } from 'stripe';
import type {
  BillingProvider,
  ProviderAccount,
  ProviderCatalogEntry,
  ProviderCatalogPage,
  ProviderCheckoutRequest,
  ProviderCredentials,
  ProviderEvent,
  ProviderProductUpdate,
  ProviderPublication,
  WebhookHeaders,
} from '../../application/billing.types.js';
import type {
  CancellationTiming,
  ComparablePrice,
  DiscountState,
  InvoiceIssuer,
  PlanChangeTiming,
  ProviderCatalogPrice,
  ProviderCatalogProductDetails,
  ProviderCheckout,
  ProviderInterval,
  ProviderPriceShape,
  ProviderPrice,
  ProviderPriceTaxBehavior,
  ProviderSubscription,
  ProviderTaxCode,
  ProviderTaxStatus,
  Cancellation,
} from '../../domain/billing.types.js';
import { CANCELLATION_REASONS, PROVIDER_INTERVALS } from '../../domain/billing.constants.js';
import {
  BillingInvalidError,
  PriceNotRepresentableError,
  ProductTaxCodeInvalidError,
  ProviderCredentialsInsufficientError,
  ProviderCredentialsRejectedError,
  ProviderObjectConflictError,
  ProviderUnavailableError,
  WebhookSignatureError,
  WebhookUrlRejectedError,
} from '../../domain/errors.js';
import {
  STRIPE_CURSOR_PARAM,
  STRIPE_IMPORTED_PRICE_EXPAND,
  STRIPE_LISTED_PRICE_EXPAND,
  STRIPE_METERED_USAGE,
  STRIPE_PRICE_PAGE_SIZE,
  STRIPE_TIERED_SCHEME,
  STRIPE_MANAGED_PAYMENTS_CHECKOUT_PARAMS,
  STRIPE_MANAGED_PAYMENTS_FORBIDDEN_PARAMS,
  STRIPE_MANAGED_PAYMENTS_TAX_CODES,
  STRIPE_MAX_INTERVAL_COUNT,
  STRIPE_PRICE_METADATA_KEY,
  STRIPE_PRICE_PARAM_FIELDS,
  STRIPE_PRICE_SCAN_LIMIT,
  STRIPE_PRODUCT_ID_PREFIX,
  STRIPE_PRODUCT_METADATA_KEY,
  STRIPE_TAX_CHECKOUT_PARAMS,
  STRIPE_TAX_CODE_PARAM,
  STRIPE_TAX_CODE_PATTERN,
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

  // The account, then every read Pilo needs, probed at once: a restricted key missing any of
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
      [STRIPE_PERMISSIONS.invoices, () => this.stripe.invoices.list({ limit: 1 })],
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

  async retrievePrice(externalPriceId: string): Promise<ProviderPrice | null> {
    let price: Stripe.Price;
    try {
      price = await this.stripe.prices.retrieve(externalPriceId);
    } catch (error) {
      if (error instanceof Stripe.errors.StripeInvalidRequestError && error.statusCode === 404) {
        return null;
      }
      throw sanitized(error);
    }
    return toProviderPrice(price);
  }

  // Products newest first, as Stripe lists them, then each product's prices: one call per
  // product, one after the other. Nothing is written.
  async listCatalog(page: { limit: number; after: string | null }): Promise<ProviderCatalogPage> {
    let products: Stripe.ApiList<Stripe.Product>;
    try {
      products = await this.stripe.products.list({
        limit: page.limit,
        ...(page.after === null ? {} : { starting_after: page.after }),
      });
    } catch (error) {
      if (
        error instanceof Stripe.errors.StripeInvalidRequestError &&
        error.param === STRIPE_CURSOR_PARAM
      ) {
        throw new BillingInvalidError('cursor is not a place in this list');
      }
      throw readError(error, [STRIPE_PERMISSIONS.products]);
    }
    const listed: ProviderCatalogPage['products'] = [];
    for (const product of products.data) {
      let prices: Stripe.Price[];
      try {
        // oxlint-disable-next-line no-await-in-loop -- sequential: the provider's rate limit
        prices = await this.stripe.prices
          .list({
            product: product.id,
            limit: STRIPE_PRICE_PAGE_SIZE,
            expand: STRIPE_LISTED_PRICE_EXPAND,
          })
          .autoPagingToArray({ limit: STRIPE_PRICE_SCAN_LIMIT });
      } catch (error) {
        throw readError(error, [STRIPE_PERMISSIONS.prices]);
      }
      listed.push({ ...toCatalogProduct(product), prices: prices.map(toCatalogPrice) });
    }
    return {
      products: listed,
      next: products.has_more ? (products.data.at(-1)?.id ?? null) : null,
    };
  }

  async retrieveCatalogPrice(externalPriceId: string): Promise<ProviderCatalogEntry | null> {
    let price: Stripe.Price;
    try {
      price = await this.stripe.prices.retrieve(externalPriceId, {
        expand: STRIPE_IMPORTED_PRICE_EXPAND,
      });
    } catch (error) {
      if (error instanceof Stripe.errors.StripeInvalidRequestError && error.statusCode === 404) {
        return null;
      }
      // The price, read with its product: the key may lack either right.
      throw readError(error, [STRIPE_PERMISSIONS.prices, STRIPE_PERMISSIONS.products]);
    }
    // A price whose product was deleted sells nothing any more.
    if (typeof price.product === 'string' || price.product.deleted) {
      return null;
    }
    return { product: toCatalogProduct(price.product), price: toCatalogPrice(price) };
  }

  // Stripe Tax's settings of the account: `active` once they hold what a calculation needs
  // (the head office address); `pending` names what is missing. Registrations are not read:
  // they decide where tax is collected, which only the seller knows.
  async taxStatus(): Promise<ProviderTaxStatus> {
    let settings: Stripe.Tax.Settings;
    try {
      settings = await this.stripe.tax.settings.retrieve();
    } catch (error) {
      if (error instanceof Stripe.errors.StripePermissionError) {
        throw new ProviderCredentialsInsufficientError([STRIPE_PERMISSIONS.taxSettings]);
      }
      throw sanitized(error);
    }
    return settings.status === 'active'
      ? { state: 'READY', missing: [] }
      : {
          state: 'NOT_CONFIGURED',
          missing: settings.status_details?.pending?.missing_fields ?? [],
        };
  }

  taxCodes(): ProviderTaxCode[] {
    return STRIPE_MANAGED_PAYMENTS_TAX_CODES.map(([code, name]) => ({
      code,
      name,
      merchantOfRecordEligible: true,
    }));
  }

  taxCodeSupport(taxCode: string): { valid: boolean; merchantOfRecordEligible: boolean } {
    return {
      valid: STRIPE_TAX_CODE_PATTERN.test(taxCode),
      merchantOfRecordEligible: STRIPE_MANAGED_PAYMENTS_TAX_CODES.some(
        ([code]) => code === taxCode,
      ),
    };
  }

  // One Stripe Product per catalog product, one Stripe Price per catalog price. The product is
  // created under an id derived from the catalog product's: a second call finds it. A price is
  // looked for among the product's prices by its metadata before one is created, under an
  // idempotency key, so a repeated or half-finished publication never leaves two.
  async ensureProductAndPrice(
    publication: ProviderPublication,
  ): Promise<{ externalProductId: string; externalPriceId: string }> {
    const { price } = publication;
    if (
      price.interval !== null &&
      price.intervalCount > STRIPE_MAX_INTERVAL_COUNT[price.interval]
    ) {
      throw new PriceNotRepresentableError('intervalCount');
    }
    const externalProductId = await this.ensureProduct(publication);
    const externalPriceId = await this.ensurePrice(externalProductId, publication);
    return { externalProductId, externalPriceId };
  }

  private async ensureProduct(publication: ProviderPublication): Promise<string> {
    const id = `${STRIPE_PRODUCT_ID_PREFIX}${publication.catalogProductId}`;
    try {
      await this.stripe.products.create({
        id,
        name: publication.name,
        ...(publication.description === null ? {} : { description: publication.description }),
        ...(publication.taxCode === null ? {} : { tax_code: publication.taxCode }),
        metadata: { [STRIPE_PRODUCT_METADATA_KEY]: publication.catalogProductId },
      });
      return id;
    } catch (error) {
      if (
        !(error instanceof Stripe.errors.StripeInvalidRequestError) ||
        error.code !== STRIPE_RESOURCE_EXISTS
      ) {
        throw productError(error, publication.taxCode);
      }
    }
    // Found again: it sits under the id Pilo derives, so one that is not Pilo's is a conflict.
    await this.applyProduct(
      {
        externalProductId: id,
        catalogProductId: publication.catalogProductId,
        active: true,
        details: publication,
      },
      true,
    );
    return id;
  }

  private async ensurePrice(
    externalProductId: string,
    publication: ProviderPublication,
  ): Promise<string> {
    const { catalogPriceId, price, taxBehavior } = publication;
    try {
      const existing = await this.stripe.prices
        .list({ product: externalProductId, limit: 100 })
        .autoPagingToArray({ limit: STRIPE_PRICE_SCAN_LIMIT });
      const same = existing.filter((candidate) => {
        const found = toProviderPrice(candidate);
        return (
          candidate.metadata?.[STRIPE_PRICE_METADATA_KEY] === catalogPriceId &&
          found.taxBehavior === taxBehavior &&
          found.type === price.type &&
          found.amount === price.amount &&
          found.currency === price.currency &&
          found.interval === price.interval &&
          found.intervalCount === price.intervalCount
        );
      });
      const found = same.find((candidate) => candidate.active) ?? same[0];
      if (found) {
        if (!found.active) {
          await this.stripe.prices.update(found.id, { active: true });
        }
        return found.id;
      }
      const created = await this.stripe.prices.create(
        {
          product: externalProductId,
          currency: price.currency.toLowerCase(),
          unit_amount: price.amount,
          ...(price.interval === null
            ? {}
            : { recurring: { interval: price.interval, interval_count: price.intervalCount } }),
          ...(taxBehavior === 'unspecified' ? {} : { tax_behavior: taxBehavior }),
          metadata: {
            [STRIPE_PRICE_METADATA_KEY]: catalogPriceId,
            [STRIPE_PRODUCT_METADATA_KEY]: publication.catalogProductId,
          },
        },
        { idempotencyKey: `price-${catalogPriceId}-${taxBehavior}` },
      );
      return created.id;
    } catch (error) {
      if (error instanceof Stripe.errors.StripePermissionError) {
        throw new ProviderCredentialsInsufficientError([STRIPE_PERMISSIONS.prices]);
      }
      const field =
        error instanceof Stripe.errors.StripeInvalidRequestError && error.param
          ? STRIPE_PRICE_PARAM_FIELDS[error.param]
          : undefined;
      if (field) {
        throw new PriceNotRepresentableError(field);
      }
      throw sanitized(error);
    }
  }

  async updateProduct(update: ProviderProductUpdate): Promise<void> {
    await this.applyProduct(update, false);
  }

  // Only a product carrying Pilo's metadata for this catalog product is changed; another one,
  // or none, is left alone unless it `mustBeOurs`.
  private async applyProduct(update: ProviderProductUpdate, mustBeOurs: boolean): Promise<void> {
    try {
      let product: Stripe.Product | Stripe.DeletedProduct;
      try {
        product = await this.stripe.products.retrieve(update.externalProductId);
      } catch (error) {
        if (
          !mustBeOurs &&
          error instanceof Stripe.errors.StripeInvalidRequestError &&
          error.statusCode === 404
        ) {
          return;
        }
        throw error;
      }
      const ours =
        !product.deleted &&
        product.metadata?.[STRIPE_PRODUCT_METADATA_KEY] === update.catalogProductId;
      if (!ours || product.deleted) {
        if (mustBeOurs) {
          throw new ProviderObjectConflictError('product');
        }
        return;
      }
      const { details } = update;
      const taxCode =
        typeof product.tax_code === 'string' ? product.tax_code : product.tax_code?.id;
      const changes: Stripe.ProductUpdateParams = {
        ...(product.active === update.active ? {} : { active: update.active }),
        ...(details === null || product.name === details.name ? {} : { name: details.name }),
        ...(details === null || (product.description ?? null) === details.description
          ? {}
          : { description: details.description ?? '' }),
        ...(details === null || (taxCode ?? null) === details.taxCode
          ? {}
          : { tax_code: details.taxCode ?? '' }),
      };
      if (Object.keys(changes).length > 0) {
        await this.stripe.products.update(product.id, changes);
      }
    } catch (error) {
      if (error instanceof ProviderObjectConflictError) {
        throw error;
      }
      throw productError(error, update.details?.taxCode ?? null);
    }
  }

  async setPriceActive(input: {
    externalPriceId: string;
    catalogPriceId: string;
    active: boolean;
  }): Promise<void> {
    try {
      const price = await this.stripe.prices.retrieve(input.externalPriceId);
      if (
        price.metadata?.[STRIPE_PRICE_METADATA_KEY] === input.catalogPriceId &&
        price.active !== input.active
      ) {
        await this.stripe.prices.update(price.id, { active: input.active });
      }
    } catch (error) {
      if (error instanceof Stripe.errors.StripeInvalidRequestError && error.statusCode === 404) {
        return;
      }
      if (error instanceof Stripe.errors.StripePermissionError) {
        throw new ProviderCredentialsInsufficientError([STRIPE_PERMISSIONS.prices]);
      }
      throw sanitized(error);
    }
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
  // second call finds it. A coupon with that id that is not Pilo's is never used.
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

  async createCheckout(
    input: ProviderCheckoutRequest,
  ): Promise<{ externalSessionId: string; url: string }> {
    let session: Stripe.Checkout.Session;
    try {
      session = await this.stripe.checkout.sessions.create(checkoutParams(input), {
        idempotencyKey: `checkout-${input.reference}`,
      });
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
      amountTax: session.total_details?.amount_tax ?? 0,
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
  // Pilo (the catalog's rules apply to every transition). In an account without any portal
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
      // A subscription whose checkout asked for Stripe Tax keeps it through its phases: a phase
      // rewritten without it would bill the renewal untaxed. Nothing is sent otherwise, nor
      // for a Managed Payments subscription, whose tax Stripe controls.
      const tax =
        subscription.automatic_tax?.enabled && !subscription.managed_payments?.enabled
          ? { automatic_tax: { enabled: true } }
          : {};
      await this.stripe.subscriptionSchedules.update(schedule.id, {
        end_behavior: 'release',
        phases: [
          {
            items: [{ price: item.price.id, quantity: item.quantity ?? 1 }],
            ...(startDate === undefined ? {} : { start_date: startDate }),
            end_date: item.current_period_end,
            ...tax,
          },
          {
            items: [{ price: change.externalPriceId, quantity: change.quantity }],
            ...tax,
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
    cancellation: Cancellation | null = null,
  ): Promise<ProviderSubscription> {
    // Why (#533), in Stripe's own feedback list, so its dashboard shows it too.
    const details = cancellation
      ? {
          cancellation_details: {
            ...(cancellation.reason && {
              feedback:
                cancellation.reason.toLowerCase() as Stripe.SubscriptionUpdateParams.CancellationDetails.Feedback,
            }),
            ...(cancellation.comment && { comment: cancellation.comment }),
          },
        }
      : {};
    try {
      const subscription = timing.atPeriodEnd
        ? await this.stripe.subscriptions.update(externalSubscriptionId, {
            cancel_at_period_end: true,
            ...details,
            expand: ['latest_invoice'],
          })
        : await this.stripe.subscriptions.cancel(externalSubscriptionId, {
            ...details,
            expand: ['latest_invoice'],
          });
      return toProviderSubscription(subscription);
    } catch (error) {
      throw sanitized(error);
    }
  }

  // Undoes cancel_at_period_end (#520); returns its new state.
  async resumeSubscription(externalSubscriptionId: string): Promise<ProviderSubscription> {
    try {
      return toProviderSubscription(
        await this.stripe.subscriptions.update(externalSubscriptionId, {
          cancel_at_period_end: false,
          expand: ['latest_invoice'],
        }),
      );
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
    // An invoice event is about its subscription, which Pilo re-reads.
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

// What every Checkout Session carries, whatever the tax handling: the sale Pilo froze, and
// nothing about tax, addresses or payment methods.
function saleCheckoutParams(input: ProviderCheckoutRequest): Stripe.Checkout.SessionCreateParams {
  return {
    mode: input.mode,
    customer: input.externalCustomerId,
    line_items: [{ price: input.externalPriceId, quantity: input.quantity }],
    // Pilo's coupon only: Stripe's promotion-code field stays off.
    ...(input.externalCouponId ? { discounts: [{ coupon: input.externalCouponId }] } : {}),
    client_reference_id: input.reference,
    metadata: { checkoutId: input.reference },
    // A paid one-time sale becomes an invoice, which the customer portal lists (#509).
    ...(input.mode === 'payment' && input.invoice
      ? {
          invoice_creation: {
            enabled: true,
            invoice_data: {
              footer: invoiceFooter(input.invoice),
              metadata: { checkoutId: input.reference },
            },
          },
        }
      : {}),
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
  };
}

// The seller's details, one per line, as the invoice's footer.
function invoiceFooter(issuer: InvoiceIssuer): string {
  return [issuer.legalName, issuer.address, issuer.taxId, issuer.legalNotice]
    .filter((line) => line !== null)
    .join('\n');
}

// One function per tax handling builds the whole session, so that what one handling sends can
// never reach another: `none` is the sale alone, as before tax handling existed.
function checkoutParams(input: ProviderCheckoutRequest): Stripe.Checkout.SessionCreateParams {
  switch (input.tax) {
    case 'none':
      return saleCheckoutParams(input);
    case 'provider_tax':
      return providerTaxCheckoutParams(input);
    case 'merchant_of_record':
      return merchantOfRecordCheckoutParams(input);
  }
}

// Stripe Tax: the sale, with automatic tax, the buyer's address and a business tax id.
function providerTaxCheckoutParams(
  input: ProviderCheckoutRequest,
): Stripe.Checkout.SessionCreateParams {
  return { ...saleCheckoutParams(input), ...STRIPE_TAX_CHECKOUT_PARAMS };
}

// Stripe Managed Payments: the sale and the one parameter that turns it on. Stripe controls
// tax, addresses and payment methods as merchant of record: a session carrying a parameter it
// forbids is never sent.
function merchantOfRecordCheckoutParams(
  input: ProviderCheckoutRequest,
): Stripe.Checkout.SessionCreateParams {
  const params = { ...saleCheckoutParams(input), ...STRIPE_MANAGED_PAYMENTS_CHECKOUT_PARAMS };
  const forbidden = STRIPE_MANAGED_PAYMENTS_FORBIDDEN_PARAMS[input.mode].find((path) =>
    hasPath(params, path.split('.')),
  );
  if (forbidden) {
    throw new ProviderUnavailableError('merchant_of_record_forbidden_parameter');
  }
  return params;
}

function hasPath(value: unknown, path: string[]): boolean {
  const [head, ...rest] = path;
  if (head === undefined) {
    return true;
  }
  return (
    typeof value === 'object' &&
    value !== null &&
    head in value &&
    hasPath((value as Record<string, unknown>)[head], rest)
  );
}

// Stripe's enums are open: anything unknown never matches a catalog price.
function toProviderPrice(price: Stripe.Price): ProviderPrice {
  const interval = price.recurring?.interval;
  const taxBehavior: ProviderPriceTaxBehavior =
    price.tax_behavior === 'exclusive'
      ? 'exclusive'
      : price.tax_behavior === 'inclusive'
        ? 'inclusive'
        : 'unspecified';
  const comparable: ComparablePrice = {
    type: price.type === 'recurring' ? 'recurring' : 'one_time',
    amount: price.unit_amount ?? 0,
    currency: price.currency.toUpperCase(),
    interval: interval === 'month' ? 'month' : interval === 'year' ? 'year' : null,
    intervalCount: price.recurring?.interval_count ?? 1,
    active: price.active,
  };
  return { ...comparable, taxBehavior };
}

function toCatalogProduct(product: Stripe.Product): ProviderCatalogProductDetails {
  const taxCode = typeof product.tax_code === 'string' ? product.tax_code : product.tax_code?.id;
  return {
    externalProductId: product.id,
    name: product.name,
    description: product.description || null,
    active: product.active,
    taxCode: taxCode ?? null,
    createdByPilo: typeof product.metadata?.[STRIPE_PRODUCT_METADATA_KEY] === 'string',
  };
}

// A price as Stripe holds it, for the import: the six fields `retrievePrice` compares, read by
// the same function, so that a price described as a plain one always passes the comparison;
// and what makes a price more than an amount per unit, which those six fields do not say.
function toCatalogPrice(price: Stripe.Price): ProviderCatalogPrice {
  const compared = toProviderPrice(price);
  const interval = price.recurring?.interval;
  return {
    externalPriceId: price.id,
    type: compared.type,
    amount: price.unit_amount,
    currency: compared.currency,
    interval: PROVIDER_INTERVALS.includes(interval as ProviderInterval)
      ? (interval as ProviderInterval)
      : null,
    intervalCount: compared.intervalCount,
    active: compared.active,
    taxBehavior: compared.taxBehavior,
    createdByPilo: typeof price.metadata?.[STRIPE_PRICE_METADATA_KEY] === 'string',
    shape: priceShape(price),
  };
}

function priceShape(price: Stripe.Price): ProviderPriceShape | null {
  if (price.recurring?.usage_type === STRIPE_METERED_USAGE) {
    return 'USAGE_BASED';
  }
  if (price.billing_scheme === STRIPE_TIERED_SCHEME) {
    return 'TIERED';
  }
  if (price.transform_quantity) {
    return 'QUANTITY_TRANSFORMED';
  }
  if (price.custom_unit_amount) {
    return 'CUSTOMER_CHOSEN_AMOUNT';
  }
  // Without tiers nor a chosen amount, no whole `unit_amount` means a fraction of a minor unit
  // (`unit_amount_decimal`).
  if (price.unit_amount === null || price.unit_amount === undefined) {
    return 'FRACTIONAL_AMOUNT';
  }
  const currency = price.currency.toLowerCase();
  if (Object.keys(price.currency_options ?? {}).some((option) => option !== currency)) {
    return 'MULTI_CURRENCY';
  }
  return null;
}

// What Stripe refuses of a read: the key's right to it, named; anything else is the provider
// failing.
function readError(error: unknown, permissions: string[]): Error {
  if (error instanceof Stripe.errors.StripePermissionError) {
    return new ProviderCredentialsInsufficientError(permissions);
  }
  if (error instanceof Stripe.errors.StripeAuthenticationError) {
    return new ProviderCredentialsRejectedError();
  }
  return sanitized(error);
}

// What Stripe refuses of a product: the key's rights, or a tax code it does not know.
function productError(error: unknown, taxCode: string | null): Error {
  if (error instanceof Stripe.errors.StripePermissionError) {
    return new ProviderCredentialsInsufficientError([STRIPE_PERMISSIONS.products]);
  }
  if (
    taxCode !== null &&
    error instanceof Stripe.errors.StripeInvalidRequestError &&
    error.param === STRIPE_TAX_CODE_PARAM
  ) {
    return new ProductTaxCodeInvalidError(taxCode);
  }
  return sanitized(error);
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
    cancellation: toCancellation(subscription.cancellation_details),
    externalPriceId: item?.price.id ?? '',
    quantity: item?.quantity ?? 1,
    currentPeriodPaid,
    latestInvoice:
      typeof invoice === 'object' && invoice !== null && invoice.id
        ? {
            externalInvoiceId: invoice.id,
            paid: invoice.status === 'paid',
            amountPaid: invoice.amount_paid ?? 0,
            // What the invoice's total holds beyond its tax-free total.
            taxAmount:
              typeof invoice.total_excluding_tax === 'number'
                ? Math.max(0, invoice.total - invoice.total_excluding_tax)
                : 0,
            currency: (invoice.currency ?? '').toUpperCase(),
          }
        : null,
    trialEndsAt:
      status === 'trialing' && subscription.trial_end
        ? new Date(subscription.trial_end * 1000)
        : null,
  };
}

// Why the customer canceled, from Stripe's feedback list and comment (#533); null when unsaid.
function toCancellation(
  details: Stripe.Subscription.CancellationDetails | null | undefined,
): Cancellation | null {
  const feedback = details?.feedback?.toUpperCase();
  const reason = CANCELLATION_REASONS.find((candidate) => candidate === feedback) ?? null;
  const comment = details?.comment?.trim() || null;
  return reason || comment ? { reason, comment } : null;
}
